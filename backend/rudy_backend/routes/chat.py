from __future__ import annotations

import json
from typing import AsyncIterator

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from ..core.context_compiler import compile_scene_context, get_active_branch_messages
from ..core.database import (
    db_session,
    delete_message_subtree,
    estimate_tokens,
    get_all_settings,
    new_id,
    sync_fts_entry,
    utc_now,
)
from ..core.schemas import (
    ActivateBranchRequest,
    ContextPreviewRequest,
    EditMessageRequest,
    RegenerateRequest,
    SendMessageRequest,
)
from ..providers import GeminiProvider, GenerationParams, OllamaProvider

router = APIRouter(prefix="/api", tags=["chat"])


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _resolve_provider_and_params(
    settings: dict[str, str],
    requested_provider: str | None,
    requested_model: str | None,
):
    provider_name = requested_provider or settings.get("default_provider") or "ollama"
    if provider_name == "gemini":
        provider = GeminiProvider(settings.get("gemini_api_key", ""))
        model_name = requested_model or settings.get("gemini_model") or "gemini-4-hydrogen"
        ctx_tokens = int(settings.get("gemini_context_tokens", "24000"))
    else:
        provider_name = "ollama"
        provider = OllamaProvider(settings.get("ollama_url", "http://127.0.0.1:11434"))
        model_name = requested_model or settings.get("ollama_model") or ""
        ctx_tokens = int(settings.get("ollama_context_tokens", "6500"))

    params = GenerationParams(
        model=model_name,
        context_tokens=ctx_tokens,
        temperature=float(settings.get("temperature", "0.82")),
        top_p=float(settings.get("top_p", "0.92")),
        repeat_penalty=float(settings.get("repeat_penalty", "1.12")),
        max_output_tokens=int(settings.get("max_output_tokens", "700")),
    )
    return provider_name, provider, params


def _deactivate_siblings(conn, scene_id: str, parent_id: str | None) -> None:
    if parent_id is None:
        conn.execute(
            "UPDATE messages SET is_active_branch = 0 WHERE scene_id = ? AND parent_id IS NULL",
            (scene_id,),
        )
    else:
        conn.execute(
            "UPDATE messages SET is_active_branch = 0 WHERE scene_id = ? AND parent_id = ?",
            (scene_id, parent_id),
        )


