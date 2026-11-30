from __future__ import annotations

from typing import AsyncIterator

from google import genai
from google.genai import types

from .base import GenerationParams, LLMProvider

RECOMMENDED_API_MODELS = [
    {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "meta": "Fast everyday · Free tier"},
    {"id": "gemini-4-argon", "label": "Gemini 4 Argon", "meta": "Efficient reasoning · Lower spend"},
    {"id": "gemini-4-neon", "label": "Gemini 4 Neon", "meta": "Balanced depth & nuance"},
    {"id": "gemini-4-carbon", "label": "Gemini 4 Carbon", "meta": "Flagship prose & complex ensembles"},
    {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash", "meta": "Fast stable Flash"},
    {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash-Lite", "meta": "Lightweight & quick"},
]


async def _close_client_safely(client: genai.Client) -> None:
    try:
        aio = getattr(client, "aio", None)
        if aio is not None and hasattr(aio, "aclose"):
            await aio.aclose()
    except Exception:
        pass
    try:
        if hasattr(client, "close"):
            client.close()
    except Exception:
        pass


class GeminiProvider(LLMProvider):
    name = "gemini"

    def __init__(self, api_key: str) -> None:
        self.api_key = (api_key or "").strip()

    def _client(self) -> genai.Client:
        if not self.api_key:
            raise RuntimeError(
                "API key is not configured. Add your API key in Settings to use API mode."
            )
        return genai.Client(api_key=self.api_key)

    async def list_models(self) -> list[dict[str, str]]:
        models = list(RECOMMENDED_API_MODELS)
        seen = {m["id"] for m in models}
        if not self.api_key:
            return models
        client = self._client()
        try:
            pager = await client.aio.models.list()
            async for item in pager:
                raw_name = getattr(item, "name", "") or ""
                model_id = raw_name.removeprefix("models/")
                if not model_id or model_id in seen:
                    continue
                lowered = model_id.lower()
                if not lowered.startswith("gemini-"):
                    continue
                if any(
                    skip in lowered
                    for skip in ("embedding", "tts", "live", "image", "omni", "transcribe", "aqa", "bisociative")
                ):
                    continue
                display = getattr(item, "display_name", None) or model_id
                models.append({"id": model_id, "label": display, "meta": "Available via key"})
                seen.add(model_id)
        except Exception:
            pass
        finally:
            await _close_client_safely(client)
        return models

    @staticmethod
    def _to_gemini_contents(messages: list[dict[str, str]]) -> list[types.Content]:
        contents: list[types.Content] = []
        for msg in messages:
            role = "model" if msg["role"] == "assistant" else "user"
            text = msg["content"]
            if contents and contents[-1].role == role:
                prev_text = contents[-1].parts[0].text or ""
                contents[-1] = types.Content(
                    role=role,
                    parts=[types.Part.from_text(text=f"{prev_text}\n\n{text}")],
                )
            else:
                contents.append(
                    types.Content(
                        role=role,
                        parts=[types.Part.from_text(text=text)],
                    )
                )
        return contents

    async def stream_chat(
        self,
        system_prompt: str,
        messages: list[dict[str, str]],
        params: GenerationParams,
    ) -> AsyncIterator[str]:
        client = self._client()
        try:
            model_name = params.model or "gemini-4-hydrogen"
            config = types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=params.temperature,
                top_p=params.top_p,
                max_output_tokens=params.max_output_tokens,
            )
            contents = self._to_gemini_contents(messages)
            stream = await client.aio.models.generate_content_stream(
                model=model_name,
                contents=contents,
                config=config,
            )
            async for chunk in stream:
                text = getattr(chunk, "text", None)
                if text:
                    yield text
        finally:
            await _close_client_safely(client)

    async def complete_text(
        self,
        system_prompt: str,
        user_prompt: str,
        params: GenerationParams,
    ) -> str:
        client = self._client()
        try:
            model_name = params.model or "gemini-4-hydrogen"
            config = types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=min(0.4, params.temperature),
                max_output_tokens=max(1000, params.max_output_tokens),
            )
            resp = await client.aio.models.generate_content(
                model=model_name,
                contents=user_prompt,
                config=config,
            )
            return (getattr(resp, "text", None) or "").strip()
        finally:
            await _close_client_safely(client)
