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
- **6-Bucket Context Compiler:** Dynamically assembles `Voice & Rules`, `Active Scene`, `Active Cast`, `Triggered World Notes & FTS5 Archive Recall`, `Prior Scene Summaries`, and `Recent Verbatim Turns` within strict token budgets.
- **Human-Approved Memory:** Separates immutable character `Core` from evolving `Current State`. Archiving a scene drafts summaries and memory updates for your approval before touching canonical SQLite storage.
- **Branching & Inline Editing:** Edit any passage in place or write alternate takes as switchable sibling branches.
- **Hybrid Local / API Inference:** Write offline with local **Ollama** models (tuned for 8 GB VRAM laptops) or switch per-turn to **API** mode (Gemini 4 Hydrogen, Argon, Neon, Carbon) whenever a scene calls for extra depth.

## Project Structure

```text
rudy/
├── backend/
│   ├── pyproject.toml
│   └── rudy_backend/
│       ├── main.py                  # FastAPI bootstrap & static bundle mount
│       ├── core/
│       │   ├── config.py            # Local data paths & defaults
│       │   ├── database.py          # SQLite + FTS5 schema & helpers
│       │   ├── context_compiler.py  # 6-bucket deterministic prompt assembler
│       │   ├── schemas.py           # Pydantic API contracts
│       │   └── telemetry.py         # GPU VRAM & system RAM inspection
│       ├── providers/
│       │   ├── base.py              # Swappable LLMProvider interface
│       │   ├── ollama.py            # Local Ollama SSE streaming adapter
│       │   └── gemini.py            # Google GenAI SDK streaming adapter
│       └── routes/
│           ├── stories.py
│           ├── entities.py          # Characters, Places, World Notes
│           ├── scenes.py            # Scenes & canon approval workflow
│           ├── chat.py              # Streaming continuations & branching
│           └── settings.py          # Settings, telemetry & JSON export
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