@router.get("/scenes/{scene_id}/messages")
def list_scene_messages(scene_id: str) -> list[dict]:
    with db_session() as conn:
        if not conn.execute("SELECT 1 FROM scenes WHERE id = ?", (scene_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Scene not found")
        return get_active_branch_messages(conn, scene_id)


@router.post("/scenes/{scene_id}/context-preview")
def preview_context(scene_id: str, payload: ContextPreviewRequest) -> dict:
    with db_session() as conn:
        settings = get_all_settings(conn)
        provider_name = payload.provider or settings.get("default_provider") or "ollama"
        budget = (
            int(settings.get("gemini_context_tokens", "24000"))
            if provider_name == "gemini"
            else int(settings.get("ollama_context_tokens", "6500"))
        )
        max_out = int(settings.get("max_output_tokens", "700"))
        try:
            compiled = compile_scene_context(
                conn=conn,
                scene_id=scene_id,
                provider=provider_name,
                total_budget=budget,
                draft_input=payload.draft_input,
                max_output_tokens=max_out,
            )
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return compiled.to_preview_dict()


@router.post("/scenes/{scene_id}/send")
async def send_message(scene_id: str, payload: SendMessageRequest) -> StreamingResponse:
    with db_session() as conn:
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        story_id = scene["story_id"]
        settings = get_all_settings(conn)
        provider_name, provider, params = _resolve_provider_and_params(
            settings, payload.provider, payload.model
        )

        chain = get_active_branch_messages(conn, scene_id)
        if payload.parent_id is not None:
            parent_id = payload.parent_id if payload.parent_id != "__ROOT__" else None
        else:
            parent_id = chain[-1]["id"] if chain else None

        _deactivate_siblings(conn, scene_id, parent_id)

        now = utc_now()
        user_msg_id = new_id()
        user_content = payload.content.strip()
        conn.execute(
            """
            INSERT INTO messages (
                id, scene_id, parent_id, role, content, provider, model, token_estimate, is_active_branch, created_at, updated_at
            ) VALUES (?, ?, ?, 'user', ?, '', '', ?, 1, ?, ?)
            """,
            (user_msg_id, scene_id, parent_id, user_content, estimate_tokens(user_content), now, now),
        )
        sync_fts_entry(
            conn,
            story_id,
            "message",
            user_msg_id,
            f"Scene {scene['scene_number']:02d} · {scene['title']}",
            user_content,
        )
        conn.execute("UPDATE scenes SET updated_at = ? WHERE id = ?", (now, scene_id))
        conn.execute("UPDATE stories SET updated_at = ? WHERE id = ?", (now, story_id))

        compiled = compile_scene_context(
            conn=conn,
            scene_id=scene_id,
            provider=provider_name,
            total_budget=params.context_tokens,
            max_output_tokens=params.max_output_tokens,
        )

    async def event_stream() -> AsyncIterator[str]:
        assistant_msg_id = new_id()
        yield _sse(
            "meta",
            {
                "user_message_id": user_msg_id,
                "assistant_message_id": assistant_msg_id,
                "provider": provider_name,
                "model": params.model,
                "context": compiled.to_preview_dict(),
            },
        )
        chunks: list[str] = []
        try:
            async for token in provider.stream_chat(
                system_prompt=compiled.system_prompt,
                messages=compiled.chat_messages,
                params=params,
            ):
                chunks.append(token)
                yield _sse("token", {"text": token})
        except Exception as exc:
            yield _sse("error", {"message": str(exc)})
            return
        finally:
            full_text = "".join(chunks).strip()
            if full_text:
                done_now = utc_now()
                with db_session() as conn:
                    _deactivate_siblings(conn, scene_id, user_msg_id)
                    conn.execute(
                        """
                        INSERT INTO messages (
                            id, scene_id, parent_id, role, content, provider, model, token_estimate, is_active_branch, created_at, updated_at
                        ) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, 1, ?, ?)
                        """,
                        (
                            assistant_msg_id,
                            scene_id,
                            user_msg_id,
                            full_text,
                            provider_name,
                            params.model,
                            estimate_tokens(full_text),
                            done_now,
                            done_now,
                        ),
                    )
                    sync_fts_entry(
                        conn,
                        story_id,
                        "message",
                        assistant_msg_id,
                        f"Scene {scene['scene_number']:02d} · {scene['title']}",
                        full_text,
                    )
                    conn.execute("UPDATE scenes SET updated_at = ? WHERE id = ?", (done_now, scene_id))
                    conn.execute("UPDATE stories SET updated_at = ? WHERE id = ?", (done_now, story_id))

        yield _sse("done", {"assistant_message_id": assistant_msg_id, "provider": provider_name, "model": params.model})

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.post("/scenes/{scene_id}/regenerate")
async def regenerate_message(scene_id: str, payload: RegenerateRequest) -> StreamingResponse:
    with db_session() as conn:
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if scene is None:
            raise HTTPException(status_code=404, detail="Scene not found")
        target = conn.execute(
            "SELECT * FROM messages WHERE id = ? AND scene_id = ?",
            (payload.message_id, scene_id),
        ).fetchone()
        if target is None:
            raise HTTPException(status_code=404, detail="Message not found")
        if target["role"] != "assistant":
            raise HTTPException(status_code=400, detail="Only assistant continuations can be regenerated.")

        parent_id = target["parent_id"]
        story_id = scene["story_id"]
        settings = get_all_settings(conn)
        provider_name, provider, params = _resolve_provider_and_params(
            settings, payload.provider, payload.model
        )

        # Ensure the parent message is on the active branch before compiling context up to it
        compiled = compile_scene_context(
            conn=conn,
            scene_id=scene_id,
            provider=provider_name,
            total_budget=params.context_tokens,
            exclude_message_id=target["id"],
            max_output_tokens=params.max_output_tokens,
        )
        # Trim any messages that occurred after target's parent in the chain
        chain = get_active_branch_messages(conn, scene_id)
        keep_count = 0
        for idx, msg in enumerate(chain):
            if msg["id"] == target["id"]:
                keep_count = idx
                break
        if keep_count > 0:
            allowed_slice = chain[:keep_count]
            compiled.chat_messages = [
                {"role": "user" if m["role"] != "assistant" else "assistant", "content": m["content"]}
                for m in allowed_slice[-len(compiled.chat_messages) :]
            ]

    async def event_stream() -> AsyncIterator[str]:
        new_msg_id = new_id()
        yield _sse(
            "meta",
            {
                "assistant_message_id": new_msg_id,
                "parent_id": parent_id,
                "provider": provider_name,
                "model": params.model,
                "context": compiled.to_preview_dict(),
            },
        )
        chunks: list[str] = []
        try:
            async for token in provider.stream_chat(
                system_prompt=compiled.system_prompt,
                messages=compiled.chat_messages,
                params=params,
            ):
                chunks.append(token)
                yield _sse("token", {"text": token})
        except Exception as exc:
            yield _sse("error", {"message": str(exc)})
            return
        finally:
            full_text = "".join(chunks).strip()
            if full_text:
                done_now = utc_now()
                with db_session() as conn:
                    _deactivate_siblings(conn, scene_id, parent_id)
                    conn.execute(
                        """
                        INSERT INTO messages (
                            id, scene_id, parent_id, role, content, provider, model, token_estimate, is_active_branch, created_at, updated_at
                        ) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, 1, ?, ?)
                        """,
                        (
                            new_msg_id,
                            scene_id,
                            parent_id,
                            full_text,
                            provider_name,
                            params.model,
                            estimate_tokens(full_text),
                            done_now,
                            done_now,
                        ),
                    )
                    sync_fts_entry(
                        conn,
                        story_id,
                        "message",
                        new_msg_id,
                        f"Scene {scene['scene_number']:02d} · {scene['title']}",
                        full_text,
                    )
                    conn.execute("UPDATE scenes SET updated_at = ? WHERE id = ?", (done_now, scene_id))

        yield _sse("done", {"assistant_message_id": new_msg_id, "provider": provider_name, "model": params.model})

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.patch("/messages/{message_id}")
def edit_message(message_id: str, payload: EditMessageRequest) -> dict:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM messages WHERE id = ?", (message_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Message not found")
        scene = conn.execute("SELECT * FROM scenes WHERE id = ?", (row["scene_id"],)).fetchone()
        cleaned = payload.content.strip()
        now = utc_now()
        conn.execute(
            "UPDATE messages SET content = ?, token_estimate = ?, updated_at = ? WHERE id = ?",
            (cleaned, estimate_tokens(cleaned), now, message_id),
        )
        if scene:
            sync_fts_entry(
                conn,
                scene["story_id"],
                "message",
                message_id,
                f"Scene {scene['scene_number']:02d} · {scene['title']}",
                cleaned,
            )
        updated = conn.execute("SELECT * FROM messages WHERE id = ?", (message_id,)).fetchone()
        return dict(updated)


@router.delete("/messages/{message_id}")
def delete_message(message_id: str) -> dict:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM messages WHERE id = ?", (message_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Message not found")
        scene_id = row["scene_id"]
        parent_id = row["parent_id"]
        deleted_count = delete_message_subtree(conn, message_id)
        # If another sibling exists, promote the latest sibling to active
        if parent_id is None:
            sib = conn.execute(
                "SELECT id FROM messages WHERE scene_id = ? AND parent_id IS NULL ORDER BY created_at DESC LIMIT 1",
                (scene_id,),
            ).fetchone()
        else:
            sib = conn.execute(
                "SELECT id FROM messages WHERE scene_id = ? AND parent_id = ? ORDER BY created_at DESC LIMIT 1",
                (scene_id, parent_id),
            ).fetchone()
        if sib:
            conn.execute("UPDATE messages SET is_active_branch = 1 WHERE id = ?", (sib["id"],))
        return {"deleted": True, "id": message_id, "deleted_count": deleted_count}


@router.post("/scenes/{scene_id}/activate-branch")
def activate_branch(scene_id: str, payload: ActivateBranchRequest) -> list[dict]:
    with db_session() as conn:
        target = conn.execute(
            "SELECT * FROM messages WHERE id = ? AND scene_id = ?",
            (payload.message_id, scene_id),
        ).fetchone()
        if target is None:
            raise HTTPException(status_code=404, detail="Branch message not found")
        _deactivate_siblings(conn, scene_id, target["parent_id"])
        conn.execute("UPDATE messages SET is_active_branch = 1 WHERE id = ?", (target["id"],))
        return get_active_branch_messages(conn, scene_id)
