from __future__ import annotations

import json
import re

from fastapi import APIRouter, HTTPException

from ..core.context_compiler import get_active_branch_messages
from ..core.entity_extractor import extract_scene_entities
from ..core.database import (
    clear_scene_messages,
    db_session,
    delete_scene_cascade,
    dump_json_list,
    get_all_settings,
    new_id,
    parse_json_list,
    sync_fts_entry,
    utc_now,
    vacuum_database,
)
from ..core.schemas import (
    CommitSceneGenerateRequest,
    ExtractEntitiesRequest,
    ProposalDecisionRequest,
    SceneCreate,
    SceneUpdate,
)
from ..providers import GeminiProvider, GenerationParams, OllamaProvider

router = APIRouter(prefix="/api", tags=["scenes"])


def _format_scene(row) -> dict:
    item = dict(row)
    item["present_character_ids"] = parse_json_list(item["present_character_ids"])
    return item


@router.get("/stories/{story_id}/scenes")
def list_scenes(story_id: str) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM scenes WHERE story_id = ? ORDER BY scene_number ASC",
            (story_id,),
        ).fetchall()
        return [_format_scene(r) for r in rows]


@router.post("/stories/{story_id}/scenes", status_code=201)
def create_scene(story_id: str, payload: SceneCreate) -> dict:
    now = utc_now()
    scene_id = new_id()
    with db_session() as conn:
        if not conn.execute("SELECT 1 FROM stories WHERE id = ?", (story_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Story not found")
        max_num = conn.execute(
            "SELECT COALESCE(MAX(scene_number), 0) FROM scenes WHERE story_id = ?",
            (story_id,),
        ).fetchone()[0]
        conn.execute(
            """
            INSERT INTO scenes (
                id, story_id, scene_number, title, place_id, present_character_ids,
                time_atmosphere, tension_note, summary, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'active', ?, ?)
            """,
            (
                scene_id,
                story_id,
                int(max_num) + 1,
                payload.title.strip(),
                payload.place_id,
                dump_json_list(payload.present_character_ids),
                payload.time_atmosphere.strip(),
                payload.tension_note.strip(),
                now,
                now,
            ),
        )
        conn.execute("UPDATE stories SET updated_at = ? WHERE id = ?", (now, story_id))
        row = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        return _format_scene(row)


@router.patch("/scenes/{scene_id}")
def update_scene(scene_id: str, payload: SceneUpdate) -> dict:
    data = payload.model_dump(exclude_none=True)
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        if "present_character_ids" in data:
            data["present_character_ids"] = dump_json_list(data["present_character_ids"])
        if data:
            now = utc_now()
            data["updated_at"] = now
            cols = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(f"UPDATE scenes SET {cols} WHERE id = ?", (*data.values(), scene_id))
            conn.execute("UPDATE stories SET updated_at = ? WHERE id = ?", (now, existing["story_id"]))
        row = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        sync_fts_entry(
            conn,
            row["story_id"],
            "scene_summary",
            scene_id,
            f"Scene {row['scene_number']:02d}: {row['title']}",
            row["summary"],
        )
        return _format_scene(row)


@router.delete("/scenes/{scene_id}")
def delete_scene(scene_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        deleted_messages = delete_scene_cascade(conn, scene_id)
    compacted = vacuum_database()
    return {
        "deleted": True,
        "id": scene_id,
        "deleted_messages": deleted_messages,
        "reclaimed_bytes": compacted["reclaimed_bytes"],
    }


@router.delete("/scenes/{scene_id}/messages")
def clear_messages_in_scene(scene_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        deleted_messages = clear_scene_messages(conn, scene_id)
    compacted = vacuum_database()
    return {
        "cleared": True,
        "scene_id": scene_id,
        "deleted_messages": deleted_messages,
        "reclaimed_bytes": compacted["reclaimed_bytes"],
    }


@router.post("/scenes/{scene_id}/extract-entities")
async def extract_entities_from_scene(scene_id: str, payload: ExtractEntitiesRequest) -> dict:
    try:
        return await extract_scene_entities(
            scene_id=scene_id,
            requested_provider=payload.provider,
            requested_model=payload.model,
            full_scene=payload.full_scene,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _extract_json_block(raw: str) -> dict:
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_match = re.search(r"(\{.*\})", cleaned, re.DOTALL)
        if brace_match:
            cleaned = brace_match.group(1)
    return json.loads(cleaned)


@router.get("/scenes/{scene_id}/proposals")
def list_proposals(scene_id: str) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM canon_proposals WHERE scene_id = ? ORDER BY created_at DESC",
            (scene_id,),
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/scenes/{scene_id}/commit-propose")
async def propose_scene_commit(scene_id: str, payload: CommitSceneGenerateRequest) -> list[dict]:
    with db_session() as conn:
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        story_id = scene["story_id"]
        messages = get_active_branch_messages(conn, scene_id)
        if not messages:
            raise HTTPException(status_code=400, detail="Scene has no messages to summarize yet.")
        chars = [
            dict(r)
            for r in conn.execute(
                "SELECT id, name, aliases, dynamic_state, relationships FROM characters WHERE story_id = ? AND tier = 'canon'",
                (story_id,),
            ).fetchall()
        ]
        settings = get_all_settings(conn)

    provider_name = payload.provider or settings.get("default_provider") or "ollama"
    if provider_name == "gemini":
        provider = GeminiProvider(settings.get("gemini_api_key", ""))
        model_name = payload.model or settings.get("gemini_model") or "gemini-4-hydrogen"
        ctx_tokens = int(settings.get("gemini_context_tokens", "24000"))
    else:
        provider = OllamaProvider(settings.get("ollama_url", "http://127.0.0.1:11434"))
        model_name = payload.model or settings.get("ollama_model") or ""
        ctx_tokens = int(settings.get("ollama_context_tokens", "6500"))

    transcript = "\n\n".join(
        f"{'PROTAGONIST' if m['role'] == 'user' else 'NARRATION'}: {m['content']}"
        for m in messages[-30:]
    )
    char_list_text = "\n".join(
        f"- {c['name']} | State: {c['dynamic_state'] or 'none'} | Relationships: {c['relationships'] or 'none'}"
        for c in chars
    ) or "- (no character sheets yet)"

    sys_prompt = (
        "You are a meticulous literary continuity archivist. "
        "Given a roleplay scene transcript, return ONLY valid JSON with three keys:\n"
        '1. "scene_summary": a concise 3-5 sentence chronological summary capturing concrete events, emotional shifts, and unresolved threads.\n'
        '2. "character_updates": an array of objects {"character_name": string, "updated_dynamic_state": string, "updated_relationships": string} ONLY for characters whose mood, injuries, goals, or relationships changed (carry forward existing relationships and add/revise what shifted; leave either field empty if unchanged).\n'
        '3. "new_lore": an array of objects {"title": string, "content": string} ONLY for genuinely new canonical facts, promises, secrets, or world rules established in this scene.\n'
        "Do not invent facts not present in the transcript. Return pure JSON only."
    )
    user_prompt = (
        f"Scene {scene['scene_number']:02d}: {scene['title']}\n\n"
        f"Known Characters:\n{char_list_text}\n\n"
        f"Scene Transcript:\n{transcript}"
    )

    raw_output = await provider.complete_text(
        system_prompt=sys_prompt,
        user_prompt=user_prompt,
        params=GenerationParams(
            model=model_name,
            context_tokens=ctx_tokens,
            temperature=0.25,
            max_output_tokens=1200,
        ),
    )

    try:
        parsed = _extract_json_block(raw_output)
    except Exception:
        parsed = {"scene_summary": raw_output.strip(), "character_updates": [], "new_lore": []}

    char_by_key: dict[str, dict] = {}
    for c in chars:
        char_by_key[c["name"].strip().lower()] = c
        for alias in parse_json_list(c.get("aliases")):
            char_by_key[alias.strip().lower()] = c

    now = utc_now()
    created: list[dict] = []

    with db_session() as conn:
        # Clear older unreviewed pending proposals for this scene so review stays crisp
        conn.execute(
            "DELETE FROM canon_proposals WHERE scene_id = ? AND status = 'pending'",
            (scene_id,),
        )

        summary_text = str(parsed.get("scene_summary", "")).strip()
        if summary_text:
            pid = new_id()
            conn.execute(
                """
                INSERT INTO canon_proposals (id, scene_id, target_type, target_id, title, proposed_content, status, created_at)
                VALUES (?, ?, 'scene_summary', ?, ?, ?, 'pending', ?)
                """,
                (pid, scene_id, scene_id, f"Scene {scene['scene_number']:02d} Summary", summary_text, now),
            )
            created.append(dict(conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (pid,)).fetchone()))

        for upd in parsed.get("character_updates", []) or []:
            if not isinstance(upd, dict):
                continue
            cname = str(upd.get("character_name", "")).strip()
            cstate = str(upd.get("updated_dynamic_state", "")).strip()
            crel = str(upd.get("updated_relationships", "")).strip()
            if not cname:
                continue
            target_char = char_by_key.get(cname.lower())
            if not target_char:
                continue
            target_cid = target_char["id"]
            display_name = target_char["name"]

            if cstate and cstate.lower() != (target_char["dynamic_state"] or "").strip().lower():
                pid = new_id()
                conn.execute(
                    """
                    INSERT INTO canon_proposals (id, scene_id, target_type, target_id, title, proposed_content, status, created_at)
                    VALUES (?, ?, 'character_state', ?, ?, ?, 'pending', ?)
                    """,
                    (pid, scene_id, target_cid, f"State Update · {display_name}", cstate, now),
                )
                created.append(dict(conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (pid,)).fetchone()))

            if crel and crel.lower() != (target_char["relationships"] or "").strip().lower():
                pid = new_id()
                conn.execute(
                    """
                    INSERT INTO canon_proposals (id, scene_id, target_type, target_id, title, proposed_content, status, created_at)
                    VALUES (?, ?, 'character_relationships', ?, ?, ?, 'pending', ?)
                    """,
                    (pid, scene_id, target_cid, f"Relationships · {display_name}", crel, now),
                )
                created.append(dict(conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (pid,)).fetchone()))

        for lore in parsed.get("new_lore", []) or []:
            if not isinstance(lore, dict):
                continue
            ltitle = str(lore.get("title", "")).strip()
            lcontent = str(lore.get("content", "")).strip()
            if not ltitle or not lcontent:
                continue
            pid = new_id()
            conn.execute(
                """
                INSERT INTO canon_proposals (id, scene_id, target_type, target_id, title, proposed_content, status, created_at)
                VALUES (?, ?, 'lore', NULL, ?, ?, 'pending', ?)
                """,
                (pid, scene_id, ltitle, lcontent, now),
            )
            created.append(dict(conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (pid,)).fetchone()))

    return created


@router.post("/proposals/{proposal_id}/decide")
def decide_proposal(proposal_id: str, payload: ProposalDecisionRequest) -> dict:
    with db_session() as conn:
        prop = conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (proposal_id,)).fetchone()
        if prop is None:
            raise HTTPException(status_code=404, detail="Proposal not found")
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (prop["scene_id"],)).fetchone()
        if scene is None:
            raise HTTPException(status_code=404, detail="Scene not found")

        final_content = (
            payload.edited_content.strip()
            if payload.edited_content is not None
            else prop["proposed_content"]
        )
        final_title = (
            payload.edited_title.strip()
            if payload.edited_title is not None
            else prop["title"]
        )
        now = utc_now()

        if payload.status == "approved":
            if prop["target_type"] == "scene_summary":
                conn.execute(
                    "UPDATE scenes SET summary = ?, status = 'committed', updated_at = ? WHERE id = ?",
                    (final_content, now, scene["id"]),
                )
                sync_fts_entry(
                    conn,
                    scene["story_id"],
                    "scene_summary",
                    scene["id"],
                    f"Scene {scene['scene_number']:02d}: {scene['title']}",
                    final_content,
                )
            elif prop["target_type"] == "character_state" and prop["target_id"]:
                conn.execute(
                    "UPDATE characters SET dynamic_state = ?, updated_at = ? WHERE id = ?",
                    (final_content, now, prop["target_id"]),
                )
                crow = conn.execute("SELECT * FROM characters WHERE id = ?", (prop["target_id"],)).fetchone()
                if crow:
                    sync_fts_entry(
                        conn,
                        crow["story_id"],
                        "character",
                        crow["id"],
                        crow["name"],
                        f"{crow['static_core']}\n{crow['dynamic_state']}\n{crow['relationships']}",
                    )
            elif prop["target_type"] == "character_relationships" and prop["target_id"]:
                conn.execute(
                    "UPDATE characters SET relationships = ?, updated_at = ? WHERE id = ?",
                    (final_content, now, prop["target_id"]),
                )
                crow = conn.execute("SELECT * FROM characters WHERE id = ?", (prop["target_id"],)).fetchone()
                if crow:
                    sync_fts_entry(
                        conn,
                        crow["story_id"],
                        "character",
                        crow["id"],
                        crow["name"],
                        f"{crow['static_core']}\n{crow['dynamic_state']}\n{crow['relationships']}",
                    )
            elif prop["target_type"] == "lore":
                lid = new_id()
                conn.execute(
                    """
                    INSERT INTO lore_entries (
                        id, story_id, title, category, keywords, content, status, pinned, created_at, updated_at
                    ) VALUES (?, ?, ?, 'event', ?, ?, 'canonical', 0, ?, ?)
                    """,
                    (
                        lid,
                        scene["story_id"],
                        final_title,
                        dump_json_list([final_title]),
                        final_content,
                        now,
                        now,
                    ),
                )
                sync_fts_entry(conn, scene["story_id"], "lore", lid, final_title, final_content)

        conn.execute(
            "UPDATE canon_proposals SET status = ?, title = ?, proposed_content = ? WHERE id = ?",
            (payload.status, final_title, final_content, proposal_id),
        )
        updated = conn.execute("SELECT * FROM canon_proposals WHERE id = ?", (proposal_id,)).fetchone()
        return dict(updated)
