from __future__ import annotations

import json
import re
import sqlite3
from typing import Any

from ..providers import GeminiProvider, GenerationParams, OllamaProvider
from .context_compiler import get_active_branch_messages
from .database import (
    db_session,
    delete_fts_entry,
    dump_json_list,
    get_all_settings,
    new_id,
    parse_json_list,
    replace_character_in_scenes,
    sync_fts_entry,
    utc_now,
)

GENERIC_CHARACTER_NAMES = {
    "i", "me", "my", "you", "your", "he", "she", "they", "we", "us", "it",
    "protagonist", "narrator", "user", "player", "character", "speaker", "voice",
    "man", "woman", "boy", "girl", "child", "kid", "person", "someone", "somebody",
    "anyone", "everyone", "stranger", "figure", "shadow", "crowd", "people",
    "waiter", "waitress", "bartender", "cashier", "clerk", "driver", "guard",
    "officer", "cop", "doctor", "nurse", "passenger", "customer", "patron",
    "server", "host", "hostess", "barista", "shopkeeper", "vendor", "passerby",
    "unknown", "unnamed", "none", "null", "n/a",
}

GENERIC_PLACE_NAMES = {
    "here", "there", "somewhere", "nowhere", "anywhere", "outside", "inside",
    "room", "hallway", "corridor", "door", "doorway", "window", "floor", "wall",
    "street", "road", "sidewalk", "pavement", "alley", "corner", "intersection",
    "car", "vehicle", "truck", "bus", "train", "seat", "table", "counter", "booth",
    "chair", "bed", "desk", "kitchen", "bathroom", "bedroom", "living room",
    "building", "house", "apartment", "city", "town", "world", "place", "location",
    "setting", "scene", "area", "spot", "ground", "sky", "air", "dark", "darkness",
    "unknown", "unnamed", "none", "null", "n/a",
}

HONORIFIC_TOKENS = {
    "dr", "doctor", "mr", "mrs", "ms", "miss", "prof", "professor",
    "capt", "captain", "det", "detective", "lt", "lieutenant", "sgt", "sergeant",
    "sir", "lady", "lord", "father", "sister", "brother", "officer",
    "chief", "judge", "mayor", "coach", "agent", "inspector", "master",
}

EPITHET_DESCRIPTOR_WORDS = (
    GENERIC_CHARACTER_NAMES
    | HONORIFIC_TOKENS
    | {
        "hooded", "masked", "mysterious", "unnamed", "unknown", "tall", "short",
        "old", "older", "young", "younger", "quiet", "pale", "dark", "lone",
        "strange", "tired", "weary", "blonde", "blond", "redhead", "bearded",
        "coat", "jacket", "hat", "scarf", "scar", "watch", "glasses", "suit",
        "courier", "archivist", "keeper", "owner", "manager", "attendant",
        "conductor", "receptionist", "librarian", "messenger", "caller", "visitor",
        "intruder", "suspect", "witness", "client", "guest", "neighbor", "neighbour",
        "gentleman", "youth", "elder", "teen", "teenager", "kid",
    }
)

EPITHET_PREPOSITIONS = {"in", "with", "at", "from", "by", "of", "on", "near", "behind", "under"}

PLACEHOLDER_VALUES = {
    "", "none", "n/a", "na", "null", "unknown", "unchanged", "no change",
    "same", "same as before", "none yet", "no relationships", "not established",
}

VALID_ROLES = {"protagonist", "companion", "npc", "antagonist"}
ROLE_PRIORITY = {"protagonist": 4, "antagonist": 3, "companion": 2, "npc": 1}


