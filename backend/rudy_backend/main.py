from __future__ import annotations

import os
import sys
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .core.config import BACKEND_HOST, BACKEND_PORT
from .core.database import db_session, get_all_settings, init_db
from .providers.ollama import unload_all_ollama_models_sync
from .routes import chat, entities, scenes, settings, stories


def _start_parent_watchdog() -> None:
    """Watch the piped stdin from Tauri; if rudy.exe exits or is force-killed, unload VRAM & exit."""
    if os.environ.get("RUDY_PARENT_WATCHDOG") != "1":
        return

    def _watch() -> None:
        try:
            while sys.stdin.buffer.read(1):
                pass
        except Exception:
            pass
        try:
            with db_session() as conn:
                cfg = get_all_settings(conn)
            ollama_url = cfg.get("ollama_url", "http://127.0.0.1:11434")
        except Exception:
            ollama_url = "http://127.0.0.1:11434"
        unload_all_ollama_models_sync(ollama_url)
        os._exit(0)

    threading.Thread(target=_watch, name="rudy-parent-watchdog", daemon=True).start()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    _start_parent_watchdog()
    yield


app = FastAPI(title="Rudy Storytelling Engine", version="0.2.2", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:8742",
        "http://localhost:8742",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "tauri://localhost",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "app": "rudy", "version": "0.2.2"}


app.include_router(stories.router)
app.include_router(entities.router)
app.include_router(scenes.router)
app.include_router(chat.router)
app.include_router(settings.router)

# Serve built frontend bundle when running standalone without Vite dev server
_FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(_FRONTEND_DIST), html=True), name="frontend")


def run() -> None:
    uvicorn.run(
        "rudy_backend.main:app",
        host=BACKEND_HOST,
        port=BACKEND_PORT,
        reload=False,
        log_level="info",
    )


if __name__ == "__main__":
    run()
