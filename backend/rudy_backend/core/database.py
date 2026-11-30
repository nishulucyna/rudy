from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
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
    target_type TEXT NOT NULL CHECK(target_type IN ('scene_summary', 'character_state', 'lore')),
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
