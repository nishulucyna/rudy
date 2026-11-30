from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..core.database import (
    db_session,
    delete_fts_entry,
    dump_json_list,
    new_id,
    parse_json_list,
    remove_character_from_scenes,
    sync_fts_entry,
    utc_now,
)
from ..core.entity_extractor import merge_character_profiles
from ..core.schemas import (
    CharacterCreate,
    CharacterMergeRequest,
    CharacterUpdate,
    LoreCreate,
    LoreUpdate,
    PlaceCreate,
    PlaceUpdate,
)

router = APIRouter(prefix="/api", tags=["entities"])


def _format_character(row) -> dict:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    item["always_include"] = bool(item["always_include"])
    item["tier"] = item.get("tier") or "canon"
    item["mention_count"] = int(item.get("mention_count") or 1)
    return item


def _format_place(row) -> dict:
    item = dict(row)
    item["aliases"] = parse_json_list(item["aliases"])
    item["tier"] = item.get("tier") or "canon"
    item["mention_count"] = int(item.get("mention_count") or 1)
    return item


def _format_lore(row) -> dict:
    item = dict(row)
    item["keywords"] = parse_json_list(item["keywords"])
    item["pinned"] = bool(item["pinned"])
    return item


# --- Characters ---

@router.get("/stories/{story_id}/characters")
def list_characters(story_id: str) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT * FROM characters
            WHERE story_id = ? AND tier != 'dismissed'
            ORDER BY CASE WHEN tier = 'canon' THEN 0 ELSE 1 END ASC, always_include DESC, name ASC
            """,
            (story_id,),
        ).fetchall()
        return [_format_character(r) for r in rows]


@router.post("/stories/{story_id}/characters", status_code=201)
def create_character(story_id: str, payload: CharacterCreate) -> dict:
    now = utc_now()
    char_id = new_id()
    with db_session() as conn:
        if not conn.execute("SELECT 1 FROM stories WHERE id = ?", (story_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Story not found")
        conn.execute(
            """
            INSERT INTO characters (
                id, story_id, name, aliases, role, static_core, dynamic_state,
                relationships, always_include, tier, mention_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'canon', 1, ?, ?)
            """,
            (
                char_id,
                story_id,
                payload.name.strip(),
                dump_json_list(payload.aliases),
                payload.role.strip() or "companion",
                payload.static_core.strip(),
                payload.dynamic_state.strip(),
                payload.relationships.strip(),
                1 if payload.always_include else 0,
                now,
                now,
            ),
        )
        sync_fts_entry(
            conn,
            story_id,
            "character",
            char_id,
            payload.name.strip(),
            f"{payload.static_core}\n{payload.dynamic_state}\n{payload.relationships}",
        )
        row = conn.execute("SELECT * FROM characters WHERE id = ?", (char_id,)).fetchone()
        return _format_character(row)


@router.patch("/characters/{character_id}")
def update_character(character_id: str, payload: CharacterUpdate) -> dict:
    data = payload.model_dump(exclude_none=True)
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM characters WHERE id = ?", (character_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Character not found")
        if "aliases" in data:
            data["aliases"] = dump_json_list(data["aliases"])
        if "always_include" in data:
            data["always_include"] = 1 if data["always_include"] else 0
        # Editing a passing sighting promotes it into canon automatically
        if existing["tier"] != "canon":
            data["tier"] = "canon"
        if data:
            data["updated_at"] = utc_now()
            cols = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(f"UPDATE characters SET {cols} WHERE id = ?", (*data.values(), character_id))
        row = conn.execute("SELECT * FROM characters WHERE id = ?", (character_id,)).fetchone()
        if row["tier"] == "canon":
            sync_fts_entry(
                conn,
                row["story_id"],
                "character",
                character_id,
                row["name"],
                f"{row['static_core']}\n{row['dynamic_state']}\n{row['relationships']}",
            )
        return _format_character(row)


@router.post("/characters/{character_id}/promote")
def promote_character(character_id: str) -> dict:
    now = utc_now()
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM characters WHERE id = ?", (character_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Character not found")
        conn.execute(
            "UPDATE characters SET tier = 'canon', updated_at = ? WHERE id = ?",
            (now, character_id),
        )
        row = conn.execute("SELECT * FROM characters WHERE id = ?", (character_id,)).fetchone()
        sync_fts_entry(
            conn,
            row["story_id"],
            "character",
            character_id,
            row["name"],
            f"{row['static_core']}\n{row['dynamic_state']}\n{row['relationships']}",
        )
        return _format_character(row)


@router.post("/characters/{character_id}/dismiss")
def dismiss_character(character_id: str) -> dict:
    now = utc_now()
    with db_session() as conn:
        existing = conn.execute("SELECT id, story_id FROM characters WHERE id = ?", (character_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Character not found")
        remove_character_from_scenes(conn, existing["story_id"], character_id)
        delete_fts_entry(conn, "character", character_id)
        conn.execute(
            "UPDATE characters SET tier = 'dismissed', always_include = 0, updated_at = ? WHERE id = ?",
            (now, character_id),
        )
        return {"dismissed": True, "id": character_id}


@router.post("/characters/{character_id}/merge")
def merge_character(character_id: str, payload: CharacterMergeRequest) -> dict:
    """Merge a duplicate character profile into `character_id`, combining notes, aliases,
    relationships, and scene presence, then deleting the duplicate row cleanly."""
    with db_session() as conn:
        try:
            merged = merge_character_profiles(conn, keep_id=character_id, drop_id=payload.duplicate_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return merged


@router.delete("/characters/{character_id}")
def delete_character(character_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id, story_id FROM characters WHERE id = ?", (character_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Character not found")
        remove_character_from_scenes(conn, existing["story_id"], character_id)
        delete_fts_entry(conn, "character", character_id)
        conn.execute("DELETE FROM characters WHERE id = ?", (character_id,))
        return {"deleted": True, "id": character_id}


# --- Places ---

@router.get("/stories/{story_id}/places")
def list_places(story_id: str) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT * FROM places
            WHERE story_id = ? AND tier != 'dismissed'
            ORDER BY CASE WHEN tier = 'canon' THEN 0 ELSE 1 END ASC, name ASC
            """,
            (story_id,),
        ).fetchall()
        return [_format_place(r) for r in rows]


