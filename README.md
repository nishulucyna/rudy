<p align="center">
  <img src="frontend/public/rudy-logo.png" alt="Rudy" width="160" />
</p>

<h1 align="center">rudy</h1>

<p align="center">
  <em>A quiet, local-first storytelling engine built for long-form continuity.</em>
</p>

---

## Overview

**Rudy** is a native Windows desktop storytelling & interactive roleplay workspace designed to keep characters, places, world notes, and timelines cleanly outside a model's raw chat history—eliminating forced thread resets and context drift.

- **Monochrome Polaroid Editorial UI:** Silver-gelatin Darkroom (Dark) and Matte Paper (Light) modes, subtle 35mm film grain, continuous manuscript prose without chat bubbles, and distraction-free Focus Mode.
- **Three-Tier Living Continuity (`Canon` / `In Passing` / `Dismissed`):** Automatically catalogs recurring characters and active scene locations as they emerge in prose while tucking 1-line extras (e.g. a random shopkeeper) and passing mentions into a zero-token **In Passing** tray that auto-promotes if they return. Tracks live state shifts, scene relocations, and departures automatically.
- **6-Bucket Context Compiler:** Dynamically assembles `Voice & Rules`, `Active Scene`, `Active Cast`, `Triggered World Notes & FTS5 Archive Recall`, `Prior Scene Summaries`, and `Recent Verbatim Turns` within strict token budgets.
- **Human-Approved Memory & True Cleanup:** Separates immutable character `Core` from evolving `Current State`. Archiving a scene drafts summaries and memory updates for your approval; deleting stories, scenes, cards, or pruning alternate takes cascades cleanly through SQLite + FTS5 and reclaims disk space via `VACUUM`.
- **Hybrid Local / API Inference:** Write offline with local **Ollama** models (e.g. `gemma4:e4b` on 8 GB VRAM laptops) or switch per-turn to **API** mode (Gemini 4 Hydrogen, Argon, Neon, Carbon) whenever a scene calls for extra depth.

## Project Structure

```text
rudy/
├── backend/
│   ├── pyproject.toml
│   └── rudy_backend/
│       ├── main.py                  # FastAPI bootstrap & static bundle mount
│       ├── core/
│       │   ├── config.py            # Local data paths & defaults (%APPDATA%/Rudy)
│       │   ├── database.py          # SQLite + FTS5 schema, cascades & VACUUM
│       │   ├── context_compiler.py  # 6-bucket deterministic prompt assembler
│       │   ├── entity_extractor.py  # Three-tier living Cast & Places extractor
│       │   ├── schemas.py           # Pydantic API contracts
│       │   └── telemetry.py         # GPU VRAM & system RAM inspection
│       ├── providers/
│       │   ├── base.py              # Swappable LLMProvider interface
│       │   ├── ollama.py            # Local Ollama SSE streaming adapter
│       │   └── gemini.py            # Google GenAI SDK streaming adapter
│       └── routes/
│           ├── stories.py
│           ├── entities.py          # Characters, Places, World Notes & promote/dismiss
│           ├── scenes.py            # Scenes, entity scan & canon approval workflow
│           ├── chat.py              # Streaming continuations & branching
│           └── settings.py          # Settings, telemetry, storage cleanup & export
└── frontend/
    ├── public/rudy-logo.png         # Monochrome Polaroid emblem
    ├── src/
    │   ├── App.tsx
    │   ├── index.css                # Monochrome Darkroom & Matte Paper themes
    │   ├── api/client.ts            # Typed REST & SSE streaming client
    │   ├── types/index.ts
    │   └── components/
    │       ├── common/              # RudyMark
    │       ├── layout/              # TitleBar, LeftRail, RightDrawer
    │       ├── manuscript/          # ManuscriptView, Composer
    │       └── modals/              # EntityModals, CommitSceneModal, SettingsModal
    └── src-tauri/                   # Native Tauri 2 desktop wrapper & sidecar lifecycle
```

## Privacy & Local Data

All stories, scenes, characters, and API keys are stored strictly locally in `%APPDATA%\Rudy\rudy.db`—never inside the repository.

## Development

### Backend Setup
```powershell
cd backend
uv sync
```

### Run Desktop App in Dev Mode
```powershell
cd frontend
npm.cmd install
npm.cmd run tauri dev
```

### Build Native Windows Executable
```powershell
cd frontend
npm.cmd run tauri build -- --no-bundle
```
