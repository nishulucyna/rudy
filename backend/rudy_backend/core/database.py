from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .config import DEFAULT_SETTINGS, get_db_path


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def estimate_tokens(text: str | None) -> int:
    """Fast deterministic token estimator (~4 chars per token for English prose)."""
    if not text:
        return 0
    return max(1, (len(text) + 3) // 4)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    premise TEXT NOT NULL DEFAULT '',
    pov TEXT NOT NULL DEFAULT 'third_limited',
    tense TEXT NOT NULL DEFAULT 'past',
    prose_length TEXT NOT NULL DEFAULT 'medium',
    dialogue_density TEXT NOT NULL DEFAULT 'balanced',
    description_density TEXT NOT NULL DEFAULT 'atmospheric',
    pacing TEXT NOT NULL DEFAULT 'measured',
    tone TEXT NOT NULL DEFAULT 'intimate_cinematic',
    continuity_mode TEXT NOT NULL DEFAULT 'strict',
    character_autonomy TEXT NOT NULL DEFAULT 'high',
    custom_instructions TEXT NOT NULL DEFAULT '',
    protagonist_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    aliases TEXT NOT NULL DEFAULT '[]',
    role TEXT NOT NULL DEFAULT 'companion',
    static_core TEXT NOT NULL DEFAULT '',
    dynamic_state TEXT NOT NULL DEFAULT '',
    relationships TEXT NOT NULL DEFAULT '',
    always_include INTEGER NOT NULL DEFAULT 0,
    tier TEXT NOT NULL DEFAULT 'canon',
    mention_count INTEGER NOT NULL DEFAULT 1,
    last_seen_scene_id TEXT,
    last_seen_turn_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    aliases TEXT NOT NULL DEFAULT '[]',
    description TEXT NOT NULL DEFAULT '',
    atmosphere TEXT NOT NULL DEFAULT '',
    rules_or_notes TEXT NOT NULL DEFAULT '',
    tier TEXT NOT NULL DEFAULT 'canon',
    mention_count INTEGER NOT NULL DEFAULT 1,
    last_seen_scene_id TEXT,
    last_seen_turn_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lore_entries (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'lore',
    keywords TEXT NOT NULL DEFAULT '[]',
    content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'canonical',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scenes (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
    scene_number INTEGER NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    place_id TEXT REFERENCES places(id) ON DELETE SET NULL,
    present_character_ids TEXT NOT NULL DEFAULT '[]',
    time_atmosphere TEXT NOT NULL DEFAULT '',
    tension_note TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system_note')),
    content TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    token_estimate INTEGER NOT NULL DEFAULT 0,
    is_active_branch INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_characters_story ON characters(story_id);
CREATE INDEX IF NOT EXISTS idx_places_story ON places(story_id);
CREATE INDEX IF NOT EXISTS idx_lore_story ON lore_entries(story_id);
CREATE INDEX IF NOT EXISTS idx_scenes_story ON scenes(story_id, scene_number);
CREATE INDEX IF NOT EXISTS idx_messages_scene ON messages(scene_id, parent_id, created_at);

CREATE TABLE IF NOT EXISTS canon_proposals (
    id TEXT PRIMARY KEY,
    scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK(target_type IN ('scene_summary', 'character_state', 'character_relationships', 'lore')),
    target_id TEXT,
    title TEXT NOT NULL,
    proposed_content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    created_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS archive_fts USING fts5(
    story_id UNINDEXED,
    source_type UNINDEXED,
    source_id UNINDEXED,
    title,
    body,
    tokenize='porter unicode61'
);
"""


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)
        now = utc_now()
        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)",
                (key, value, now),
            )
        conn.execute(
            "UPDATE app_settings SET value = 'gemini-4-hydrogen', updated_at = ? WHERE key = 'gemini_model' AND value IN ('gemini-2.5-flash', 'gemini-2.5-pro')",
            (now,),
        )
        # Idempotent migrations for entity lifecycle columns on existing databases
        for table in ("characters", "places"):
            existing_cols = {
                row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
            }
            if "tier" not in existing_cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN tier TEXT NOT NULL DEFAULT 'canon'")
            if "mention_count" not in existing_cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN mention_count INTEGER NOT NULL DEFAULT 1")
            if "last_seen_scene_id" not in existing_cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN last_seen_scene_id TEXT")
            if "last_seen_turn_id" not in existing_cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN last_seen_turn_id TEXT")

        # Idempotent migration to allow 'character_relationships' in canon_proposals CHECK constraint
        prop_sql_row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'canon_proposals'"
        ).fetchone()
        if prop_sql_row and "character_relationships" not in (prop_sql_row["sql"] or ""):
            conn.executescript(
                """
                ALTER TABLE canon_proposals RENAME TO canon_proposals_old;
                CREATE TABLE canon_proposals (
                    id TEXT PRIMARY KEY,
                    scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
                    target_type TEXT NOT NULL CHECK(target_type IN ('scene_summary', 'character_state', 'character_relationships', 'lore')),
                    target_id TEXT,
                    title TEXT NOT NULL,
                    proposed_content TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
                    created_at TEXT NOT NULL
                );
                INSERT INTO canon_proposals (id, scene_id, target_type, target_id, title, proposed_content, status, created_at)
                SELECT id, scene_id, target_type, target_id, title, proposed_content, status, created_at
                FROM canon_proposals_old;
                DROP TABLE canon_proposals_old;
                """
            )


def get_all_settings(conn: sqlite3.Connection) -> dict[str, str]:
    rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
    result = dict(DEFAULT_SETTINGS)
    for row in rows:
        result[row["key"]] = row["value"]
    return result


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        """
        INSERT INTO app_settings (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        """,
        (key, value, utc_now()),
    )


def sync_fts_entry(
    conn: sqlite3.Connection,
    story_id: str,
    source_type: str,
    source_id: str,
    title: str,
    body: str,
) -> None:
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = ? AND source_id = ?",
        (source_type, source_id),
    )
    if (title or "").strip() or (body or "").strip():
        conn.execute(
            "INSERT INTO archive_fts (story_id, source_type, source_id, title, body) VALUES (?, ?, ?, ?, ?)",
            (story_id, source_type, source_id, title or "", body or ""),
        )


def delete_fts_entry(conn: sqlite3.Connection, source_type: str, source_id: str) -> None:
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = ? AND source_id = ?",
        (source_type, source_id),
    )


def delete_message_subtree(conn: sqlite3.Connection, message_id: str) -> int:
    """Delete a message, all cascaded descendants, and every matching FTS5 row."""
    rows = conn.execute(
        """
        WITH RECURSIVE subtree(id) AS (
            SELECT id FROM messages WHERE id = ?
            UNION ALL
            SELECT m.id FROM messages m JOIN subtree s ON m.parent_id = s.id
        )
        SELECT id FROM subtree
        """,
        (message_id,),
    ).fetchall()
    ids = [r["id"] for r in rows]
    for mid in ids:
        delete_fts_entry(conn, "message", mid)
    conn.execute("DELETE FROM messages WHERE id = ?", (message_id,))
    return len(ids)


def delete_scene_cascade(conn: sqlite3.Connection, scene_id: str) -> int:
    """Delete a scene, all its messages & proposals, and every matching FTS5 row."""
    msg_rows = conn.execute(
        "SELECT id FROM messages WHERE scene_id = ?", (scene_id,)
    ).fetchall()
    for r in msg_rows:
        delete_fts_entry(conn, "message", r["id"])
    delete_fts_entry(conn, "scene_summary", scene_id)
    conn.execute("DELETE FROM scenes WHERE id = ?", (scene_id,))
    return len(msg_rows)


def clear_scene_messages(conn: sqlite3.Connection, scene_id: str) -> int:
    """Delete all messages, alternate takes, and pending proposals in a scene (including FTS5)."""
    msg_rows = conn.execute(
        "SELECT id FROM messages WHERE scene_id = ?", (scene_id,)
    ).fetchall()
    for r in msg_rows:
        delete_fts_entry(conn, "message", r["id"])
    conn.execute("DELETE FROM messages WHERE scene_id = ?", (scene_id,))
    conn.execute("DELETE FROM canon_proposals WHERE scene_id = ?", (scene_id,))
    conn.execute("UPDATE scenes SET updated_at = ? WHERE id = ?", (utc_now(), scene_id))
    return len(msg_rows)


def remove_character_from_scenes(conn: sqlite3.Connection, story_id: str, character_id: str) -> None:
    """Strip a deleted character ID out of any scene's present_character_ids JSON list."""
    rows = conn.execute(
        "SELECT id, present_character_ids FROM scenes WHERE story_id = ?", (story_id,)
    ).fetchall()
    for row in rows:
        ids = parse_json_list(row["present_character_ids"])
        if character_id in ids:
            cleaned = [cid for cid in ids if cid != character_id]
            conn.execute(
                "UPDATE scenes SET present_character_ids = ? WHERE id = ?",
                (dump_json_list(cleaned), row["id"]),
            )


def replace_character_in_scenes(
    conn: sqlite3.Connection,
    story_id: str,
    old_character_id: str,
    new_character_id: str,
) -> None:
    """Replace one character ID with another across all scenes (deduplicated)."""
    rows = conn.execute(
        "SELECT id, present_character_ids FROM scenes WHERE story_id = ?", (story_id,)
    ).fetchall()
    for row in rows:
        ids = parse_json_list(row["present_character_ids"])
        if old_character_id in ids:
            deduped: list[str] = []
            for cid in ids:
                target = new_character_id if cid == old_character_id else cid
                if target not in deduped:
                    deduped.append(target)
            conn.execute(
                "UPDATE scenes SET present_character_ids = ? WHERE id = ?",
                (dump_json_list(deduped), row["id"]),
            )


def purge_orphaned_fts(conn: sqlite3.Connection) -> int:
    """Remove any dead FTS5 rows whose source entity or story no longer exists."""
    before = conn.execute("SELECT COUNT(*) FROM archive_fts").fetchone()[0]
    conn.execute(
        "DELETE FROM archive_fts WHERE story_id NOT IN (SELECT id FROM stories)"
    )
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = 'message' AND source_id NOT IN (SELECT id FROM messages)"
    )
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = 'scene_summary' AND source_id NOT IN (SELECT id FROM scenes)"
    )
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = 'character' AND source_id NOT IN (SELECT id FROM characters WHERE tier = 'canon')"
    )
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = 'place' AND source_id NOT IN (SELECT id FROM places WHERE tier = 'canon')"
    )
    conn.execute(
        "DELETE FROM archive_fts WHERE source_type = 'lore' AND source_id NOT IN (SELECT id FROM lore_entries)"
    )
    after = conn.execute("SELECT COUNT(*) FROM archive_fts").fetchone()[0]
    return max(0, before - after)


def _db_disk_bytes() -> tuple[int, int]:
    db_path = get_db_path()
    wal_path = Path(f"{db_path}-wal")
    shm_path = Path(f"{db_path}-shm")
    db_bytes = db_path.stat().st_size if db_path.exists() else 0
    wal_bytes = (wal_path.stat().st_size if wal_path.exists() else 0) + (
        shm_path.stat().st_size if shm_path.exists() else 0
    )
    return db_bytes, wal_bytes


def get_storage_stats() -> dict[str, Any]:
    db_bytes, wal_bytes = _db_disk_bytes()
    with db_session() as conn:
        stories = conn.execute("SELECT COUNT(*) FROM stories").fetchone()[0]
        scenes = conn.execute("SELECT COUNT(*) FROM scenes").fetchone()[0]
        messages = conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
        inactive_messages = conn.execute(
            "SELECT COUNT(*) FROM messages WHERE is_active_branch = 0"
        ).fetchone()[0]
        characters = conn.execute("SELECT COUNT(*) FROM characters WHERE tier = 'canon'").fetchone()[0]
        places = conn.execute("SELECT COUNT(*) FROM places WHERE tier = 'canon'").fetchone()[0]
        lore_entries = conn.execute("SELECT COUNT(*) FROM lore_entries").fetchone()[0]
        canon_proposals = conn.execute("SELECT COUNT(*) FROM canon_proposals").fetchone()[0]
        fts_entries = conn.execute("SELECT COUNT(*) FROM archive_fts").fetchone()[0]
    return {
        "db_path": str(get_db_path()),
        "db_bytes": db_bytes,
        "wal_bytes": wal_bytes,
        "total_bytes": db_bytes + wal_bytes,
        "stories": stories,
        "scenes": scenes,
        "messages": messages,
        "inactive_messages": inactive_messages,
        "characters": characters,
        "places": places,
        "lore_entries": lore_entries,
        "canon_proposals": canon_proposals,
        "fts_entries": fts_entries,
    }


def vacuum_database() -> dict[str, Any]:
    """Clean dead FTS5 rows, optimize FTS5, VACUUM free pages, and truncate WAL to reclaim disk space."""
    before_db, before_wal = _db_disk_bytes()
    before_total = before_db + before_wal
    orphans_removed = 0

    with db_session() as conn:
        orphans_removed = purge_orphaned_fts(conn)
        try:
            conn.execute("INSERT INTO archive_fts(archive_fts) VALUES('optimize')")
        except sqlite3.OperationalError:
            pass

    # VACUUM must run outside an active transaction (isolation_level=None)
    raw = sqlite3.connect(get_db_path(), isolation_level=None, check_same_thread=False)
    try:
        raw.execute("PRAGMA wal_checkpoint(TRUNCATE);")
        raw.execute("VACUUM;")
        raw.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    finally:
        raw.close()

    after_stats = get_storage_stats()
    after_total = after_stats["total_bytes"]
    return {
        "before_bytes": before_total,
        "after_bytes": after_total,
        "reclaimed_bytes": max(0, before_total - after_total),
        "orphans_removed": orphans_removed,
        "storage": after_stats,
    }


def parse_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(item) for item in parsed if str(item).strip()]
    except json.JSONDecodeError:
        pass
    return []


def dump_json_list(items: list[str] | None) -> str:
    cleaned = [item.strip() for item in (items or []) if item and item.strip()]
    return json.dumps(cleaned)


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return dict(row)
