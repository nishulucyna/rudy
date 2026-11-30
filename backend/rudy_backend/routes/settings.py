from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from ..core.config import DEFAULT_SETTINGS, get_db_path
from ..core.database import (
    db_session,
    delete_message_subtree,
    get_all_settings,
    get_storage_stats,
    parse_json_list,
    set_setting,
    utc_now,
    vacuum_database,
)
from ..core.schemas import SettingsUpdate
from ..core.telemetry import get_system_telemetry
from ..providers import GeminiProvider, OllamaProvider

router = APIRouter(prefix="/api/settings", tags=["settings"])


class WipeArchiveRequest(BaseModel):
    reset_settings: bool = False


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


@router.post("/unload-local")
async def unload_local_models() -> dict:
    """Immediately release all loaded local Ollama models from GPU VRAM and RAM."""
    with db_session() as conn:
        settings = get_all_settings(conn)
    ollama = OllamaProvider(settings.get("ollama_url", "http://127.0.0.1:11434"))
    unloaded = await ollama.unload_all_models()
    return {"unloaded": unloaded}


@router.get("/storage")
def storage_stats() -> dict:
    return get_storage_stats()


@router.post("/storage/compact")
def compact_storage() -> dict:
    return vacuum_database()


@router.post("/storage/prune-branches")
def prune_inactive_branches() -> dict:
    """Permanently remove all inactive/discarded alternate takes and reclaim disk space."""
    pruned_messages = 0
    with db_session() as conn:
        # Delete top-level inactive roots (cascade removes any descendants under them)
        inactive_roots = conn.execute(
            """
            SELECT id FROM messages
            WHERE is_active_branch = 0
              AND (parent_id IS NULL OR parent_id IN (SELECT id FROM messages WHERE is_active_branch = 1))
            """
        ).fetchall()
        for row in inactive_roots:
            pruned_messages += delete_message_subtree(conn, row["id"])
        # Catch any remaining unreachable inactive rows
        leftovers = conn.execute("SELECT id FROM messages WHERE is_active_branch = 0").fetchall()
        for row in leftovers:
            pruned_messages += delete_message_subtree(conn, row["id"])

    compacted = vacuum_database()
    return {
        "pruned_messages": pruned_messages,
        **compacted,
    }


@router.post("/storage/wipe-all")
def wipe_entire_archive(payload: WipeArchiveRequest) -> dict:
    """Permanently delete all stories, scenes, passages, characters, places, world notes, and FTS5 index, then VACUUM."""
    with db_session() as conn:
        conn.execute("DELETE FROM archive_fts")
        conn.execute("DELETE FROM canon_proposals")
        conn.execute("DELETE FROM messages")
        conn.execute("DELETE FROM scenes")
        conn.execute("DELETE FROM characters")
        conn.execute("DELETE FROM places")
        conn.execute("DELETE FROM lore_entries")
        conn.execute("DELETE FROM stories")
        if payload.reset_settings:
            conn.execute("DELETE FROM app_settings")
            now = utc_now()
            for key, value in DEFAULT_SETTINGS.items():
                conn.execute(
                    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)",
                    (key, value, now),
                )
    compacted = vacuum_database()
    return {
        "wiped": True,
        "reset_settings": payload.reset_settings,
        **compacted,
    }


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
