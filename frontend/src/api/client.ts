import type {
  CanonProposal,
  Character,
  ContextPreview,
  ExtractEntitiesResult,
  LoreEntry,
  Message,
  Place,
  ProviderKind,
  Scene,
  SettingsPayload,
  StorageCleanupResult,
  StorageStats,
  Story,
  SystemTelemetry,
} from "../types";

// In Tauri desktop runtime (tauri:// or https://tauri.localhost), talk directly to local FastAPI on 127.0.0.1:8742.
// In Vite dev server, use relative /api (proxied cleanly).
const isTauri =
  typeof window !== "undefined" &&
  ("__TAURI_INTERNALS__" in window ||
    window.location.protocol === "tauri:" ||
    window.location.hostname === "tauri.localhost");

export const API_BASE = isTauri ? "http://127.0.0.1:8742" : "";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || JSON.stringify(body);
    } catch {
      detail = (await res.text()) || detail;
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  health: () => req<{ status: string }>("/api/health"),

  // Stories
  listStories: () => req<Story[]>("/api/stories"),
  getStory: (storyId: string) => req<Story>(`/api/stories/${storyId}`),
  createStory: (data: Partial<Story> & { title: string }) =>
    req<Story>("/api/stories", { method: "POST", body: JSON.stringify(data) }),
  updateStory: (storyId: string, data: Partial<Story>) =>
    req<Story>(`/api/stories/${storyId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteStory: (storyId: string) =>
    req<{ deleted: boolean; reclaimed_bytes?: number }>(`/api/stories/${storyId}`, {
      method: "DELETE",
    }),

  // Characters
  listCharacters: (storyId: string) => req<Character[]>(`/api/stories/${storyId}/characters`),
  createCharacter: (storyId: string, data: Partial<Character> & { name: string }) =>
    req<Character>(`/api/stories/${storyId}/characters`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateCharacter: (characterId: string, data: Partial<Character>) =>
    req<Character>(`/api/characters/${characterId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  mergeCharacter: (keepId: string, duplicateId: string) =>
    req<Character>(`/api/characters/${keepId}/merge`, {
      method: "POST",
      body: JSON.stringify({ duplicate_id: duplicateId }),
    }),
  promoteCharacter: (characterId: string) =>
    req<Character>(`/api/characters/${characterId}/promote`, { method: "POST" }),
  dismissCharacter: (characterId: string) =>
    req<{ dismissed: boolean; id: string }>(`/api/characters/${characterId}/dismiss`, {
      method: "POST",
    }),
  deleteCharacter: (characterId: string) =>
    req<{ deleted: boolean }>(`/api/characters/${characterId}`, { method: "DELETE" }),

  // Places
  listPlaces: (storyId: string) => req<Place[]>(`/api/stories/${storyId}/places`),
  createPlace: (storyId: string, data: Partial<Place> & { name: string }) =>
    req<Place>(`/api/stories/${storyId}/places`, { method: "POST", body: JSON.stringify(data) }),
  updatePlace: (placeId: string, data: Partial<Place>) =>
    req<Place>(`/api/places/${placeId}`, { method: "PATCH", body: JSON.stringify(data) }),
  promotePlace: (placeId: string) =>
    req<Place>(`/api/places/${placeId}/promote`, { method: "POST" }),
  dismissPlace: (placeId: string) =>
    req<{ dismissed: boolean; id: string }>(`/api/places/${placeId}/dismiss`, {
      method: "POST",
    }),
  deletePlace: (placeId: string) =>
    req<{ deleted: boolean }>(`/api/places/${placeId}`, { method: "DELETE" }),

  // Lore
  listLore: (storyId: string) => req<LoreEntry[]>(`/api/stories/${storyId}/lore`),
  createLore: (storyId: string, data: Partial<LoreEntry> & { title: string }) =>
    req<LoreEntry>(`/api/stories/${storyId}/lore`, { method: "POST", body: JSON.stringify(data) }),
  updateLore: (loreId: string, data: Partial<LoreEntry>) =>
    req<LoreEntry>(`/api/lore/${loreId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteLore: (loreId: string) =>
    req<{ deleted: boolean }>(`/api/lore/${loreId}`, { method: "DELETE" }),

  // Scenes & Canon Approval
  listScenes: (storyId: string) => req<Scene[]>(`/api/stories/${storyId}/scenes`),
  createScene: (storyId: string, data: Partial<Scene> & { title: string }) =>
    req<Scene>(`/api/stories/${storyId}/scenes`, { method: "POST", body: JSON.stringify(data) }),
  updateScene: (sceneId: string, data: Partial<Scene>) =>
    req<Scene>(`/api/scenes/${sceneId}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteScene: (sceneId: string) =>
    req<{ deleted: boolean; deleted_messages?: number; reclaimed_bytes?: number }>(
      `/api/scenes/${sceneId}`,
      { method: "DELETE" },
    ),
  clearSceneMessages: (sceneId: string) =>
    req<{ cleared: boolean; deleted_messages: number; reclaimed_bytes: number }>(
      `/api/scenes/${sceneId}/messages`,
      { method: "DELETE" },
    ),
  extractSceneEntities: (
    sceneId: string,
    payload: { provider?: ProviderKind; model?: string; full_scene?: boolean } = {},
  ) =>
    req<ExtractEntitiesResult>(`/api/scenes/${sceneId}/extract-entities`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listProposals: (sceneId: string) => req<CanonProposal[]>(`/api/scenes/${sceneId}/proposals`),
  proposeSceneCommit: (sceneId: string, provider: ProviderKind, model?: string) =>
    req<CanonProposal[]>(`/api/scenes/${sceneId}/commit-propose`, {
      method: "POST",
      body: JSON.stringify({ provider, model }),
    }),
  decideProposal: (
    proposalId: string,
    status: "approved" | "rejected",
    edited_content?: string,
    edited_title?: string,
  ) =>
    req<CanonProposal>(`/api/proposals/${proposalId}/decide`, {
      method: "POST",
      body: JSON.stringify({ status, edited_content, edited_title }),
    }),

  // Chat & Branching
  listMessages: (sceneId: string) => req<Message[]>(`/api/scenes/${sceneId}/messages`),
  previewContext: (sceneId: string, draft_input: string, provider: ProviderKind) =>
    req<ContextPreview>(`/api/scenes/${sceneId}/context-preview`, {
      method: "POST",
      body: JSON.stringify({ draft_input, provider }),
    }),
  editMessage: (messageId: string, content: string) =>
    req<Message>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ content }),
    }),
  deleteMessage: (messageId: string) =>
    req<{ deleted: boolean; deleted_count?: number }>(`/api/messages/${messageId}`, {
      method: "DELETE",
    }),
  activateBranch: (sceneId: string, messageId: string) =>
    req<Message[]>(`/api/scenes/${sceneId}/activate-branch`, {
      method: "POST",
      body: JSON.stringify({ message_id: messageId }),
    }),

  // Settings, Telemetry & Storage Cleanup
  getSettings: () => req<SettingsPayload>("/api/settings"),
  updateSettings: (values: Record<string, unknown>) =>
    req<SettingsPayload>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ values }),
    }),
  getTelemetry: () => req<SystemTelemetry>("/api/settings/telemetry"),
  getStorage: () => req<StorageStats>("/api/settings/storage"),
  compactStorage: () =>
    req<StorageCleanupResult>("/api/settings/storage/compact", { method: "POST" }),
  pruneBranches: () =>
    req<StorageCleanupResult>("/api/settings/storage/prune-branches", { method: "POST" }),
  wipeAllArchive: (reset_settings = false) =>
    req<StorageCleanupResult>("/api/settings/storage/wipe-all", {
      method: "POST",
      body: JSON.stringify({ reset_settings }),
    }),
  exportStory: (storyId: string) => req<Record<string, unknown>>(`/api/settings/export/${storyId}`),
};

