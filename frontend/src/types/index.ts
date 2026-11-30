export type ProviderKind = "ollama" | "gemini";
export type ThemeMode = "dark" | "light";
export type EntityTier = "canon" | "passing" | "dismissed";

export interface Story {
  id: string;
  title: string;
  subtitle: string;
  premise: string;
  protagonist_name: string;
  pov: string;
  tense: string;
  prose_length: string;
  dialogue_density: string;
  description_density: string;
  pacing: string;
  tone: string;
  continuity_mode: string;
  character_autonomy: string;
  custom_instructions: string;
  created_at: string;
  updated_at: string;
  character_count?: number;
  place_count?: number;
  scene_count?: number;
  scenes?: Scene[];
}

export interface Character {
  id: string;
  story_id: string;
  name: string;
  aliases: string[];
  role: string;
  static_core: string;
  dynamic_state: string;
  relationships: string;
  always_include: boolean;
  tier?: EntityTier;
  mention_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Place {
  id: string;
  story_id: string;
  name: string;
  aliases: string[];
  description: string;
  atmosphere: string;
  rules_or_notes: string;
  tier?: EntityTier;
  mention_count?: number;
  created_at: string;
  updated_at: string;
}

export interface LoreEntry {
  id: string;
  story_id: string;
  title: string;
  category: string;
  keywords: string[];
  content: string;
  status: "canonical" | "temporary" | "historical";
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface Scene {
  id: string;
  story_id: string;
  scene_number: number;
  title: string;
  place_id: string | null;
  present_character_ids: string[];
  time_atmosphere: string;
  tension_note: string;
  summary: string;
  status: "active" | "committed";
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  scene_id: string;
  parent_id: string | null;
  role: "user" | "assistant" | "system_note";
  content: string;
  provider: string;
  model: string;
  token_estimate: number;
  is_active_branch: number;
  created_at: string;
  updated_at: string;
  sibling_ids?: string[];
  sibling_index?: number;
}

export interface ContextBucket {
  key: string;
  label: string;
  budget: number;
  tokens: number;
  content: string;
  items: string[];
}

export interface ContextPreview {
  provider: ProviderKind;
  total_budget: number;
  used_tokens: number;
  system_prompt: string;
  turn_count: number;
  buckets: ContextBucket[];
}

export interface CanonProposal {
  id: string;
  scene_id: string;
  target_type: "scene_summary" | "character_state" | "character_relationships" | "lore";
  target_id: string | null;
  title: string;
  proposed_content: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface ModelOption {
  id: string;
  label: string;
  meta: string;
}

export interface SettingsPayload {
  settings: {
    ollama_url: string;
    ollama_model: string;
    ollama_context_tokens: string;
    gemini_api_key: string;
    gemini_api_key_masked: string;
    has_gemini_key: boolean;
    gemini_model: string;
    gemini_context_tokens: string;
    default_provider: ProviderKind;
    auto_extract_entities?: string;
    temperature: string;
    top_p: string;
    repeat_penalty: string;
    max_output_tokens: string;
  };
  ollama: {
    reachable: boolean;
    models: ModelOption[];
  };
  gemini: {
    configured: boolean;
    models: ModelOption[];
  };
  db_path: string;
}

export interface SystemTelemetry {
  ram_total_mb: number;
  ram_used_mb: number;
  ram_percent: number;
  gpu_name: string | null;
  vram_total_mb: number | null;
  vram_used_mb: number | null;
  vram_free_mb: number | null;
  gpu_util_percent: number | null;
}

export interface StorageStats {
  db_path: string;
  db_bytes: number;
  wal_bytes: number;
  total_bytes: number;
  stories: number;
  scenes: number;
  messages: number;
  inactive_messages: number;
  characters: number;
  places: number;
  lore_entries: number;
  canon_proposals: number;
  fts_entries: number;
}

export interface StorageCleanupResult {
  before_bytes: number;
  after_bytes: number;
  reclaimed_bytes: number;
  orphans_removed: number;
  pruned_messages?: number;
  wiped?: boolean;
  reset_settings?: boolean;
  storage: StorageStats;
}

export interface ExtractEntitiesResult {
  characters: Character[];
  places: Place[];
  scene: Scene;
  created_canon_names: string[];
  promoted_names: string[];
  renamed_names?: string[];
  merged_names?: string[];
  departed_names: string[];
  moved_to_place: string | null;
  passing_added_count: number;
  summary_note: string;
}
