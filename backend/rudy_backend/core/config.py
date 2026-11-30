from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "Rudy"
BACKEND_HOST = os.environ.get("RUDY_HOST", "127.0.0.1")
BACKEND_PORT = int(os.environ.get("RUDY_PORT", "8742"))


def get_data_dir() -> Path:
    """Resolve persistent local data directory for Rudy's SQLite database."""
    override = os.environ.get("RUDY_DATA_DIR")
    if override:
        path = Path(override).expanduser().resolve()
    else:
        appdata = os.environ.get("APPDATA")
        if appdata:
            path = Path(appdata) / "Rudy"
        else:
            path = Path.home() / ".rudy"
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_db_path() -> Path:
    return get_data_dir() / "rudy.db"


DEFAULT_SETTINGS: dict[str, str] = {
    "ollama_url": "http://127.0.0.1:11434",
    "ollama_model": "",
    "ollama_context_tokens": "6500",
    "gemini_api_key": "",
    "gemini_model": "gemini-4-hydrogen",
    "gemini_context_tokens": "24000",
    "default_provider": "ollama",
    "auto_extract_entities": "true",
    "temperature": "0.82",
    "top_p": "0.92",
    "repeat_penalty": "1.12",
    "max_output_tokens": "700",
}
