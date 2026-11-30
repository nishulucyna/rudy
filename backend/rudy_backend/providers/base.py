from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import AsyncIterator


@dataclass
class GenerationParams:
    model: str
    context_tokens: int = 6500
    temperature: float = 0.82
    top_p: float = 0.92
    repeat_penalty: float = 1.12
    max_output_tokens: int = 700


class LLMProvider(ABC):
    name: str

    @abstractmethod
    async def stream_chat(
        self,
        system_prompt: str,
        messages: list[dict[str, str]],
        params: GenerationParams,
    ) -> AsyncIterator[str]:
        ...

    @abstractmethod
    async def complete_text(
        self,
        system_prompt: str,
        user_prompt: str,
        params: GenerationParams,
    ) -> str:
        ...

    @abstractmethod
    async def list_models(self) -> list[dict[str, str]]:
        ...
