from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


# --- Stories ---

class StoryCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    subtitle: str = ""
    premise: str = ""
    protagonist_name: str = ""
    pov: str = "third_limited"
    tense: str = "past"
    prose_length: str = "medium"
    dialogue_density: str = "balanced"
    description_density: str = "atmospheric"
    pacing: str = "measured"
    tone: str = "intimate_cinematic"
    continuity_mode: str = "strict"
    character_autonomy: str = "high"
    custom_instructions: str = ""


class StoryUpdate(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    premise: str | None = None
    protagonist_name: str | None = None
    pov: str | None = None
    tense: str | None = None
    prose_length: str | None = None
    dialogue_density: str | None = None
    description_density: str | None = None
    pacing: str | None = None
    tone: str | None = None
    continuity_mode: str | None = None
    character_autonomy: str | None = None
    custom_instructions: str | None = None


# --- Characters ---

class CharacterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    aliases: list[str] = Field(default_factory=list)
    role: str = "companion"
    static_core: str = ""
    dynamic_state: str = ""
    relationships: str = ""
    always_include: bool = False


class CharacterUpdate(BaseModel):
    name: str | None = None
    aliases: list[str] | None = None
    role: str | None = None
    static_core: str | None = None
    dynamic_state: str | None = None
    relationships: str | None = None
    always_include: bool | None = None


class CharacterMergeRequest(BaseModel):
    duplicate_id: str = Field(min_length=1)


# --- Places ---

class PlaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    aliases: list[str] = Field(default_factory=list)
    description: str = ""
    atmosphere: str = ""
    rules_or_notes: str = ""


class PlaceUpdate(BaseModel):
    name: str | None = None
    aliases: list[str] | None = None
    description: str | None = None
    atmosphere: str | None = None
    rules_or_notes: str | None = None


# --- Lore ---

class LoreCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    category: str = "lore"
    keywords: list[str] = Field(default_factory=list)
    content: str = ""
    status: Literal["canonical", "temporary", "historical"] = "canonical"
    pinned: bool = False


class LoreUpdate(BaseModel):
    title: str | None = None
    category: str | None = None
    keywords: list[str] | None = None
    content: str | None = None
    status: Literal["canonical", "temporary", "historical"] | None = None
    pinned: bool | None = None


# --- Scenes ---

class SceneCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    place_id: str | None = None
    present_character_ids: list[str] = Field(default_factory=list)
    time_atmosphere: str = ""
    tension_note: str = ""


class SceneUpdate(BaseModel):
    title: str | None = None
    place_id: str | None = None
    present_character_ids: list[str] | None = None
    time_atmosphere: str | None = None
    tension_note: str | None = None
    summary: str | None = None
    status: Literal["active", "committed"] | None = None


# --- Chat & Branching ---

class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1)
    provider: Literal["ollama", "gemini"] | None = None
    model: str | None = None
    parent_id: str | None = None


class RegenerateRequest(BaseModel):
    message_id: str
    provider: Literal["ollama", "gemini"] | None = None
    model: str | None = None


class EditMessageRequest(BaseModel):
    content: str = Field(min_length=1)


class ActivateBranchRequest(BaseModel):
    message_id: str


class ContextPreviewRequest(BaseModel):
    draft_input: str = ""
    provider: Literal["ollama", "gemini"] | None = None


class CommitSceneGenerateRequest(BaseModel):
    provider: Literal["ollama", "gemini"] | None = None
    model: str | None = None


class ExtractEntitiesRequest(BaseModel):
    provider: Literal["ollama", "gemini"] | None = None
    model: str | None = None
    full_scene: bool = False


class ProposalDecisionRequest(BaseModel):
    status: Literal["approved", "rejected"]
    edited_content: str | None = None
    edited_title: str | None = None


# --- Settings ---

class SettingsUpdate(BaseModel):
    values: dict[str, Any]
