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
    # Reject purely descriptive generic phrases like "old man", "young woman", "tall stranger"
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
    if len(words) <= 2 and words[-1] in {"room", "street", "road", "car", "alley", "hallway", "corner", "table", "window", "door"} and words[0] in {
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


def _match_entity(
    candidate_name: str,
    candidate_aliases: list[str],
    existing_rows: list[dict[str, Any]],
) -> dict[str, Any] | None:
    cand_norms = {_norm(candidate_name)} | {_norm(a) for a in candidate_aliases if a}
    cand_norms.discard("")
    if not cand_norms:
        return None

    for row in existing_rows:
        row_norms = {_norm(row["name"])} | {_norm(a) for a in row["aliases"]}
        row_norms.discard("")
        if cand_norms & row_norms:
            return row
        # First-name / full-name overlap (e.g. "Maya" <-> "Maya Lin")
        for cn in cand_norms:
            cn_tokens = cn.split()
            for rn in row_norms:
                rn_tokens = rn.split()
                if len(cn_tokens) == 1 and len(rn_tokens) >= 2 and cn_tokens[0] == rn_tokens[0] and len(cn_tokens[0]) >= 3:
                    return row
                if len(rn_tokens) == 1 and len(cn_tokens) >= 2 and rn_tokens[0] == cn_tokens[0] and len(rn_tokens[0]) >= 3:
                    return row
    return None


def _format_character_row(row) -> dict[str, Any]:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    item["always_include"] = bool(item["always_include"])
    return item


def _format_place_row(row) -> dict[str, Any]:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    return item


def _format_scene_row(row) -> dict[str, Any]:
    item = dict(row)
    item["present_character_ids"] = parse_json_list(item["present_character_ids"])
    return item


async def extract_scene_entities(
    scene_id: str,
    requested_provider: str | None = None,
    requested_model: str | None = None,
    full_scene: bool = False,
) -> dict[str, Any]:
    """Inspect recent scene prose and auto-catalog newly introduced named Cast & Places."""
    with db_session() as conn:
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene is None:
            raise ValueError("Scene not found")
        story_id = scene["story_id"]
        story = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        messages = get_active_branch_messages(conn, scene_id)
        if not messages:
            return {
                "created_characters": [],
                "created_places": [],
                "added_to_scene_character_ids": [],
                "scene": _format_scene_row(scene),
                "summary_note": "",
            }

        existing_chars = [
            _format_character_row(r)
            for r in conn.execute("SELECT * FROM characters WHERE story_id = ?", (story_id,)).fetchall()
        ]
        existing_places = [
            _format_place_row(r)
            for r in conn.execute("SELECT * FROM places WHERE story_id = ?", (story_id,)).fetchall()
        ]
        settings = get_all_settings(conn)

    slice_messages = messages[-20:] if full_scene else messages[-4:]
    transcript = "\n\n".join(
        f"{'PROTAGONIST' if m['role'] == 'user' else 'NARRATION'}: {m['content']}"
        for m in slice_messages
    )

    known_chars_text = ", ".join(
        f"{c['name']}" + (f" (aka {', '.join(c['aliases'])})" if c["aliases"] else "")
        for c in existing_chars
    ) or "None yet"
    known_places_text = ", ".join(
        f"{p['name']}" + (f" (aka {', '.join(p['aliases'])})" if p["aliases"] else "")
        for p in existing_places
    ) or "None yet"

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
            return {
                "created_characters": [],
                "created_places": [],
                "added_to_scene_character_ids": [],
                "scene": _format_scene_row(scene),
                "summary_note": "",
            }

    sys_prompt = (
        "You are a precise story-bible archivist. Extract ONLY concrete, named characters and concrete, named or clearly distinctive story locations that appear in the passage.\n"
        "Return ONLY valid JSON with these exact keys:\n"
        "{\n"
        '  "new_characters": [\n'
        '    {"name": "Full or primary name", "aliases": ["nickname"], "role": "protagonist|companion|npc|antagonist", "static_core": "1-2 concise factual sentences observed (appearance, voice, role)", "dynamic_state": "Current mood/activity in this scene", "relationships": "Observed tie to others if any", "present_now": true}\n'
        "  ],\n"
        '  "present_existing_characters": ["Exact name of already-known character currently in the scene"],\n'
        '  "new_places": [\n'
        '    {"name": "Proper or distinctive place name", "aliases": [], "description": "1-2 concise physical details from the text", "atmosphere": "3-6 word mood/light/sound note", "is_current_scene_place": true}\n'
        "  ],\n"
        '  "current_existing_place": "Exact name of already-known place if the scene is set there, else null",\n'
        '  "time_atmosphere": "Short time/weather/mood line ONLY if clearly stated in text (e.g. \'2:14 AM · Rain on glass\'), else empty string"\n'
        "}\n\n"
        "STRICT RULES:\n"
        "- NEVER duplicate any already-known character or place (even by first name, nickname, or without 'The').\n"
        "- NEVER create cards for unnamed generic people ('man', 'woman', 'bartender', 'stranger', 'narrator', 'protagonist', 'you', 'I') or generic unnamed spaces ('room', 'street', 'hallway', 'car', 'outside', 'the building').\n"
        "- DO include specific named places (e.g. 'The Red Lantern Diner', 'Platform Four', 'St. Jude Hospital', 'Maya\\'s Loft', 'Silverlake Motel').\n"
        "- If nothing new was introduced, return empty arrays []. Pure JSON only, no commentary."
    )

    user_prompt = (
        f"Story Title: {story['title'] if story else ''}\n"
        f"Protagonist Name: {protagonist_hint or '(unnamed)'}\n"
        f"Already Known Characters: {known_chars_text}\n"
        f"Already Known Places: {known_places_text}\n\n"
        f"Scene Excerpt:\n{transcript}"
    )

    try:
        raw_output = await provider.complete_text(
            system_prompt=sys_prompt,
            user_prompt=user_prompt,
            params=GenerationParams(
                model=model_name,
                context_tokens=ctx_tokens,
                temperature=0.15,
                top_p=0.85,
                repeat_penalty=1.05,
                max_output_tokens=750,
            ),
        )
        parsed = _extract_json_block(raw_output)
    except Exception:
        return {
            "created_characters": [],
            "created_places": [],
            "added_to_scene_character_ids": [],
            "scene": _format_scene_row(scene),
            "summary_note": "",
        }

    created_characters: list[dict[str, Any]] = []
    created_places: list[dict[str, Any]] = []
    added_to_scene_ids: list[str] = []
    now = utc_now()

    with db_session() as conn:
        # Re-read fresh state inside transaction to prevent duplicates on rapid turns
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
        current_place_id = scene_row["place_id"]
        current_time_atmo = scene_row["time_atmosphere"] or ""
        scene_changed = False

        # 1. Process new characters
        for item in parsed.get("new_characters") or []:
            if not isinstance(item, dict):
                continue
            cname = str(item.get("name") or "").strip()
            if _is_generic_character(cname):
                continue
            aliases_raw = item.get("aliases") or []
            aliases = [
                str(a).strip()
                for a in aliases_raw
                if isinstance(a, str) and str(a).strip() and _norm(str(a)) != _norm(cname) and not _is_generic_character(str(a))
            ]
            matched = _match_entity(cname, aliases, chars_in_db)
            present_now = bool(item.get("present_now", True))

            if matched:
                if present_now and matched["id"] not in present_set:
                    present_ids.append(matched["id"])
                    present_set.add(matched["id"])
                    added_to_scene_ids.append(matched["id"])
                    scene_changed = True
                continue

            role = str(item.get("role") or "companion").strip().lower()
            if role not in VALID_ROLES:
                role = "companion"
            if protagonist_hint and _norm(cname) == _norm(protagonist_hint):
                role = "protagonist"

            static_core = str(item.get("static_core") or "").strip()[:500]
            dynamic_state = str(item.get("dynamic_state") or "").strip()[:300]
            relationships = str(item.get("relationships") or "").strip()[:300]

            cid = new_id()
            conn.execute(
                """
                INSERT INTO characters (
                    id, story_id, name, aliases, role, static_core, dynamic_state,
                    relationships, always_include, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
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
                    now,
                    now,
                ),
            )
            sync_fts_entry(
                conn,
                story_id,
                "character",
                cid,
                cname,
                f"{static_core}\n{dynamic_state}\n{relationships}",
            )
            new_char = _format_character_row(
                conn.execute("SELECT * FROM characters WHERE id = ?", (cid,)).fetchone()
            )
            chars_in_db.append(new_char)
            created_characters.append(new_char)

            if present_now and cid not in present_set:
                present_ids.append(cid)
                present_set.add(cid)
                added_to_scene_ids.append(cid)
                scene_changed = True

        # 2. Stage already-known characters who appeared in the passage
        for existing_name in parsed.get("present_existing_characters") or []:
            if not isinstance(existing_name, str) or not existing_name.strip():
                continue
            matched = _match_entity(existing_name.strip(), [], chars_in_db)
            if matched and matched["id"] not in present_set:
                present_ids.append(matched["id"])
                present_set.add(matched["id"])
                added_to_scene_ids.append(matched["id"])
                scene_changed = True

        # 3. Process new places
        for item in parsed.get("new_places") or []:
            if not isinstance(item, dict):
                continue
            pname = str(item.get("name") or "").strip()
            if _is_generic_place(pname):
                continue
            aliases_raw = item.get("aliases") or []
            aliases = [
                str(a).strip()
                for a in aliases_raw
                if isinstance(a, str) and str(a).strip() and _norm(str(a)) != _norm(pname) and not _is_generic_place(str(a))
            ]
            matched = _match_entity(pname, aliases, places_in_db)
            is_current = bool(item.get("is_current_scene_place", False))

            if matched:
                if is_current and not current_place_id:
                    current_place_id = matched["id"]
                    scene_changed = True
                continue

            description = str(item.get("description") or "").strip()[:500]
            atmosphere = str(item.get("atmosphere") or "").strip()[:160]

            pid = new_id()
            conn.execute(
                """
                INSERT INTO places (
                    id, story_id, name, aliases, description, atmosphere, rules_or_notes,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)
                """,
                (
                    pid,
                    story_id,
                    pname,
                    dump_json_list(aliases),
                    description,
                    atmosphere,
                    now,
                    now,
                ),
            )
            sync_fts_entry(
                conn,
                story_id,
                "place",
                pid,
                pname,
                f"{description}\n{atmosphere}",
            )
            new_place = _format_place_row(
                conn.execute("SELECT * FROM places WHERE id = ?", (pid,)).fetchone()
            )
            places_in_db.append(new_place)
            created_places.append(new_place)

            if is_current and not current_place_id:
                current_place_id = pid
                scene_changed = True

        # 4. Link existing place if scene doesn't have one yet
        cur_existing_place = parsed.get("current_existing_place")
        if isinstance(cur_existing_place, str) and cur_existing_place.strip() and not current_place_id:
            matched_pl = _match_entity(cur_existing_place.strip(), [], places_in_db)
            if matched_pl:
                current_place_id = matched_pl["id"]
                scene_changed = True

        # 5. Fill scene time_atmosphere if blank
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

        updated_scene = _format_scene_row(
            conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        )

    noted_names = [c["name"] for c in created_characters] + [p["name"] for p in created_places]
    summary_note = " · ".join(noted_names)

    return {
        "created_characters": created_characters,
        "created_places": created_places,
        "added_to_scene_character_ids": added_to_scene_ids,
        "scene": updated_scene,
        "summary_note": summary_note,
    }
