from __future__ import annotations

import json
import re
from typing import Any

from ..providers import GeminiProvider, GenerationParams, OllamaProvider
from .context_compiler import get_active_branch_messages
from .database import (
    db_session,
    dump_json_list,
    get_all_settings,
    new_id,
    parse_json_list,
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

VALID_ROLES = {"protagonist", "companion", "npc", "antagonist"}


def _norm(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (value or "").lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    for article in ("the ", "a ", "an "):
        if cleaned.startswith(article) and len(cleaned) > len(article) + 2:
            cleaned = cleaned[len(article):]
            break
    return cleaned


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


def _match_entity(
    candidate_name: str,
    candidate_aliases: list[str],
    existing_rows: list[dict[str, Any]],
) -> dict[str, Any] | None:
    cand_norms = _name_tokens_for_match(candidate_name, candidate_aliases)
    if not cand_norms:
        return None

    for row in existing_rows:
        row_norms = _name_tokens_for_match(row["name"], row["aliases"])
        if cand_norms & row_norms:
            return row
        # First-name or last-name single-token overlap (e.g. "Maya" <-> "Maya Lin", "Jerry" <-> "Old Jerry")
        for cn in cand_norms:
            cn_tokens = cn.split()
            for rn in row_norms:
                rn_tokens = rn.split()
                if len(cn_tokens) == 1 and len(rn_tokens) >= 2 and len(cn_tokens[0]) >= 3:
                    if cn_tokens[0] in (rn_tokens[0], rn_tokens[-1]):
                        return row
                if len(rn_tokens) == 1 and len(cn_tokens) >= 2 and len(rn_tokens[0]) >= 3:
                    if rn_tokens[0] in (cn_tokens[0], cn_tokens[-1]):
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


def _merge_aliases(existing_aliases: list[str], new_aliases: list[str], primary_name: str, is_place: bool) -> list[str]:
    primary_norm = _norm(primary_name)
    seen = {primary_norm}
    merged: list[str] = []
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
    return merged[:8]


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
    - 1-line background extras (named shopkeepers, waiters, etc.) & places merely
      mentioned in conversation go quietly into 'passing' (0 prompt tokens, not in FTS5).
    - Recurring 'passing' entities auto-promote to 'canon' once seen across >= 2
      distinct turns/scenes, or once they take an active role / become the setting.
    - Dismissed entities are permanently ignored.
    - Existing canon characters get live dynamic_state enrichment and automatic
      departure unstaging when they explicitly leave the scene.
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

    def _fmt_known(items: list[dict[str, Any]]) -> str:
        if not items:
            return "None"
        return ", ".join(
            f"{it['name']}" + (f" (aka {', '.join(it['aliases'])})" if it["aliases"] else "")
            for it in items
        )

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
        '    {\n'
        '      "name": "Primary or full name (reuse exact known name if already listed)",\n'
        '      "aliases": ["nickname if any"],\n'
        '      "role": "protagonist|companion|npc|antagonist",\n'
        '      "significance": "major|passing",\n'
        '      "static_core": "1-2 concise factual observations (appearance, voice, role)",\n'
        '      "dynamic_state": "Current mood, goal, or concrete state in this moment",\n'
        '      "relationships": "Observed tie to others if any",\n'
        '      "present_now": true\n'
        "    }\n"
        "  ],\n"
        '  "departed_characters": ["Exact name of a character who explicitly exited or left the scene/room in this excerpt"],\n'
        '  "places": [\n'
        '    {\n'
        '      "name": "Proper or distinctive place name (reuse exact known name if already listed)",\n'
        '      "aliases": [],\n'
        '      "description": "1-2 concise physical details from the text",\n'
        '      "atmosphere": "3-6 word mood/light/sound note",\n'
        '      "role_in_scene": "current_setting|moved_here|mentioned_only"\n'
        "    }\n"
        "  ],\n"
        '  "time_atmosphere": "Short time/weather line ONLY if clearly stated (e.g. \'2:14 AM · Rain on glass\'), else empty string"\n'
        "}\n\n"
        "CRITICAL CLASSIFICATION RULES:\n"
        "1. significance = \"major\" ONLY for characters with real story weight: the protagonist, someone having a meaningful conversation/confrontation/bond, or someone driving the plot.\n"
        "2. significance = \"passing\" for brief background or transactional extras (e.g. a named shopkeeper/clerk/bartender/waiter/driver handing over an item, or someone only briefly named in passing).\n"
        "3. role_in_scene:\n"
        "   - \"current_setting\": the action is taking place here right now.\n"
        "   - \"moved_here\": the characters physically traveled/walked into this place during this excerpt.\n"
        "   - \"mentioned_only\": only talked about, remembered, or named as a future destination (NOT where the scene currently happens).\n"
        "4. departed_characters: ONLY include someone who explicitly walked out, drove away, or left the scene in this excerpt (and set their present_now to false if also listed).\n"
        "5. NEVER include unnamed generic people ('man', 'woman', 'bartender', 'shopkeeper', 'stranger', 'narrator', 'protagonist', 'you', 'I') or generic spaces ('room', 'street', 'hallway', 'car', 'counter', 'outside').\n"
        "6. Pure JSON only. No markdown commentary."
    )

    user_prompt = (
        f"Story Title: {story['title'] if story else ''}\n"
        f"Protagonist Name: {protagonist_hint or '(unnamed)'}\n"
        f"Current Scene Location: {current_place_obj['name'] if current_place_obj else '(unset)'}\n"
        f"Currently Present in Room: {', '.join(currently_present_names) or 'None'}\n"
        f"Known Canon Characters: {_fmt_known(canon_chars)}\n"
        f"Previously Seen In Passing (Characters): {_fmt_known(passing_chars)}\n"
        f"Known Canon Places: {_fmt_known(canon_places)}\n"
        f"Previously Seen In Passing (Places): {_fmt_known(passing_places)}\n\n"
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
                max_output_tokens=900,
            ),
        )
        parsed = _extract_json_block(raw_output)
    except Exception:
        return _empty_result(visible_chars, visible_places, formatted_scene)

    created_canon_names: list[str] = []
    promoted_names: list[str] = []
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

            aliases_raw = item.get("aliases") or []
            aliases = [
                str(a).strip()
                for a in aliases_raw
                if isinstance(a, str)
                and str(a).strip()
                and _norm(str(a)) != _norm(cname)
                and not _is_generic_character(str(a))
            ]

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
            relationships = str(item.get("relationships") or "").strip()[:300]
            present_now = bool(item.get("present_now", True))
            if _norm(cname) in departed_norms:
                present_now = False

            matched = _match_entity(cname, aliases, chars_in_db)

            if matched:
                # Permanently respect user dismissals
                if matched["tier"] == "dismissed":
                    continue

                is_new_turn_or_scene = (
                    matched.get("last_seen_turn_id") != latest_turn_id
                    or matched.get("last_seen_scene_id") != scene_id
                )
                next_mentions = matched["mention_count"] + (1 if is_new_turn_or_scene else 0)
                if full_scene:
                    msg_hits = _count_distinct_message_mentions(slice_messages, matched["name"], [*matched["aliases"], *aliases])
                    next_mentions = max(next_mentions, msg_hits)

                merged_aliases = _merge_aliases(matched["aliases"], aliases, matched["name"], is_place=False)
                # Preserve existing static_core if already populated; quietly enrich dynamic_state
                next_static = matched["static_core"] or static_core
                next_dynamic = dynamic_state if (dynamic_state and dynamic_state != matched["dynamic_state"]) else matched["dynamic_state"]
                next_rel = matched["relationships"] or relationships

                was_passing = matched["tier"] == "passing"
                should_promote = was_passing and (is_major or next_mentions >= 2)
                next_tier = "canon" if (matched["tier"] == "canon" or should_promote) else "passing"

                conn.execute(
                    """
                    UPDATE characters
                    SET aliases = ?, static_core = ?, dynamic_state = ?, relationships = ?,
                        tier = ?, mention_count = ?, last_seen_scene_id = ?, last_seen_turn_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        dump_json_list(merged_aliases),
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
                matched["aliases"] = merged_aliases
                matched["static_core"] = next_static
                matched["dynamic_state"] = next_dynamic
                matched["relationships"] = next_rel
                matched["tier"] = next_tier
                matched["mention_count"] = next_mentions
                matched["last_seen_scene_id"] = scene_id
                matched["last_seen_turn_id"] = latest_turn_id

                if next_tier == "canon":
                    sync_fts_entry(
                        conn,
                        story_id,
                        "character",
                        matched["id"],
                        matched["name"],
                        f"{next_static}\n{next_dynamic}\n{next_rel}",
                    )
                    if should_promote:
                        promoted_names.append(matched["name"])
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
                    relationships,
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
                    f"{static_core}\n{dynamic_state}\n{relationships}",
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
        active_setting_candidates: list[tuple[int, int, str, str]] = []  # (priority, last_offset, place_id, place_name)

        for item in parsed.get("places") or []:
            if not isinstance(item, dict):
                continue
            pname = str(item.get("name") or "").strip()
            if _is_generic_place(pname):
                continue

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

            matched = _match_entity(pname, aliases, places_in_db)

            if matched:
                if matched["tier"] == "dismissed":
                    continue

                is_new_turn_or_scene = (
                    matched.get("last_seen_turn_id") != latest_turn_id
                    or matched.get("last_seen_scene_id") != scene_id
                )
                next_mentions = matched["mention_count"] + (1 if is_new_turn_or_scene else 0)
                if full_scene:
                    msg_hits = _count_distinct_message_mentions(slice_messages, matched["name"], [*matched["aliases"], *aliases])
                    next_mentions = max(next_mentions, msg_hits)

                merged_aliases = _merge_aliases(matched["aliases"], aliases, matched["name"], is_place=True)
                next_desc = matched["description"] or description
                next_atmo = matched["atmosphere"] or atmosphere

                was_passing = matched["tier"] == "passing"
                should_promote = was_passing and (is_active_setting or next_mentions >= 2)
                next_tier = "canon" if (matched["tier"] == "canon" or should_promote) else "passing"

                conn.execute(
                    """
                    UPDATE places
                    SET aliases = ?, description = ?, atmosphere = ?,
                        tier = ?, mention_count = ?, last_seen_scene_id = ?, last_seen_turn_id = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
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

                matched["aliases"] = merged_aliases
                matched["description"] = next_desc
                matched["atmosphere"] = next_atmo
                matched["tier"] = next_tier
                matched["mention_count"] = next_mentions
                matched["last_seen_scene_id"] = scene_id
                matched["last_seen_turn_id"] = latest_turn_id

                if next_tier == "canon":
                    sync_fts_entry(
                        conn,
                        story_id,
                        "place",
                        matched["id"],
                        matched["name"],
                        f"{next_desc}\n{next_atmo}\n{matched.get('rules_or_notes', '')}",
                    )
                    if should_promote:
                        promoted_names.append(matched["name"])
                    if is_active_setting:
                        prio = 2 if role_in_scene == "moved_here" else 1
                        offset = _last_mention_offset(latest_turn_norm, matched["name"], merged_aliases)
                        active_setting_candidates.append((prio, offset, matched["id"], matched["name"]))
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
                # Relocate if explicitly moved_here OR if the new place appears later in the latest turn than the old place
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

    # Compose a quiet, canon-only toast note (never spam about passing extras)
    note_parts: list[str] = []
    if created_canon_names:
        note_parts.append(" · ".join(created_canon_names))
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
        "departed_names": departed_names,
        "moved_to_place": moved_to_place,
        "passing_added_count": passing_added_count,
        "summary_note": summary_note,
    }