def _norm(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (value or "").lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    for article in ("the ", "a ", "an "):
        if cleaned.startswith(article) and len(cleaned) > len(article) + 2:
            cleaned = cleaned[len(article):]
            break
    return cleaned


def _strip_honorific_tokens(norm_name: str) -> list[str]:
    tokens = [t for t in norm_name.split() if t]
    while len(tokens) > 1 and tokens[0] in HONORIFIC_TOKENS:
        tokens = tokens[1:]
    return tokens


def _is_generic_character(name: str) -> bool:
    n = _norm(name)
    if not n or len(n) < 2 or len(n) > 80:
        return True
    if n in GENERIC_CHARACTER_NAMES:
        return True
    words = n.split()
    if len(words) <= 2 and words[-1] in GENERIC_CHARACTER_NAMES and words[0] in {
        "old", "young", "tall", "short", "quiet", "strange", "mysterious",
        "unnamed", "unknown", "other", "another", "first", "second", "lone",
        "tired", "pale", "dark", "red", "blue", "black", "white", "older", "younger",
    }:
        return True
    return False


def _is_generic_place(name: str) -> bool:
    n = _norm(name)
    if not n or len(n) < 2 or len(n) > 100:
        return True
    if n in GENERIC_PLACE_NAMES:
        return True
    words = n.split()
    if len(words) <= 2 and words[-1] in {
        "room", "street", "road", "car", "alley", "hallway", "corner", "table", "window", "door"
    } and words[0] in {
        "dark", "empty", "quiet", "small", "big", "dim", "rainy", "wet", "cold",
        "back", "front", "main", "side", "nearby", "next", "other", "my", "his", "her", "their",
    }:
        return True
    return False


def _looks_like_epithet(name: str) -> bool:
    """Return True if a character name is a descriptive handle/title rather than a personal name."""
    raw = (name or "").strip().lower()
    if not raw:
        return True
    if raw.startswith(("the ", "a ", "an ")):
        return True
    tokens = re.findall(r"[a-z0-9]+", raw)
    if not tokens:
        return True
    if any(t in EPITHET_PREPOSITIONS for t in tokens):
        return True
    if len(tokens) >= 4:
        return True
    if len(tokens) == 1 and tokens[0] in EPITHET_DESCRIPTOR_WORDS:
        return True
    if all(t in EPITHET_DESCRIPTOR_WORDS for t in tokens):
        return True
    if tokens[-1] in GENERIC_CHARACTER_NAMES:
        return True
    return False


def _looks_like_place_epithet(name: str) -> bool:
    raw = (name or "").strip().lower()
    if not raw:
        return True
    if raw.startswith(("a ", "an ", "unnamed ", "unknown ", "mysterious ")):
        return True
    tokens = re.findall(r"[a-z0-9]+", raw)
    if len(tokens) >= 5:
        return True
    if tokens and all(t in GENERIC_PLACE_NAMES | {"the", "old", "small", "dark", "quiet", "unnamed", "unknown"} for t in tokens):
        return True
    return False


def _should_upgrade_character_name(
    existing_name: str,
    candidate_name: str,
    explicit_same_as: bool = False,
) -> bool:
    """Decide whether candidate_name is a clearer/real/full name that should replace existing_name."""
    cand = (candidate_name or "").strip()
    exist = (existing_name or "").strip()
    if not cand or _is_generic_character(cand):
        return False
    if _norm(cand) == _norm(exist):
        # Upgrade pure lowercase to proper capitalization if needed
        return exist.islower() and not cand.islower()

    exist_epithet = _looks_like_epithet(exist)
    cand_epithet = _looks_like_epithet(cand)

    # Never downgrade a proper personal name to an epithet
    if not exist_epithet and cand_epithet:
        return False

    # Epithet / unnamed handle -> revealed personal name (e.g. "Woman in the Green Coat" -> "Elena")
    if exist_epithet and not cand_epithet:
        return True

    exist_tokens = _strip_honorific_tokens(_norm(exist))
    cand_tokens = _strip_honorific_tokens(_norm(cand))

    # Titled surname -> full personal name (e.g. "Dr. Vance" -> "Elena Vance")
    raw_exist_words = _norm(exist).split()
    raw_cand_words = _norm(cand).split()
    if (
        raw_exist_words
        and raw_exist_words[0] in HONORIFIC_TOKENS
        and raw_cand_words
        and raw_cand_words[0] not in HONORIFIC_TOKENS
        and len(cand_tokens) >= 2
        and exist_tokens
        and exist_tokens[-1] in cand_tokens
    ):
        return True

    # First-name or last-name expansion -> full name (e.g. "Elena" -> "Elena Vance")
    if (
        len(exist_tokens) == 1
        and len(cand_tokens) in (2, 3)
        and len(exist_tokens[0]) >= 3
        and exist_tokens[0] in (cand_tokens[0], cand_tokens[-1])
        and not cand_epithet
    ):
        return True

    # Explicit LLM identity link when candidate is a proper name and existing wasn't already a fuller proper name
    if explicit_same_as and not cand_epithet:
        if len(cand_tokens) > len(exist_tokens):
            return True
        # e.g. Nickname / alias -> revealed true name when explicitly linked
        if len(exist_tokens) == 1 and len(cand_tokens) == 1 and _norm(exist) != _norm(cand):
            return True

    return False


def _should_upgrade_place_name(
    existing_name: str,
    candidate_name: str,
    explicit_same_as: bool = False,
) -> bool:
    cand = (candidate_name or "").strip()
    exist = (existing_name or "").strip()
    if not cand or _is_generic_place(cand) or _norm(cand) == _norm(exist):
        return False
    if _looks_like_place_epithet(exist) and not _looks_like_place_epithet(cand):
        return True
    if explicit_same_as and not _looks_like_place_epithet(cand) and len(cand.split()) <= 4:
        return True
    return False


def _extract_json_block(raw: str) -> dict[str, Any]:
    cleaned = (raw or "").strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    parsed = json.loads(cleaned)
    return parsed if isinstance(parsed, dict) else {}


def _name_tokens_for_match(name: str, aliases: list[str]) -> set[str]:
    norms = {_norm(name)} | {_norm(a) for a in aliases if a}
    norms.discard("")
    return norms


def _find_by_exact_label(label: str, existing_rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    target = _norm(label)
    if not target:
        return None
    for row in existing_rows:
        if target in _name_tokens_for_match(row["name"], row["aliases"]):
            return row
    return None


def _match_entity(
    candidate_name: str,
    candidate_aliases: list[str],
    existing_rows: list[dict[str, Any]],
) -> dict[str, Any] | None:
    cand_norms = _name_tokens_for_match(candidate_name, candidate_aliases)
    if not cand_norms:
        return None

    # Pass 1: exact normalized name/alias overlap
    for row in existing_rows:
        row_norms = _name_tokens_for_match(row["name"], row["aliases"])
        if cand_norms & row_norms:
            return row

    # Pass 2: single-token first/last name overlap (with honorific stripping, e.g. "Dr. Vance" <-> "Elena Vance")
    for row in existing_rows:
        row_norms = _name_tokens_for_match(row["name"], row["aliases"])
        for cn in cand_norms:
            cn_tokens = _strip_honorific_tokens(cn)
            for rn in row_norms:
                rn_tokens = _strip_honorific_tokens(rn)
                if len(cn_tokens) == 1 and len(rn_tokens) >= 2 and len(cn_tokens[0]) >= 3:
                    if cn_tokens[0] not in EPITHET_DESCRIPTOR_WORDS and cn_tokens[0] in (rn_tokens[0], rn_tokens[-1]):
                        return row
                if len(rn_tokens) == 1 and len(cn_tokens) >= 2 and len(rn_tokens[0]) >= 3:
                    if rn_tokens[0] not in EPITHET_DESCRIPTOR_WORDS and rn_tokens[0] in (cn_tokens[0], cn_tokens[-1]):
                        return row
    return None


def _count_distinct_message_mentions(
    messages: list[dict[str, Any]],
    name: str,
    aliases: list[str],
) -> int:
    """Count how many distinct messages mention this entity (used during full-scene scans)."""
    probes = set()
    for raw in [name, *aliases]:
        n = _norm(raw)
        if len(n) >= 3:
            probes.add(n)
            parts = [p for p in n.split() if len(p) >= 4 and p not in GENERIC_CHARACTER_NAMES and p not in GENERIC_PLACE_NAMES]
            if len(parts) == 1:
                probes.add(parts[0])
    if not probes:
        return 1
    patterns = [re.compile(rf"\b{re.escape(p)}\b") for p in probes]
    hits = 0
    for msg in messages:
        norm_body = _norm(msg.get("content") or "")
        if any(pat.search(norm_body) for pat in patterns):
            hits += 1
    return max(1, hits)


def _last_mention_offset(text_norm: str, name: str, aliases: list[str]) -> int:
    """Return the rightmost character offset where this place appears in normalized text (-1 if absent)."""
    best = -1
    for raw in [name, *aliases]:
        n = _norm(raw)
        if len(n) >= 3:
            pos = text_norm.rfind(n)
            if pos > best:
                best = pos
    return best


def _merge_aliases(
    existing_aliases: list[str],
    new_aliases: list[str],
    primary_name: str,
    is_place: bool,
    keep_former_names: list[str] | None = None,
) -> list[str]:
    primary_norm = _norm(primary_name)
    seen = {primary_norm}
    merged: list[str] = []

    # Preserve former profile names / epithets first so future mentions resolve back to this card
    for raw in keep_former_names or []:
        clean = str(raw).strip()
        n = _norm(clean)
        if not n or n in seen or n in GENERIC_CHARACTER_NAMES:
            continue
        seen.add(n)
        merged.append(clean)

    for raw in [*existing_aliases, *new_aliases]:
        clean = str(raw).strip()
        n = _norm(clean)
        if not n or n in seen:
            continue
        if is_place and _is_generic_place(clean):
            continue
        if not is_place and _is_generic_character(clean):
            continue
        seen.add(n)
        merged.append(clean)
    return merged[:10]


def _is_placeholder(text: str) -> bool:
    return re.sub(r"[.\s]+$", "", (text or "").strip().lower()) in PLACEHOLDER_VALUES


def _merge_relationships(
    existing: str,
    incoming: str,
    other_character_names: list[str] | None = None,
) -> str:
    """Dynamically update relationships while preserving ties to off-screen characters."""
    cur = (existing or "").strip()
    new = (incoming or "").strip()
    if _is_placeholder(new):
        return cur
    if not cur:
        return new[:480]
    if new.lower() == cur.lower():
        return cur

    # Start with the freshly updated relationships summary, then check if any established
    # clause about another known character in `existing` was omitted because they were off-screen.
    new_lower = new.lower()
    other_probes: list[tuple[str, str]] = []
    for raw_name in other_character_names or []:
        n = _norm(raw_name)
        if not n or _looks_like_epithet(raw_name):
            continue
        first = _strip_honorific_tokens(n)[0] if _strip_honorific_tokens(n) else ""
        if len(n) >= 3:
            other_probes.append((n, first if len(first) >= 3 else n))

    preserved_clauses: list[str] = []
    if other_probes:
        clauses = [c.strip() for c in re.split(r"[;\n]+|(?<=\.)\s+", cur) if c.strip()]
        for clause in clauses:
            clause_norm = _norm(clause)
            for full_n, first_n in other_probes:
                in_clause = bool(re.search(rf"\b{re.escape(first_n)}\b", clause_norm))
                in_new = bool(
                    re.search(rf"\b{re.escape(full_n)}\b", _norm(new_lower))
                    or re.search(rf"\b{re.escape(first_n)}\b", _norm(new_lower))
                )
                if in_clause and not in_new:
                    if clause not in preserved_clauses:
                        preserved_clauses.append(clause.rstrip("."))
                    break

    if preserved_clauses:
        combined = new.rstrip(" ;.") + "; " + "; ".join(preserved_clauses)
        return combined[:480].strip()
    return new[:480]


def _merge_static_core(existing: str, incoming: str, was_renamed: bool = False) -> str:
    """Keep rich core traits stable, while allowing brief initial impressions to flesh out."""
    cur = (existing or "").strip()
    new = (incoming or "").strip()
    if _is_placeholder(new):
        return cur
    if not cur:
        return new[:500]
    if new.lower() == cur.lower():
        return cur
    if cur.lower() in new.lower():
        return new[:500]
    if new.lower() in cur.lower():
        return cur
    # If the initial core was very short or came from a brief unnamed sighting, enrich it
    if len(cur) < 120 or was_renamed:
        if len(cur) + len(new) + 2 <= 500:
            return f"{cur.rstrip('. ')}. {new}"[:500]
        if len(new) > len(cur) + 25:
            return new[:500]
    return cur


def _format_character_row(row) -> dict[str, Any]:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    item["always_include"] = bool(item["always_include"])
    item["tier"] = item.get("tier") or "canon"
    item["mention_count"] = int(item.get("mention_count") or 1)
    return item


def _format_place_row(row) -> dict[str, Any]:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    item["tier"] = item.get("tier") or "canon"
    item["mention_count"] = int(item.get("mention_count") or 1)
    return item


def _format_scene_row(row) -> dict[str, Any]:
    item = dict(row)
    item["present_character_ids"] = parse_json_list(item["present_character_ids"])
    return item


def _rewrite_epithet_in_other_relationships(
    conn: sqlite3.Connection,
    story_id: str,
    old_name: str,
    new_name: str,
    exclude_char_id: str,
    chars_in_db: list[dict[str, Any]] | None = None,
    now: str | None = None,
) -> None:
    """When an unnamed epithet is identified (e.g. 'Woman in the Green Coat' -> 'Elena'),
    quietly update references to the old epithet in other characters' relationships."""
    if not old_name or not new_name or _norm(old_name) == _norm(new_name):
        return
    if not _looks_like_epithet(old_name):
        return
    ts = now or utc_now()
    # Match optional leading "the " before the old epithet
    stripped = re.sub(r"^(?:the|a|an)\s+", "", old_name.strip(), flags=re.IGNORECASE)
    if len(stripped) < 4:
        return
    pattern = re.compile(rf"\b(?:the\s+)?{re.escape(stripped)}\b", re.IGNORECASE)
    rows = conn.execute(
        "SELECT * FROM characters WHERE story_id = ? AND id != ? AND TRIM(relationships) != ''",
        (story_id, exclude_char_id),
    ).fetchall()
    for row in rows:
        rel = row["relationships"] or ""
        updated_rel = pattern.sub(new_name, rel)
        if updated_rel != rel:
            conn.execute(
                "UPDATE characters SET relationships = ?, updated_at = ? WHERE id = ?",
                (updated_rel, ts, row["id"]),
            )
            if (row["tier"] or "canon") == "canon":
                sync_fts_entry(
                    conn,
                    story_id,
                    "character",
                    row["id"],
                    row["name"],
                    f"{row['static_core']}\n{row['dynamic_state']}\n{updated_rel}",
                )
            if chars_in_db is not None:
                for mem in chars_in_db:
                    if mem["id"] == row["id"]:
                        mem["relationships"] = updated_rel
                        break


def merge_character_profiles(
    conn: sqlite3.Connection,
    keep_id: str,
    drop_id: str,
    preferred_name: str | None = None,
) -> dict[str, Any]:
    """Merge duplicate character `drop_id` into `keep_id`, preserving all canon data,
    aliases, scene presence, proposals, and FTS5 index cleanly."""
    if keep_id == drop_id:
        raise ValueError("Cannot merge a character into itself.")
    keep_row = conn.execute("SELECT * FROM characters WHERE id = ?", (keep_id,)).fetchone()
    drop_row = conn.execute("SELECT * FROM characters WHERE id = ?", (drop_id,)).fetchone()
    if keep_row is None or drop_row is None:
        raise ValueError("Character not found.")
    if keep_row["story_id"] != drop_row["story_id"]:
        raise ValueError("Characters belong to different stories.")

    keep = _format_character_row(keep_row)
    drop = _format_character_row(drop_row)
    story_id = keep["story_id"]
    now = utc_now()

    # Determine surviving name
    if preferred_name and preferred_name.strip():
        final_name = preferred_name.strip()
    elif _looks_like_epithet(keep["name"]) and not _looks_like_epithet(drop["name"]):
        final_name = drop["name"]
    else:
        final_name = keep["name"]

    former_names = [n for n in (keep["name"], drop["name"]) if _norm(n) != _norm(final_name)]
    merged_aliases = _merge_aliases(
        keep["aliases"],
        drop["aliases"],
        final_name,
        is_place=False,
        keep_former_names=former_names,
    )

    # Prefer higher-priority role if one was defaulted to npc
    keep_role = keep["role"] if keep["role"] in VALID_ROLES else "npc"
    drop_role = drop["role"] if drop["role"] in VALID_ROLES else "npc"
    final_role = keep_role if ROLE_PRIORITY.get(keep_role, 1) >= ROLE_PRIORITY.get(drop_role, 1) else drop_role

    # Combine static_core, dynamic_state, relationships
    final_static = _merge_static_core(keep["static_core"], drop["static_core"], was_renamed=True)
    # Prefer the more recently updated non-empty dynamic_state
    if keep["dynamic_state"] and drop["dynamic_state"]:
        final_dynamic = (
            drop["dynamic_state"]
            if (drop["updated_at"] or "") > (keep["updated_at"] or "")
            else keep["dynamic_state"]
        )
    else:
        final_dynamic = keep["dynamic_state"] or drop["dynamic_state"]

    other_names = [
        r["name"]
        for r in conn.execute(
            "SELECT name FROM characters WHERE story_id = ? AND id NOT IN (?, ?) AND tier != 'dismissed'",
            (story_id, keep_id, drop_id),
        ).fetchall()
    ]
    if keep["relationships"] and drop["relationships"]:
        if (drop["updated_at"] or "") > (keep["updated_at"] or ""):
            final_rel = _merge_relationships(keep["relationships"], drop["relationships"], other_names)
        else:
            final_rel = _merge_relationships(drop["relationships"], keep["relationships"], other_names)
    else:
        final_rel = keep["relationships"] or drop["relationships"]

    final_tier = "canon" if ("canon" in (keep["tier"], drop["tier"])) else "passing"
    final_always = 1 if (keep["always_include"] or drop["always_include"]) else 0
    final_mentions = max(1, int(keep["mention_count"]) + int(drop["mention_count"]))
    last_scene_id = keep.get("last_seen_scene_id") or drop.get("last_seen_scene_id")
    last_turn_id = keep.get("last_seen_turn_id") or drop.get("last_seen_turn_id")

    conn.execute(
        """
        UPDATE characters
        SET name = ?, aliases = ?, role = ?, static_core = ?, dynamic_state = ?, relationships = ?,
            always_include = ?, tier = ?, mention_count = ?,
            last_seen_scene_id = ?, last_seen_turn_id = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            final_name,
            dump_json_list(merged_aliases),
            final_role,
            final_static,
            final_dynamic,
            final_rel,
            final_always,
            final_tier,
            final_mentions,
            last_scene_id,
            last_turn_id,
            now,
            keep_id,
        ),
    )

    # Re-point scenes & pending proposals from drop_id -> keep_id
    replace_character_in_scenes(conn, story_id, drop_id, keep_id)
    conn.execute(
        "UPDATE canon_proposals SET target_id = ? WHERE target_id = ?",
        (keep_id, drop_id),
    )

    # Remove duplicate card & its FTS entry
    delete_fts_entry(conn, "character", drop_id)
    conn.execute("DELETE FROM characters WHERE id = ?", (drop_id,))

    if final_tier == "canon":
        sync_fts_entry(
            conn,
            story_id,
            "character",
            keep_id,
            final_name,
            f"{final_static}\n{final_dynamic}\n{final_rel}",
        )

    for old_ep in former_names:
        _rewrite_epithet_in_other_relationships(conn, story_id, old_ep, final_name, keep_id, now=now)

    updated = conn.execute("SELECT * FROM characters WHERE id = ?", (keep_id,)).fetchone()
    return _format_character_row(updated)


def _load_visible_bundle(conn, story_id: str, scene_id: str) -> tuple[list[dict], list[dict], dict]:
    chars = [
        _format_character_row(r)
        for r in conn.execute(
            """
            SELECT * FROM characters
            WHERE story_id = ? AND tier != 'dismissed'
            ORDER BY CASE WHEN tier = 'canon' THEN 0 ELSE 1 END ASC, always_include DESC, name ASC
            """,
            (story_id,),
        ).fetchall()
    ]
    places = [
        _format_place_row(r)
        for r in conn.execute(
            """
            SELECT * FROM places
            WHERE story_id = ? AND tier != 'dismissed'
            ORDER BY CASE WHEN tier = 'canon' THEN 0 ELSE 1 END ASC, name ASC
            """,
            (story_id,),
        ).fetchall()
    ]
    scene = _format_scene_row(conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone())
    return chars, places, scene


def _empty_result(chars: list[dict], places: list[dict], scene: dict) -> dict[str, Any]:
    return {
        "characters": chars,
        "places": places,
        "scene": scene,
        "created_canon_names": [],
        "promoted_names": [],
        "renamed_names": [],
        "merged_names": [],
        "departed_names": [],
        "moved_to_place": None,
        "passing_added_count": 0,
        "summary_note": "",
    }


async def extract_scene_entities(
    scene_id: str,
    requested_provider: str | None = None,
    requested_model: str | None = None,
    full_scene: bool = False,
) -> dict[str, Any]:
    """Three-tier living continuity extractor: Canon vs In Passing vs Dismissed.

    - Major characters & active scene settings enter Canon immediately.
    - 1-line background extras & mentioned-only places go quietly into 'passing' (0 tokens).
    - Recurring 'passing' entities auto-promote to 'canon' once seen >= 2 times or taking an active role.
    - When an unnamed/titled/partial-name character reveals their real or full name, their existing
      profile is upgraded in-place (preserving the old handle as an alias) or auto-merged if duplicated.
    - Existing characters' dynamic_state AND relationships evolve continuously turn by turn.
    """
    with db_session() as conn:
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene is None:
            raise ValueError("Scene not found")
        story_id = scene["story_id"]
        story = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        messages = get_active_branch_messages(conn, scene_id)
        visible_chars, visible_places, formatted_scene = _load_visible_bundle(conn, story_id, scene_id)
        if not messages:
            return _empty_result(visible_chars, visible_places, formatted_scene)

        all_chars = [
            _format_character_row(r)
            for r in conn.execute("SELECT * FROM characters WHERE story_id = ?", (story_id,)).fetchall()
        ]
        all_places = [
            _format_place_row(r)
            for r in conn.execute("SELECT * FROM places WHERE story_id = ?", (story_id,)).fetchall()
        ]
        settings = get_all_settings(conn)

    latest_turn_id = messages[-1]["id"]
    latest_turn_norm = _norm(" ".join(m["content"] for m in messages[-2:]))
    slice_messages = messages[-20:] if full_scene else messages[-4:]
    transcript = "\n\n".join(
        f"{'PROTAGONIST' if m['role'] == 'user' else 'NARRATION'}: {m['content']}"
        for m in slice_messages
    )

    canon_chars = [c for c in all_chars if c["tier"] == "canon"]
    passing_chars = [c for c in all_chars if c["tier"] == "passing"]
    canon_places = [p for p in all_places if p["tier"] == "canon"]
    passing_places = [p for p in all_places if p["tier"] == "passing"]

    present_id_set = set(formatted_scene["present_character_ids"])
    currently_present_names = [c["name"] for c in canon_chars if c["id"] in present_id_set]
    current_place_obj = next((p for p in all_places if p["id"] == formatted_scene["place_id"]), None)

    def _fmt_char_dossiers(items: list[dict[str, Any]]) -> str:
        if not items:
            return "  (none)"
        lines: list[str] = []
        for it in items:
            aka = f" (aka {', '.join(it['aliases'])})" if it["aliases"] else ""
            presence = ", present" if it["id"] in present_id_set else ""
            parts = [f"  - {it['name']}{aka} [{it['role']}{presence}]"]
            if it["static_core"]:
                parts.append(f"Core: {it['static_core'][:140]}")
            if it["dynamic_state"]:
                parts.append(f"State: {it['dynamic_state'][:100]}")
            if it["relationships"]:
                parts.append(f"Relationships: {it['relationships'][:180]}")
            lines.append(" | ".join(parts))
        return "\n".join(lines)

    def _fmt_place_dossiers(items: list[dict[str, Any]]) -> str:
        if not items:
            return "  (none)"
        lines: list[str] = []
        for it in items:
            aka = f" (aka {', '.join(it['aliases'])})" if it["aliases"] else ""
            desc = f" | {it['description'][:110]}" if it["description"] else ""
            lines.append(f"  - {it['name']}{aka}{desc}")
        return "\n".join(lines)

    protagonist_hint = (story["protagonist_name"] or "").strip() if story else ""

    provider_name = requested_provider or settings.get("default_provider") or "ollama"
    if provider_name == "gemini":
        provider = GeminiProvider(settings.get("gemini_api_key", ""))
        model_name = requested_model or settings.get("gemini_model") or "gemini-4-hydrogen"
        ctx_tokens = int(settings.get("gemini_context_tokens", "24000"))
    else:
        provider = OllamaProvider(settings.get("ollama_url", "http://127.0.0.1:11434"))
        model_name = requested_model or settings.get("ollama_model") or ""
        ctx_tokens = int(settings.get("ollama_context_tokens", "6500"))
        if not model_name:
            return _empty_result(visible_chars, visible_places, formatted_scene)

    sys_prompt = (
        "You are a disciplined literary continuity archivist. Analyze the scene excerpt and return ONLY valid JSON.\n"
        "JSON schema:\n"
        "{\n"
        '  "characters": [\n'
        "    {\n"
        '      "name": "Best real or full name known so far (reuse exact known name unless a better real/full name was just revealed)",\n'
        '      "same_as_existing": "EXACT existing profile name from the lists below if this person was previously tracked under an unnamed description, title, nickname, or partial name (e.g. \'Woman in the Green Coat\' or \'Elena\' when full name \'Elena Vance\' is revealed); else empty string",\n'
        '      "aliases": ["nickname, title, or former epithet if any"],\n'
        '      "role": "protagonist|companion|npc|antagonist",\n'
        '      "significance": "major|passing",\n'
        '      "static_core": "1-2 concise factual observations (appearance, voice, background, role)",\n'
        '      "dynamic_state": "Current mood, goal, or concrete state in this moment",\n'
        '      "relationships": "Complete up-to-date 1-2 sentence summary of this character\'s ties to other characters (carry forward existing relationships shown below AND update/add any new bonds, tensions, alliances, trust shifts, or reveals from this excerpt)",\n'
        '      "present_now": true\n'
        "    }\n"
        "  ],\n"
        '  "departed_characters": ["Exact name of a character who explicitly exited or left the scene/room in this excerpt"],\n'
        '  "places": [\n'
        "    {\n"
        '      "name": "Proper or distinctive place name (reuse exact known name unless a real proper name was just revealed)",\n'
        '      "same_as_existing": "EXACT existing place name if this is the same place previously tracked under a different description; else empty string",\n'
        '      "aliases": [],\n'
        '      "description": "1-2 concise physical details from the text",\n'
        '      "atmosphere": "3-6 word mood/light/sound note",\n'
        '      "role_in_scene": "current_setting|moved_here|mentioned_only"\n'
        "    }\n"
        "  ],\n"
        '  "time_atmosphere": "Short time/weather line ONLY if clearly stated (e.g. \'2:14 AM · Rain on glass\'), else empty string"\n'
        "}\n\n"
        "CRITICAL CLASSIFICATION RULES:\n"
        "1. IDENTITY LINKING (NO DUPLICATES): Always compare characters in the excerpt against Known Canon Characters and Previously Seen In Passing (including their Core/State clues). If a previously unnamed, titled, or described character (e.g. 'Woman in the Green Coat', 'The Bartender', 'Dr. Vance') reveals their real or full name (e.g. 'Elena' or 'Elena Vance'), DO NOT create a separate entry—put the revealed real/full name in \"name\" and put the EXACT old profile name in \"same_as_existing\".\n"
        "2. LIVING RELATIONSHIPS: Whenever two characters interact, reveal history, argue, confide, bond, or shift trust, ALWAYS update \"relationships\" on BOTH characters involved (carrying forward their prior ties shown below so nothing is lost).\n"
        "3. significance = \"major\" ONLY for characters with real story weight: the protagonist, someone having a meaningful conversation/confrontation/bond, or someone driving the plot.\n"
        "4. significance = \"passing\" for brief background or transactional extras (e.g. a named shopkeeper/clerk/bartender/waiter/driver handing over an item, or someone only briefly named in passing).\n"
        "5. role_in_scene:\n"
        "   - \"current_setting\": the action is taking place here right now.\n"
        "   - \"moved_here\": the characters physically traveled/walked into this place during this excerpt.\n"
        "   - \"mentioned_only\": only talked about, remembered, or named as a future destination (NOT where the scene currently happens).\n"
        "6. departed_characters: ONLY include someone who explicitly walked out, drove away, or left the scene in this excerpt (and set their present_now to false if also listed).\n"
        "7. NEVER include unnamed generic people ('man', 'woman', 'bartender', 'shopkeeper', 'stranger', 'narrator', 'protagonist', 'you', 'I') or generic spaces ('room', 'street', 'hallway', 'car', 'counter', 'outside').\n"
        "8. Pure JSON only. No markdown commentary."
    )

    user_prompt = (
        f"Story Title: {story['title'] if story else ''}\n"
        f"Protagonist Name: {protagonist_hint or '(unnamed)'}\n"
        f"Current Scene Location: {current_place_obj['name'] if current_place_obj else '(unset)'}\n"
        f"Currently Present in Room: {', '.join(currently_present_names) or 'None'}\n\n"
        f"Known Canon Characters:\n{_fmt_char_dossiers(canon_chars)}\n\n"
        f"Previously Seen In Passing (Characters):\n{_fmt_char_dossiers(passing_chars)}\n\n"
        f"Known Canon Places:\n{_fmt_place_dossiers(canon_places)}\n\n"
        f"Previously Seen In Passing (Places):\n{_fmt_place_dossiers(passing_places)}\n\n"
        f"Scene Excerpt:\n{transcript}"
    )

    try:
        raw_output = await provider.complete_text(
            system_prompt=sys_prompt,
            user_prompt=user_prompt,
            params=GenerationParams(
                model=model_name,
                context_tokens=ctx_tokens,
                temperature=0.12,
                top_p=0.85,
                repeat_penalty=1.05,
                max_output_tokens=1200,
            ),
        )
        parsed = _extract_json_block(raw_output)
    except Exception:
        return _empty_result(visible_chars, visible_places, formatted_scene)

    created_canon_names: list[str] = []
    promoted_names: list[str] = []
    renamed_names: list[str] = []
    merged_names: list[str] = []
    departed_names: list[str] = []
    moved_to_place: str | None = None
    passing_added_count = 0
    now = utc_now()

    with db_session() as conn:
        scene_row = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene_row is None:
            raise ValueError("Scene not found")

        chars_in_db = [
            _format_character_row(r)
            for r in conn.execute("SELECT * FROM characters WHERE story_id = ?", (story_id,)).fetchall()
        ]
        places_in_db = [
            _format_place_row(r)
            for r in conn.execute("SELECT * FROM places WHERE story_id = ?", (story_id,)).fetchall()
        ]

        present_ids = parse_json_list(scene_row["present_character_ids"])
        present_set = set(present_ids)
        initial_place_id = scene_row["place_id"]
        current_place_id = initial_place_id
        current_time_atmo = scene_row["time_atmosphere"] or ""
        scene_changed = False

        # Track explicit departures first so we don't accidentally re-stage someone who just left
        departed_norms: set[str] = set()
        raw_departed = parsed.get("departed_characters") or []
        for dep_name in raw_departed:
            if isinstance(dep_name, str) and dep_name.strip():
                departed_norms.add(_norm(dep_name))

        # 1. Process characters
        for item in parsed.get("characters") or []:
            if not isinstance(item, dict):
                continue
            cname = str(item.get("name") or "").strip()
            if _is_generic_character(cname):
                continue

            same_as_raw = str(item.get("same_as_existing") or "").strip()
            aliases_raw = item.get("aliases") or []
            raw_alias_strings = [
                str(a).strip()
                for a in aliases_raw
                if isinstance(a, str) and str(a).strip() and _norm(str(a)) != _norm(cname)
            ]
            aliases = [a for a in raw_alias_strings if not _is_generic_character(a)]

            role = str(item.get("role") or "companion").strip().lower()
            if role not in VALID_ROLES:
                role = "npc"
            is_protagonist = bool(protagonist_hint and _norm(cname) == _norm(protagonist_hint)) or role == "protagonist"
            if is_protagonist:
                role = "protagonist"

            sig_raw = str(item.get("significance") or "passing").strip().lower()
            is_major = is_protagonist or sig_raw == "major"
            static_core = str(item.get("static_core") or "").strip()[:500]
            dynamic_state = str(item.get("dynamic_state") or "").strip()[:300]
            relationships = str(item.get("relationships") or "").strip()[:480]
            present_now = bool(item.get("present_now", True))
            if _norm(cname) in departed_norms or (same_as_raw and _norm(same_as_raw) in departed_norms):
                present_now = False

            # Identity resolution: check explicit same_as_existing AND name/alias match (including raw epithets)
            same_match: dict[str, Any] | None = None
            if same_as_raw and not _is_placeholder(same_as_raw):
                same_match = _find_by_exact_label(same_as_raw, chars_in_db) or _match_entity(
                    same_as_raw, [], chars_in_db
                )
            name_match = _match_entity(cname, raw_alias_strings, chars_in_db)

            # If BOTH exist as two separate profiles in DB, auto-merge them immediately!
            matched: dict[str, Any] | None = None
            if same_match and name_match and same_match["id"] != name_match["id"]:
                if same_match["tier"] == "dismissed" and name_match["tier"] == "dismissed":
                    continue
                # Keep the profile with the better proper name (preferring name_match if not an epithet)
                if _looks_like_epithet(same_match["name"]) and not _looks_like_epithet(name_match["name"]):
                    keep_obj, drop_obj = name_match, same_match
                elif _looks_like_epithet(name_match["name"]) and not _looks_like_epithet(same_match["name"]):
                    keep_obj, drop_obj = same_match, name_match
                else:
                    keep_obj, drop_obj = name_match, same_match

                preferred = cname if _should_upgrade_character_name(keep_obj["name"], cname, True) else keep_obj["name"]
                merged_row = merge_character_profiles(conn, keep_obj["id"], drop_obj["id"], preferred_name=preferred)
                chars_in_db = [c for c in chars_in_db if c["id"] != drop_obj["id"]]
                for idx, c in enumerate(chars_in_db):
                    if c["id"] == keep_obj["id"]:
                        chars_in_db[idx] = merged_row
                        matched = merged_row
                        break
                if drop_obj["id"] in present_set:
                    present_ids = [
                        keep_obj["id"] if pid == drop_obj["id"] else pid for pid in present_ids
                    ]
                    # Deduplicate while preserving order
                    present_ids = list(dict.fromkeys(present_ids))
                    present_set = set(present_ids)
                merged_names.append(f"{drop_obj['name']} → {merged_row['name']}")
            else:
                matched = same_match or name_match

            if matched:
                # Permanently respect user dismissals
                if matched["tier"] == "dismissed":
                    continue

                old_name = matched["name"]
                explicit_link = bool(same_match and same_match["id"] == matched["id"])
                should_rename = _should_upgrade_character_name(old_name, cname, explicit_same_as=explicit_link)
                next_name = cname if should_rename else old_name
                former_names = [old_name] if should_rename else []
                if same_as_raw and _norm(same_as_raw) != _norm(next_name) and _norm(same_as_raw) != _norm(old_name):
                    former_names.append(same_as_raw)

                is_new_turn_or_scene = (
                    matched.get("last_seen_turn_id") != latest_turn_id
                    or matched.get("last_seen_scene_id") != scene_id
                )
                next_mentions = matched["mention_count"] + (1 if is_new_turn_or_scene else 0)
                if full_scene:
                    msg_hits = _count_distinct_message_mentions(
                        slice_messages, next_name, [*matched["aliases"], *aliases, *former_names]
                    )
                    next_mentions = max(next_mentions, msg_hits)

                merged_aliases = _merge_aliases(
                    matched["aliases"],
                    aliases,
                    next_name,
                    is_place=False,
                    keep_former_names=former_names,
                )

                # Evolve role if previously defaulted to npc and now protagonist/companion/antagonist
                next_role = matched["role"]
                if is_protagonist:
                    next_role = "protagonist"
                elif next_role == "npc" and role in ("companion", "antagonist"):
                    next_role = role

                other_char_names = [
                    c["name"]
                    for c in chars_in_db
                    if c["id"] != matched["id"] and c["tier"] != "dismissed"
                ]
                next_static = _merge_static_core(matched["static_core"], static_core, was_renamed=should_rename)
                next_dynamic = (
                    dynamic_state
                    if (dynamic_state and not _is_placeholder(dynamic_state) and dynamic_state != matched["dynamic_state"])
                    else matched["dynamic_state"]
                )
                next_rel = _merge_relationships(matched["relationships"], relationships, other_char_names)

                was_passing = matched["tier"] == "passing"
                should_promote = was_passing and (is_major or next_mentions >= 2)
                next_tier = "canon" if (matched["tier"] == "canon" or should_promote) else "passing"

                conn.execute(
                    """
                    UPDATE characters
                    SET name = ?, aliases = ?, role = ?, static_core = ?, dynamic_state = ?, relationships = ?,
                        tier = ?, mention_count = ?, last_seen_scene_id = ?, last_seen_turn_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        next_name,
                        dump_json_list(merged_aliases),
                        next_role,
                        next_static,
                        next_dynamic,
                        next_rel,
                        next_tier,
                        next_mentions,
                        scene_id,
                        latest_turn_id,
                        now,
                        matched["id"],
                    ),
                )

                # Update in-memory copy
                matched["name"] = next_name
                matched["aliases"] = merged_aliases
                matched["role"] = next_role
                matched["static_core"] = next_static
                matched["dynamic_state"] = next_dynamic
                matched["relationships"] = next_rel
                matched["tier"] = next_tier
                matched["mention_count"] = next_mentions
                matched["last_seen_scene_id"] = scene_id
                matched["last_seen_turn_id"] = latest_turn_id

                if should_rename:
                    renamed_names.append(f"{old_name} → {next_name}")
                    _rewrite_epithet_in_other_relationships(
                        conn, story_id, old_name, next_name, matched["id"], chars_in_db=chars_in_db, now=now
                    )

                if next_tier == "canon":
                    sync_fts_entry(
                        conn,
                        story_id,
                        "character",
                        matched["id"],
                        next_name,
                        f"{next_static}\n{next_dynamic}\n{next_rel}",
                    )
                    if should_promote:
                        promoted_names.append(next_name)
                    if present_now and matched["id"] not in present_set:
                        present_ids.append(matched["id"])
                        present_set.add(matched["id"])
                        scene_changed = True
                continue

            # Brand new character
            initial_mentions = (
                _count_distinct_message_mentions(slice_messages, cname, aliases)
                if full_scene
                else 1
            )
            initial_tier = "canon" if (is_major or initial_mentions >= 2) else "passing"
            clean_rel = "" if _is_placeholder(relationships) else relationships
            cid = new_id()
            conn.execute(
                """
                INSERT INTO characters (
                    id, story_id, name, aliases, role, static_core, dynamic_state,
                    relationships, always_include, tier, mention_count,
                    last_seen_scene_id, last_seen_turn_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cid,
                    story_id,
                    cname,
                    dump_json_list(aliases),
                    role,
                    static_core,
                    dynamic_state,
                    clean_rel,
                    initial_tier,
                    initial_mentions,
                    scene_id,
                    latest_turn_id,
                    now,
                    now,
                ),
            )
            new_char = _format_character_row(
                conn.execute("SELECT * FROM characters WHERE id = ?", (cid,)).fetchone()
            )
            chars_in_db.append(new_char)

            if initial_tier == "canon":
                sync_fts_entry(
                    conn,
                    story_id,
                    "character",
                    cid,
                    cname,
                    f"{static_core}\n{dynamic_state}\n{clean_rel}",
                )
                created_canon_names.append(cname)
                if present_now and cid not in present_set:
                    present_ids.append(cid)
                    present_set.add(cid)
                    scene_changed = True
            else:
                passing_added_count += 1

        # 2. Unstage characters who explicitly departed the scene
        for dep_name in raw_departed:
            if not isinstance(dep_name, str) or not dep_name.strip():
                continue
            matched = _match_entity(dep_name.strip(), [], chars_in_db)
            if matched and matched["id"] in present_set:
                present_ids = [pid for pid in present_ids if pid != matched["id"]]
                present_set.discard(matched["id"])
                departed_names.append(matched["name"])
                scene_changed = True

        # 3. Process places (collect active setting candidates to pick the final destination cleanly)
        active_setting_candidates: list[tuple[int, int, str, str]] = []

        for item in parsed.get("places") or []:
            if not isinstance(item, dict):
                continue
            pname = str(item.get("name") or "").strip()
            if _is_generic_place(pname):
                continue

            same_place_raw = str(item.get("same_as_existing") or "").strip()
            aliases_raw = item.get("aliases") or []
            aliases = [
                str(a).strip()
                for a in aliases_raw
                if isinstance(a, str)
                and str(a).strip()
                and _norm(str(a)) != _norm(pname)
                and not _is_generic_place(str(a))
            ]

            role_in_scene = str(item.get("role_in_scene") or "mentioned_only").strip().lower()
            if role_in_scene not in {"current_setting", "moved_here", "mentioned_only"}:
                role_in_scene = "mentioned_only"

            description = str(item.get("description") or "").strip()[:500]
            atmosphere = str(item.get("atmosphere") or "").strip()[:160]
            is_active_setting = role_in_scene in {"current_setting", "moved_here"}

            same_place_match = (
                (_find_by_exact_label(same_place_raw, places_in_db) or _match_entity(same_place_raw, [], places_in_db))
                if (same_place_raw and not _is_placeholder(same_place_raw))
                else None
            )
            matched = same_place_match or _match_entity(pname, aliases, places_in_db)

            if matched:
                if matched["tier"] == "dismissed":
                    continue

                old_pname = matched["name"]
                should_rename_place = _should_upgrade_place_name(
                    old_pname, pname, explicit_same_as=bool(same_place_match)
                )
                next_pname = pname if should_rename_place else old_pname
                former_pnames = [old_pname] if should_rename_place else []

                is_new_turn_or_scene = (
                    matched.get("last_seen_turn_id") != latest_turn_id
                    or matched.get("last_seen_scene_id") != scene_id
                )
                next_mentions = matched["mention_count"] + (1 if is_new_turn_or_scene else 0)
                if full_scene:
                    msg_hits = _count_distinct_message_mentions(
                        slice_messages, next_pname, [*matched["aliases"], *aliases, *former_pnames]
                    )
                    next_mentions = max(next_mentions, msg_hits)

                merged_aliases = _merge_aliases(
                    matched["aliases"],
                    aliases,
                    next_pname,
                    is_place=True,
                    keep_former_names=former_pnames,
                )
                next_desc = _merge_static_core(matched["description"], description, was_renamed=should_rename_place)
                next_atmo = matched["atmosphere"] or atmosphere

                was_passing = matched["tier"] == "passing"
                should_promote = was_passing and (is_active_setting or next_mentions >= 2)
                next_tier = "canon" if (matched["tier"] == "canon" or should_promote) else "passing"

                conn.execute(
                    """
                    UPDATE places
                    SET name = ?, aliases = ?, description = ?, atmosphere = ?,
                        tier = ?, mention_count = ?, last_seen_scene_id = ?, last_seen_turn_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        next_pname,
                        dump_json_list(merged_aliases),
                        next_desc,
                        next_atmo,
                        next_tier,
                        next_mentions,
                        scene_id,
                        latest_turn_id,
                        now,
                        matched["id"],
                    ),
                )

                matched["name"] = next_pname
                matched["aliases"] = merged_aliases
                matched["description"] = next_desc
                matched["atmosphere"] = next_atmo
                matched["tier"] = next_tier
                matched["mention_count"] = next_mentions
                matched["last_seen_scene_id"] = scene_id
                matched["last_seen_turn_id"] = latest_turn_id

                if should_rename_place:
                    renamed_names.append(f"{old_pname} → {next_pname}")

                if next_tier == "canon":
                    sync_fts_entry(
                        conn,
                        story_id,
                        "place",
                        matched["id"],
                        next_pname,
                        f"{next_desc}\n{next_atmo}\n{matched.get('rules_or_notes', '')}",
                    )
                    if should_promote:
                        promoted_names.append(next_pname)
                    if is_active_setting:
                        prio = 2 if role_in_scene == "moved_here" else 1
                        offset = _last_mention_offset(latest_turn_norm, next_pname, merged_aliases)
                        active_setting_candidates.append((prio, offset, matched["id"], next_pname))
                continue

            # Brand new place
            initial_mentions = (
                _count_distinct_message_mentions(slice_messages, pname, aliases)
                if full_scene
                else 1
            )
            initial_tier = "canon" if (is_active_setting or initial_mentions >= 2) else "passing"
            pid = new_id()
            conn.execute(
                """
                INSERT INTO places (
                    id, story_id, name, aliases, description, atmosphere, rules_or_notes,
                    tier, mention_count, last_seen_scene_id, last_seen_turn_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)
                """,
                (
                    pid,
                    story_id,
                    pname,
                    dump_json_list(aliases),
                    description,
                    atmosphere,
                    initial_tier,
                    initial_mentions,
                    scene_id,
                    latest_turn_id,
                    now,
                    now,
                ),
            )
            new_place = _format_place_row(
                conn.execute("SELECT * FROM places WHERE id = ?", (pid,)).fetchone()
            )
            places_in_db.append(new_place)

            if initial_tier == "canon":
                sync_fts_entry(
                    conn,
                    story_id,
                    "place",
                    pid,
                    pname,
                    f"{description}\n{atmosphere}",
                )
                created_canon_names.append(pname)
                if is_active_setting:
                    prio = 2 if role_in_scene == "moved_here" else 1
                    offset = _last_mention_offset(latest_turn_norm, pname, aliases)
                    active_setting_candidates.append((prio, offset, pid, pname))
            else:
                passing_added_count += 1

        # Pick winning active setting: moved_here beats current_setting; ties break by rightmost mention in latest turn
        if active_setting_candidates:
            active_setting_candidates.sort(key=lambda t: (t[0], t[1]))
            best_prio, best_offset, best_pid, best_pname = active_setting_candidates[-1]
            if not current_place_id:
                current_place_id = best_pid
                scene_changed = True
            elif best_pid != current_place_id:
                old_place = next((p for p in places_in_db if p["id"] == current_place_id), None)
                old_offset = (
                    _last_mention_offset(latest_turn_norm, old_place["name"], old_place["aliases"])
                    if old_place
                    else -1
                )
                if best_prio == 2 or best_offset > old_offset:
                    current_place_id = best_pid
                    moved_to_place = best_pname
                    scene_changed = True

        # 4. Fill scene time_atmosphere if blank
        proposed_atmo = str(parsed.get("time_atmosphere") or "").strip()[:120]
        if proposed_atmo and not current_time_atmo:
            current_time_atmo = proposed_atmo
            scene_changed = True

        if scene_changed:
            conn.execute(
                """
                UPDATE scenes
                SET place_id = ?, present_character_ids = ?, time_atmosphere = ?, updated_at = ?
                WHERE id = ?
                """,
                (current_place_id, dump_json_list(present_ids), current_time_atmo, now, scene_id),
            )
            conn.execute("UPDATE stories SET updated_at = ? WHERE id = ?", (now, story_id))

        final_chars, final_places, updated_scene = _load_visible_bundle(conn, story_id, scene_id)

    # Compose a quiet, canon-only toast note
    note_parts: list[str] = []
    if created_canon_names:
        note_parts.append(" · ".join(created_canon_names))
    if renamed_names:
        note_parts.append("Identified: " + ", ".join(renamed_names))
    if merged_names:
        note_parts.append("Merged: " + ", ".join(merged_names))
    if promoted_names:
        note_parts.append("Promoted: " + ", ".join(promoted_names))
    if moved_to_place and moved_to_place not in created_canon_names:
        note_parts.append(f"Moved → {moved_to_place}")
    if departed_names:
        note_parts.append(f"Left scene: {', '.join(departed_names)}")
    summary_note = " — ".join(note_parts)

    return {
        "characters": final_chars,
        "places": final_places,
        "scene": updated_scene,
        "created_canon_names": created_canon_names,
        "promoted_names": promoted_names,
        "renamed_names": renamed_names,
        "merged_names": merged_names,
        "departed_names": departed_names,
        "moved_to_place": moved_to_place,
        "passing_added_count": passing_added_count,
        "summary_note": summary_note,
    }