export interface StreamHandlers {
  onMeta?: (meta: {
    user_message_id?: string;
    assistant_message_id: string;
    provider: ProviderKind;
    model: string;
    context: ContextPreview;
  }) => void;
  onToken: (text: string) => void;
  onDone: (info: { assistant_message_id: string; provider: ProviderKind; model: string }) => void;
  onError: (message: string) => void;
}

async function consumeSse(
  url: string,
  body: Record<string, unknown>,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_BASE}${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    let errText = `HTTP ${res.status}`;
    try {
      const parsed = await res.json();
      errText = parsed.detail || errText;
    } catch {
      // ignore
    }
    handlers.onError(errText);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";

    for (const frame of frames) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      try {
        const parsed = JSON.parse(dataLines.join("\n"));
        if (eventName === "meta") handlers.onMeta?.(parsed);
        else if (eventName === "token") handlers.onToken(parsed.text || "");
        else if (eventName === "done") handlers.onDone(parsed);
        else if (eventName === "error") handlers.onError(parsed.message || "Streaming error");
      } catch {
        // ignore malformed partial frame
      }
    }
  }
}

export function streamSendMessage(
  sceneId: string,
  payload: { content: string; provider: ProviderKind; model?: string; parent_id?: string | null },
  handlers: StreamHandlers,
  signal?: AbortSignal,
) {
  return consumeSse(`/api/scenes/${sceneId}/send`, payload, handlers, signal);
}

export function streamRegenerateMessage(
  sceneId: string,
  payload: { message_id: string; provider: ProviderKind; model?: string },
  handlers: StreamHandlers,
  signal?: AbortSignal,
) {
  return consumeSse(`/api/scenes/${sceneId}/regenerate`, payload, handlers, signal);
}
