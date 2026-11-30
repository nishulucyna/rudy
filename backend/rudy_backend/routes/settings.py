from __future__ import annotations

from fastapi import APIRouter

from ..core.config import get_db_path
from ..core.database import db_session, get_all_settings, parse_json_list, set_setting
from ..core.schemas import SettingsUpdate
from ..providers import GeminiProvider, OllamaProvider
from ..core.telemetry import get_system_telemetry

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
async def get_settings() -> dict:
    with db_session() as conn:
        settings = get_all_settings(conn)

    ollama = OllamaProvider(settings.get("ollama_url", "http://127.0.0.1:11434"))
    ollama_reachable = await ollama.is_reachable()
    ollama_models = await ollama.list_models() if ollama_reachable else []
    gemini = GeminiProvider(settings.get("gemini_api_key", ""))
    gemini_models = await gemini.list_models()

    # Mask the API key when returning to UI while keeping a boolean flag
    has_gemini_key = bool((settings.get("gemini_api_key") or "").strip())
    safe_settings = dict(settings)
    if has_gemini_key:
        raw_key = settings["gemini_api_key"].strip()
        safe_settings["gemini_api_key_masked"] = (
            f"{raw_key[:4]}…{raw_key[-4:]}" if len(raw_key) > 10 else "••••••••"
        )
    else:
        safe_settings["gemini_api_key_masked"] = ""
    safe_settings["gemini_api_key"] = ""
    safe_settings["has_gemini_key"] = has_gemini_key

    return {
        "settings": safe_settings,
        "ollama": {
            "reachable": ollama_reachable,
            "models": ollama_models,
        },
        "gemini": {
            "configured": has_gemini_key,
            "models": gemini_models,
        },
        "db_path": str(get_db_path()),
    }


@router.patch("")
async def update_settings(payload: SettingsUpdate) -> dict:
    with db_session() as conn:
        for key, value in payload.values.items():
            # Preserve existing key if UI sends empty string unless explicitly cleared via clear_gemini_key
            if key == "gemini_api_key" and value == "":
                continue
            if key == "clear_gemini_key" and value:
                set_setting(conn, "gemini_api_key", "")
                continue
            set_setting(conn, key, str(value))
    return await get_settings()


@router.get("/telemetry")
def telemetry() -> dict:
    return get_system_telemetry()


@router.get("/export/{story_id}")
def export_story_bundle(story_id: str) -> dict:
    with db_session() as conn:
        story = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        if not story:
            return {"error": "Story not found"}
        characters = [
            {**dict(r), "aliases": parse_json_list(r["aliases"]), "always_include": bool(r["always_include"])}
            for r in conn.execute("SELECT * FROM characters WHERE story_id = ?", (story_id,)).fetchall()
        ]
        places = [
            {**dict(r), "aliases": parse_json_list(r["aliases"])}
            for r in conn.execute("SELECT * FROM places WHERE story_id = ?", (story_id,)).fetchall()
        ]
        lore = [
            {**dict(r), "keywords": parse_json_list(r["keywords"]), "pinned": bool(r["pinned"])}
            for r in conn.execute("SELECT * FROM lore_entries WHERE story_id = ?", (story_id,)).fetchall()
        ]
        scenes = []
        for s in conn.execute(
            "SELECT * FROM scenes WHERE story_id = ? ORDER BY scene_number ASC", (story_id,)
        ).fetchall():
            sd = dict(s)
            sd["present_character_ids"] = parse_json_list(sd["present_character_ids"])
            sd["messages"] = [
                dict(m)
                for m in conn.execute(
                    "SELECT * FROM messages WHERE scene_id = ? ORDER BY created_at ASC",
                    (s["id"],),
                ).fetchall()
            ]
            scenes.append(sd)

        return {
            "version": "rudy-v1",
            "story": dict(story),
            "characters": characters,
            "places": places,
            "lore": lore,
            "scenes": scenes,
        }