@router.post("/stories/{story_id}/places", status_code=201)
def create_place(story_id: str, payload: PlaceCreate) -> dict:
    now = utc_now()
    place_id = new_id()
    with db_session() as conn:
        if not conn.execute("SELECT 1 FROM stories WHERE id = ?", (story_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Story not found")
        conn.execute(
            """
            INSERT INTO places (
                id, story_id, name, aliases, description, atmosphere, rules_or_notes,
                tier, mention_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'canon', 1, ?, ?)
            """,
            (
                place_id,
                story_id,
                payload.name.strip(),
                dump_json_list(payload.aliases),
                payload.description.strip(),
                payload.atmosphere.strip(),
                payload.rules_or_notes.strip(),
                now,
                now,
            ),
        )
        sync_fts_entry(
            conn,
            story_id,
            "place",
            place_id,
            payload.name.strip(),
            f"{payload.description}\n{payload.atmosphere}\n{payload.rules_or_notes}",
        )
        row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        return _format_place(row)


@router.patch("/places/{place_id}")
def update_place(place_id: str, payload: PlaceUpdate) -> dict:
    data = payload.model_dump(exclude_none=True)
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Place not found")
        if "aliases" in data:
            data["aliases"] = dump_json_list(data["aliases"])
        if existing["tier"] != "canon":
            data["tier"] = "canon"
        if data:
            data["updated_at"] = utc_now()
            cols = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(f"UPDATE places SET {cols} WHERE id = ?", (*data.values(), place_id))
        row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        if row["tier"] == "canon":
            sync_fts_entry(
                conn,
                row["story_id"],
                "place",
                place_id,
                row["name"],
                f"{row['description']}\n{row['atmosphere']}\n{row['rules_or_notes']}",
            )
        return _format_place(row)


@router.post("/places/{place_id}/promote")
def promote_place(place_id: str) -> dict:
    now = utc_now()
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Place not found")
        conn.execute(
            "UPDATE places SET tier = 'canon', updated_at = ? WHERE id = ?",
            (now, place_id),
        )
        row = conn.execute("SELECT * FROM places WHERE id = ?", (place_id,)).fetchone()
        sync_fts_entry(
            conn,
            row["story_id"],
            "place",
            place_id,
            row["name"],
            f"{row['description']}\n{row['atmosphere']}\n{row['rules_or_notes']}",
        )
        return _format_place(row)


@router.post("/places/{place_id}/dismiss")
def dismiss_place(place_id: str) -> dict:
    now = utc_now()
    with db_session() as conn:
        existing = conn.execute("SELECT id, story_id FROM places WHERE id = ?", (place_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Place not found")
        conn.execute(
            "UPDATE scenes SET place_id = NULL, updated_at = ? WHERE story_id = ? AND place_id = ?",
            (now, existing["story_id"], place_id),
        )
        delete_fts_entry(conn, "place", place_id)
        conn.execute(
            "UPDATE places SET tier = 'dismissed', updated_at = ? WHERE id = ?",
            (now, place_id),
        )
        return {"dismissed": True, "id": place_id}


@router.delete("/places/{place_id}")
def delete_place(place_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM places WHERE id = ?", (place_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Place not found")
        delete_fts_entry(conn, "place", place_id)
        conn.execute("DELETE FROM places WHERE id = ?", (place_id,))
        return {"deleted": True, "id": place_id}


# --- Lorebook ---

@router.get("/stories/{story_id}/lore")
def list_lore(story_id: str) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM lore_entries WHERE story_id = ? ORDER BY pinned DESC, updated_at DESC",
            (story_id,),
        ).fetchall()
        return [_format_lore(r) for r in rows]


@router.post("/stories/{story_id}/lore", status_code=201)
def create_lore(story_id: str, payload: LoreCreate) -> dict:
    now = utc_now()
    lore_id = new_id()
    with db_session() as conn:
        if not conn.execute("SELECT 1 FROM stories WHERE id = ?", (story_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Story not found")
        conn.execute(
            """
            INSERT INTO lore_entries (
                id, story_id, title, category, keywords, content, status, pinned,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                lore_id,
                story_id,
                payload.title.strip(),
                payload.category.strip() or "lore",
                dump_json_list(payload.keywords),
                payload.content.strip(),
                payload.status,
                1 if payload.pinned else 0,
                now,
                now,
            ),
        )
        sync_fts_entry(conn, story_id, "lore", lore_id, payload.title.strip(), payload.content.strip())
        row = conn.execute("SELECT * FROM lore_entries WHERE id = ?", (lore_id,)).fetchone()
        return _format_lore(row)


@router.patch("/lore/{lore_id}")
def update_lore(lore_id: str, payload: LoreUpdate) -> dict:
    data = payload.model_dump(exclude_none=True)
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM lore_entries WHERE id = ?", (lore_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Lore entry not found")
        if "keywords" in data:
            data["keywords"] = dump_json_list(data["keywords"])
        if "pinned" in data:
            data["pinned"] = 1 if data["pinned"] else 0
        if data:
            data["updated_at"] = utc_now()
            cols = ", ".join(f"{k} = ?" for k in data.keys())
            conn.execute(f"UPDATE lore_entries SET {cols} WHERE id = ?", (*data.values(), lore_id))
        row = conn.execute("SELECT * FROM lore_entries WHERE id = ?", (lore_id,)).fetchone()
        sync_fts_entry(conn, row["story_id"], "lore", lore_id, row["title"], row["content"])
        return _format_lore(row)


@router.delete("/lore/{lore_id}")
def delete_lore(lore_id: str) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM lore_entries WHERE id = ?", (lore_id,)).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Lore entry not found")
        delete_fts_entry(conn, "lore", lore_id)
        conn.execute("DELETE FROM lore_entries WHERE id = ?", (lore_id,))
        return {"deleted": True, "id": lore_id}
