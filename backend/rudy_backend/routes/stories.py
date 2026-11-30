from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..core.database import db_session, new_id, parse_json_list, utc_now, vacuum_database
from ..core.schemas import StoryCreate, StoryUpdate

router = APIRouter(prefix="/api/stories", tags=["stories"])


def _hydrate_story(conn, row) -> dict:
    story = dict(row)
    story["character_count"] = conn.execute(
        "SELECT COUNT(*) FROM characters WHERE story_id = ? AND tier = 'canon'", (story["id"],)
    ).fetchone()[0]
    story["place_count"] = conn.execute(
        "SELECT COUNT(*) FROM places WHERE story_id = ? AND tier = 'canon'", (story["id"],)
    ).fetchone()[0]
    story["scene_count"] = conn.execute(
        "SELECT COUNT(*) FROM scenes WHERE story_id = ?", (story["id"],)
    ).fetchone()[0]
    return story


@router.get("")
def list_stories() -> list[dict]:
    with db_session() as conn:
        rows = conn.execute("SELECT * FROM stories ORDER BY updated_at DESC").fetchall()
        return [_hydrate_story(conn, r) for r in rows]


@router.post("", status_code=201)
def create_story(payload: StoryCreate) -> dict:
    now = utc_now()
    story_id = new_id()
    scene_id = new_id()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO stories (
                id, title, subtitle, premise, protagonist_name,
                pov, tense, prose_length, dialogue_density, description_density,
                pacing, tone, continuity_mode, character_autonomy, custom_instructions,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                story_id,
                payload.title.strip(),
                payload.subtitle.strip(),
                payload.premise.strip(),
                payload.protagonist_name.strip(),
                payload.pov,
                payload.tense,
                payload.prose_length,
                payload.dialogue_density,
                payload.description_density,
                payload.pacing,
                payload.tone,
                payload.continuity_mode,
                payload.character_autonomy,
                payload.custom_instructions.strip(),
                now,
                now,
            ),
        )
        # Every new story opens cleanly with Scene 01 ready to write
        conn.execute(
            """
            INSERT INTO scenes (
                id, story_id, scene_number, title, place_id,
                present_character_ids, time_atmosphere, tension_note, summary, status,
                created_at, updated_at
            ) VALUES (?, ?, 1, 'Opening Scene', NULL, '[]', '', '', '', 'active', ?, ?)
            """,
            (scene_id, story_id, now, now),
        )
        row = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        return _hydrate_story(conn, row)


@router.get("/{story_id}")
def get_story(story_id: str) -> dict:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Story not found")
        story = _hydrate_story(conn, row)
        scenes = [
            {
                **dict(s),
                "present_character_ids": parse_json_list(s["present_character_ids"]),
            }
            for s in conn.execute(
                "SELECT * FROM scenes WHERE story_id = ? ORDER BY scene_number ASC",
                (story_id,),
            ).fetchall()
        ]
        story["scenes"] = scenes
        return story


@router.patch("/{story_id}")
def update_story(story_id: str, payload: StoryUpdate) -> dict:
    data = payload.model_dump(exclude_none=True)
    if not data:
        return get_story(story_id)
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM stories WHERE id = ?", (story_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Story not found")
        data["updated_at"] = utc_now()
        cols = ", ".join(f"{k} = ?" for k in data.keys())
        conn.execute(f"UPDATE stories SET {cols} WHERE id = ?", (*data.values(), story_id))
        row = conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone()
        return _hydrate_story(conn, row)


@router.delete("/{story_id}")
def delete_story(story_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM stories WHERE id = ?", (story_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Story not found")
        conn.execute("DELETE FROM archive_fts WHERE story_id = ?", (story_id,))
        conn.execute("DELETE FROM stories WHERE id = ?", (story_id,))
    compacted = vacuum_database()
    return {"deleted": True, "id": story_id, "reclaimed_bytes": compacted["reclaimed_bytes"]}
