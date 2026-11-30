from __future__ import annotations

from typing import AsyncIterator

from google import genai
from google.genai import types

from .base import GenerationParams, LLMProvider

RECOMMENDED_GEMINI_MODELS = [
    {"id": "gemini-2.5-flash", "label": "Gemini 2.5 Flash", "meta": "Fast · Strong prose & scene commits"},
    {"id": "gemini-2.5-pro", "label": "Gemini 2.5 Pro", "meta": "Deepest nuance & complex ensembles"},
    {"id": "gemini-2.5-flash-lite", "label": "Gemini 2.5 Flash-Lite", "meta": "Lightweight · High rate limit"},
]


class GeminiProvider(LLMProvider):
    name = "gemini"

    def __init__(self, api_key: str) -> None:
        self.api_key = (api_key or "").strip()

    def _client(self) -> genai.Client:
        if not self.api_key:
            raise RuntimeError(
                "Gemini API key is not configured. Add your key in Settings to use Gemini."
            )
        return genai.Client(api_key=self.api_key)

    async def list_models(self) -> list[dict[str, str]]:
        return list(RECOMMENDED_GEMINI_MODELS)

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
        model_name = params.model or "gemini-2.5-flash"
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

    async def complete_text(
        self,
        system_prompt: str,
        user_prompt: str,
        params: GenerationParams,
    ) -> str:
        client = self._client()
        model_name = params.model or "gemini-2.5-flash"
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
