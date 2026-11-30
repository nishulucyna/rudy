# Rudy

A local-first, aesthetic storytelling & roleplay engine designed for long-form literary continuity on an 8 GB VRAM laptop—with an optional per-turn Gemini API boost.

## Features

- **"About You" Editorial Interface:** Silver-Halide & Warm Tungsten Dark Mode + Lyric Sheet Bone-Paper Light Mode toggle, subtle 35mm film grain, continuous literary manuscript (no chat bubbles), and distraction-free Focus Mode.
- **6-Bucket Deterministic Context Compiler:** Budget-aware prompt assembly (`Voice & Rules`, `Active Scene`, `Active Cast`, `Triggered Lore & FTS5 Archive Recall`, `Chronological Scene Summaries`, `Recent Verbatim Turns`) with a live **Prompt & Token Inspector**.
- **Human-Approved Canonical Memory:** Characters separate immutable `Static Core` from evolving `Dynamic State`. Click **Commit Scene** to draft a summary & canon updates (via Local or Gemini) and approve, edit, or dismiss each item before it touches SQLite.
- **Branching & Inline Editing:** Edit any passage in place, regenerate alternate takes as sibling branches (`‹ 1/2 ›`), and never lose a timeline.
- **Hybrid Inference:** Switch instantly per turn between **Local (Ollama)** and **Cloud (Gemini API)** without losing characters, places, or memory.
- **Live Hardware Telemetry:** Monitors RTX 4070 VRAM and system RAM in the Context Studio footer.

## Architecture

- **Desktop App:** Tauri 2 (`frontend/src-tauri`) — native Windows window that launches and cleans up the local Python engine automatically.
- **UI:** React 19 + TypeScript + Tailwind CSS v4 (`frontend/`)
- **Backend & Memory:** Python 3.12 (`uv`) + FastAPI + SQLite/FTS5 (`backend/`)

## Development

### Run Native Desktop App (Tauri 2)
```powershell
cd frontend
npm.cmd run tauri dev
```

### Build Native Windows Installer / `.exe`
```powershell
cd frontend
npm.cmd run tauri build
```

### Run Backend Only (serves built UI at `http://127.0.0.1:8742`)
```powershell
cd backend
uv run python -m rudy_backend.main
```
