from __future__ import annotations

import json
from typing import Any, AsyncIterator

import httpx

from .base import GenerationParams, LLMProvider


class OllamaProvider(LLMProvider):
    name = "ollama"

    def __init__(self, base_url: str = "http://127.0.0.1:11434") -> None:
        self.base_url = base_url.rstrip("/")

    async def is_reachable(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                return resp.status_code == 200
        except Exception:
            return False

    async def list_models(self) -> list[dict[str, str]]:
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                resp.raise_for_status()
                payload = resp.json()
                models: list[dict[str, str]] = []
                for m in payload.get("models", []):
                    name = m.get("name", "")
                    size_bytes = m.get("size", 0)
                    size_gb = f"{size_bytes / (1024 ** 3):.1f} GB" if size_bytes else ""
                    details = m.get("details", {}) or {}
                    quant = details.get("quantization_level", "")
                    param = details.get("parameter_size", "")
                    meta = " · ".join(p for p in [param, quant, size_gb] if p)
                    models.append({"id": name, "label": name, "meta": meta})
                return models
        except Exception:
            return []

    async def stream_chat(
        self,
        system_prompt: str,
        messages: list[dict[str, str]],
        params: GenerationParams,
    ) -> AsyncIterator[str]:
        if not params.model:
            raise RuntimeError("No local Ollama model selected. Open Settings to choose or pull one.")

        ollama_messages: list[dict[str, str]] = [
            {"role": "system", "content": system_prompt},
            *messages,
        ]
        payload: dict[str, Any] = {
            "model": params.model,
            "messages": ollama_messages,
            "stream": True,
            "think": False,
            "options": {
                "num_ctx": params.context_tokens,
                "temperature": params.temperature,
                "top_p": params.top_p,
                "repeat_penalty": params.repeat_penalty,
                "num_predict": params.max_output_tokens,
            },
        }

        timeout = httpx.Timeout(connect=10.0, read=None, write=30.0, pool=10.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", f"{self.base_url}/api/chat", json=payload) as resp:
                if resp.status_code >= 400:
                    body = await resp.aread()
                    raise RuntimeError(f"Ollama error ({resp.status_code}): {body.decode('utf-8', errors='replace')}")
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if chunk.get("error"):
                        raise RuntimeError(f"Ollama error: {chunk['error']}")
                    token = (chunk.get("message") or {}).get("content", "")
                    if token:
                        yield token
                    if chunk.get("done"):
                        break

    async def complete_text(
        self,
        system_prompt: str,
        user_prompt: str,
        params: GenerationParams,
    ) -> str:
        parts: list[str] = []
        async for chunk in self.stream_chat(
            system_prompt=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
            params=params,
        ):
            parts.append(chunk)
        return "".join(parts)
