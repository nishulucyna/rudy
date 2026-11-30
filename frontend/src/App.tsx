import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Settings, Sparkles } from "lucide-react";
import { api, streamRegenerateMessage, streamSendMessage } from "./api/client";
import { CommitSceneModal } from "./components/CommitSceneModal";
import { Composer } from "./components/Composer";
import {
  CharacterModal,
  LoreModal,
  NewSceneModal,
  PlaceModal,
  StoryModal,
} from "./components/EntityModals";
import { LeftRail } from "./components/LeftRail";
import { ManuscriptView } from "./components/ManuscriptView";
import { RightDrawer } from "./components/RightDrawer";
import { SettingsModal } from "./components/SettingsModal";
import { TitleBar } from "./components/TitleBar";
import type {
  Character,
  ContextPreview,
  LoreEntry,
  Message,
  Place,
  ProviderKind,
  Scene,
  SettingsPayload,
  Story,
  SystemTelemetry,
  ThemeMode,
} from "./types";

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("rudy-theme");
    return saved === "light" ? "light" : "dark";
  });

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  const [backendReady, setBackendReady] = useState(false);
  const [stories, setStories] = useState<Story[]>([]);
  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [lore, setLore] = useState<LoreEntry[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);

  const [settingsData, setSettingsData] = useState<SettingsPayload | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [provider, setProvider] = useState<ProviderKind>("ollama");
  const [contextPreview, setContextPreview] = useState<ContextPreview | null>(null);

  const [draft, setDraft] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Modals
  const [storyModalMode, setStoryModalMode] = useState<"closed" | "new" | "edit">("closed");
  const [charModal, setCharModal] = useState<{ open: boolean; item: Character | null }>({
    open: false,
    item: null,
  });
  const [placeModal, setPlaceModal] = useState<{ open: boolean; item: Place | null }>({
    open: false,
    item: null,
  });
  const [loreModal, setLoreModal] = useState<{ open: boolean; item: LoreEntry | null }>({
    open: false,
    item: null,
  });
  const [newSceneOpen, setNewSceneOpen] = useState(false);
  const [commitModalOpen, setCommitModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Sync theme attribute
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("rudy-theme", theme);
  }, [theme]);

  const activeStory = useMemo(
    () => stories.find((s) => s.id === activeStoryId) || null,
    [stories, activeStoryId],
  );
  const activeScene = useMemo(
    () => scenes.find((sc) => sc.id === activeSceneId) || null,
    [scenes, activeSceneId],
  );
  const activePlace = useMemo(
    () => places.find((p) => p.id === activeScene?.place_id) || null,
    [places, activeScene],
  );
  const presentCharacters = useMemo(() => {
    if (!activeScene) return [];
    const set = new Set(activeScene.present_character_ids);
    return characters.filter((c) => set.has(c.id));
  }, [characters, activeScene]);

  const loadStoryBundle = useCallback(async (storyId: string, keepSceneId?: string) => {
    const [scList, chList, plList, loList] = await Promise.all([
      api.listScenes(storyId),
      api.listCharacters(storyId),
      api.listPlaces(storyId),
      api.listLore(storyId),
    ]);
    setScenes(scList);
    setCharacters(chList);
    setPlaces(plList);
    setLore(loList);

    const nextSceneId =
      keepSceneId && scList.some((s) => s.id === keepSceneId)
        ? keepSceneId
        : scList[scList.length - 1]?.id || null;
    setActiveSceneId(nextSceneId);
  }, []);

  // Wait for FastAPI backend on startup (crucial in Tauri desktop mode)
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      for (let attempt = 0; attempt < 30; attempt++) {
        try {
          await api.health();
          if (cancelled) return;
          setBackendReady(true);
          const [storyList, cfg, tel] = await Promise.all([
            api.listStories(),
            api.getSettings(),
            api.getTelemetry().catch(() => null),
          ]);
          if (cancelled) return;
          setStories(storyList);
          setSettingsData(cfg);
          setProvider(cfg.settings.default_provider || "ollama");
          if (tel) setTelemetry(tel);
          if (storyList.length > 0) {
            setActiveStoryId(storyList[0].id);
            await loadStoryBundle(storyList[0].id);
          }
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, [loadStoryBundle]);

  // Periodic calm GPU/RAM telemetry polling
  useEffect(() => {
    if (!backendReady) return;
    const timer = setInterval(() => {
      api
        .getTelemetry()
        .then(setTelemetry)
        .catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [backendReady]);

  // Load messages when active scene changes
  const refreshMessages = useCallback(async (sceneId: string) => {
    const list = await api.listMessages(sceneId);
    setMessages(list);
  }, []);

  useEffect(() => {
    if (!activeSceneId) {
      setMessages([]);
      setContextPreview(null);
      return;
    }
    refreshMessages(activeSceneId);
  }, [activeSceneId, refreshMessages]);

  const refreshContextPreview = useCallback(async () => {
    if (!activeSceneId) return;
    try {
      const prev = await api.previewContext(activeSceneId, draft, provider);
      setContextPreview(prev);
    } catch {
      // ignore transient preview errors
    }
  }, [activeSceneId, draft, provider]);

  // Debounced live context compiler preview
  useEffect(() => {
    if (!activeSceneId) return;
    const handle = setTimeout(() => {
      refreshContextPreview();
    }, 280);
    return () => clearTimeout(handle);
  }, [activeSceneId, provider, draft, scenes, characters, places, lore, messages.length, refreshContextPreview]);

  // Handlers
  const handleSelectStory = async (storyId: string) => {
    setActiveStoryId(storyId);
    await loadStoryBundle(storyId);
  };

  const handleSaveStory = async (data: Partial<Story> & { title: string }) => {
    if (storyModalMode === "edit" && activeStory) {
      const updated = await api.updateStory(activeStory.id, data);
      setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } else {
      const created = await api.createStory(data);
      setStories((prev) => [created, ...prev]);
      setActiveStoryId(created.id);
      await loadStoryBundle(created.id);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    await api.deleteStory(storyId);
    const remaining = stories.filter((s) => s.id !== storyId);
    setStories(remaining);
    if (activeStoryId === storyId) {
      const next = remaining[0] || null;
      setActiveStoryId(next?.id || null);
      if (next) await loadStoryBundle(next.id);
      else {
        setScenes([]);
        setActiveSceneId(null);
        setCharacters([]);
        setPlaces([]);
        setLore([]);
        setMessages([]);
      }
    }
  };

  const handleUpdateScene = async (patch: Partial<Scene>) => {
    if (!activeScene) return;
    const updated = await api.updateScene(activeScene.id, patch);
    setScenes((prev) => prev.map((sc) => (sc.id === updated.id ? updated : sc)));
  };

  const handleToggleCharacterInScene = async (characterId: string) => {
    if (!activeScene) return;
    const exists = activeScene.present_character_ids.includes(characterId);
    const nextIds = exists
      ? activeScene.present_character_ids.filter((id) => id !== characterId)
      : [...activeScene.present_character_ids, characterId];
    await handleUpdateScene({ present_character_ids: nextIds });
  };

  const handleSend = async () => {
    if (!activeSceneId || !draft.trim() || isStreaming) return;
    const content = draft.trim();
    setDraft("");
    setErrorBanner(null);
    setIsStreaming(true);
    setStreamingText("");

    // Optimistically show the user's beat right away
    const tempUserId = `temp-${Date.now()}`;
    const optimisticUser: Message = {
      id: tempUserId,
      scene_id: activeSceneId,
      parent_id: messages[messages.length - 1]?.id || null,
      role: "user",
      content,
      provider: "",
      model: "",
      token_estimate: Math.ceil(content.length / 4),
      is_active_branch: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamSendMessage(
        activeSceneId,
        { content, provider },
        {
          onMeta: (meta) => {
            if (meta.context) setContextPreview(meta.context);
          },
          onToken: (text) => {
            setStreamingText((prev) => prev + text);
          },
          onDone: async () => {
            setIsStreaming(false);
            setStreamingText("");
            await refreshMessages(activeSceneId);
          },
          onError: async (msg) => {
            setIsStreaming(false);
            setStreamingText("");
            setErrorBanner(msg);
            await refreshMessages(activeSceneId);
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setErrorBanner(err instanceof Error ? err.message : "Failed to reach Rudy backend");
      }
      setIsStreaming(false);
      setStreamingText("");
      await refreshMessages(activeSceneId);
    } finally {
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingText("");
    if (activeSceneId) refreshMessages(activeSceneId);
  };

  const handleRegenerate = async (messageId: string) => {
    if (!activeSceneId || isStreaming) return;
    setErrorBanner(null);
    setIsStreaming(true);
    setStreamingText("");
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamRegenerateMessage(
        activeSceneId,
        { message_id: messageId, provider },
        {
          onMeta: (meta) => {
            if (meta.context) setContextPreview(meta.context);
          },
          onToken: (text) => setStreamingText((prev) => prev + text),
          onDone: async () => {
            setIsStreaming(false);
            setStreamingText("");
            await refreshMessages(activeSceneId);
          },
          onError: async (msg) => {
            setIsStreaming(false);
            setStreamingText("");
            setErrorBanner(msg);
            await refreshMessages(activeSceneId);
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setErrorBanner(err instanceof Error ? err.message : "Regeneration failed");
      }
      setIsStreaming(false);
      setStreamingText("");
      await refreshMessages(activeSceneId);
    } finally {
      abortRef.current = null;
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    await api.editMessage(messageId, content);
    if (activeSceneId) await refreshMessages(activeSceneId);
  };

  const handleDeleteMessage = async (messageId: string) => {
    await api.deleteMessage(messageId);
    if (activeSceneId) await refreshMessages(activeSceneId);
  };

  const handleSwitchBranch = async (messageId: string) => {
    if (!activeSceneId) return;
    const nextChain = await api.activateBranch(activeSceneId, messageId);
    setMessages(nextChain);
  };

  // Boot splash while local Python sidecar wakes up (~0.4s)
  if (!backendReady) {
    return (
      <div className="h-full w-full rudy-atmosphere rudy-grain flex items-center justify-center">
        <div className="text-center space-y-2.5 animate-passage">
          <div className="font-display text-5xl italic font-normal tracking-wide">rudy</div>
          <div
            className="font-mono-meta text-[11px] uppercase tracking-[0.24em]"
            style={{ color: "var(--ink-muted)" }}
          >
            waking local story engine…
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full rudy-atmosphere rudy-grain flex flex-col overflow-hidden">
      <TitleBar
        story={activeStory}
        scene={activeScene}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        leftOpen={leftOpen}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        rightOpen={rightOpen}
        onToggleRight={() => setRightOpen((v) => !v)}
        focusMode={focusMode}
        onToggleFocus={() => setFocusMode((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenStoryStyle={() => setStoryModalMode("edit")}
        contextPreview={contextPreview}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {!focusMode && leftOpen && (
          <LeftRail
            stories={stories}
            activeStory={activeStory}
            scenes={scenes}
            activeScene={activeScene}
            characters={characters}
            places={places}
            lore={lore}
            onSelectStory={handleSelectStory}
            onNewStory={() => setStoryModalMode("new")}
            onDeleteStory={handleDeleteStory}
            onSelectScene={setActiveSceneId}
            onNewScene={() => setNewSceneOpen(true)}
            onEditCharacter={(item) => setCharModal({ open: true, item })}
            onToggleCharacterInScene={handleToggleCharacterInScene}
            onEditPlace={(item) => setPlaceModal({ open: true, item })}
            onSetScenePlace={(placeId) => handleUpdateScene({ place_id: placeId })}
            onEditLore={(item) => setLoreModal({ open: true, item })}
          />
        )}

        {/* Center Stage: Either First-Run Welcome or Manuscript */}
        <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
          {!activeStory ? (
            <div className="flex-1 flex items-center justify-center px-6">
              <div className="max-w-md text-center space-y-6 animate-passage">
                <div className="space-y-2">
                  <div
                    className="font-mono-meta text-[10px] uppercase tracking-[0.26em]"
                    style={{ color: "var(--accent)" }}
                  >
                    Local-First Storytelling Engine
                  </div>
                  <h1 className="font-display text-5xl italic font-normal">
                    Begin a universe.
                  </h1>
                </div>
                <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                  Your characters, places, and approved canon live in a private local vault on this laptop—never lost to a forced chat reset. Write offline with Ollama, or tap Gemini whenever a scene calls for extra depth.
                </p>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setStoryModalMode("new")}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-medium cursor-pointer"
                    style={{ background: "var(--accent)", color: "#111113" }}
                  >
                    <Plus size={14} /> Create First Story
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs cursor-pointer"
                    style={{
                      border: "1px solid var(--border-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Settings size={13} /> Configure Models
                  </button>
                </div>
                {settingsData && !settingsData.ollama.reachable && !settingsData.gemini.configured && (
                  <p
                    className="text-[11px] font-mono-meta flex items-center justify-center gap-1.5"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <Sparkles size={11} style={{ color: "var(--accent)" }} />
                    Start Ollama or add a Gemini API key in Settings to begin generating.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <>
              <ManuscriptView
                story={activeStory}
                scene={activeScene}
                place={activePlace}
                presentCharacters={presentCharacters}
                messages={messages}
                streamingText={streamingText}
                isStreaming={isStreaming}
                streamingProvider={provider}
                errorBanner={errorBanner}
                onDismissError={() => setErrorBanner(null)}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
                onRegenerateMessage={handleRegenerate}
                onSwitchBranch={handleSwitchBranch}
                onOpenStage={() => setRightOpen(true)}
              />

              <Composer
                value={draft}
                onChange={setDraft}
                onSend={handleSend}
                onStop={handleStop}
                isStreaming={isStreaming}
                disabled={!activeScene}
                provider={provider}
                onChangeProvider={setProvider}
                localModelLabel={settingsData?.settings.ollama_model || ""}
                geminiModelLabel={settingsData?.settings.gemini_model || "gemini-2.5-flash"}
                geminiConfigured={Boolean(settingsData?.gemini.configured)}
                onOpenCommitModal={() => setCommitModalOpen(true)}
                canCommit={messages.length > 0}
              />
            </>
          )}
        </main>

        {!focusMode && rightOpen && (
          <RightDrawer
            scene={activeScene}
            characters={characters}
            places={places}
            contextPreview={contextPreview}
            telemetry={telemetry}
            onUpdateScene={handleUpdateScene}
            onRefreshPreview={refreshContextPreview}
          />
        )}
      </div>

      {/* MODALS */}
      {storyModalMode !== "closed" && (
        <StoryModal
          initial={storyModalMode === "edit" ? activeStory : null}
          onSave={handleSaveStory}
          onClose={() => setStoryModalMode("closed")}
        />
      )}

      {charModal.open && activeStory && (
        <CharacterModal
          initial={charModal.item}
          onSave={async (data) => {
            if (charModal.item) {
              const updated = await api.updateCharacter(charModal.item.id, data);
              setCharacters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            } else {
              const created = await api.createCharacter(activeStory.id, data);
              setCharacters((prev) => [...prev, created]);
            }
          }}
          onDelete={
            charModal.item
              ? async () => {
                  await api.deleteCharacter(charModal.item!.id);
                  setCharacters((prev) => prev.filter((c) => c.id !== charModal.item!.id));
                }
              : undefined
          }
          onClose={() => setCharModal({ open: false, item: null })}
        />
      )}

      {placeModal.open && activeStory && (
        <PlaceModal
          initial={placeModal.item}
          onSave={async (data) => {
            if (placeModal.item) {
              const updated = await api.updatePlace(placeModal.item.id, data);
              setPlaces((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            } else {
              const created = await api.createPlace(activeStory.id, data);
              setPlaces((prev) => [...prev, created]);
            }
          }}
          onDelete={
            placeModal.item
              ? async () => {
                  await api.deletePlace(placeModal.item!.id);
                  setPlaces((prev) => prev.filter((p) => p.id !== placeModal.item!.id));
                }
              : undefined
          }
          onClose={() => setPlaceModal({ open: false, item: null })}
        />
      )}

      {loreModal.open && activeStory && (
        <LoreModal
          initial={loreModal.item}
          onSave={async (data) => {
            if (loreModal.item) {
              const updated = await api.updateLore(loreModal.item.id, data);
              setLore((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
            } else {
              const created = await api.createLore(activeStory.id, data);
              setLore((prev) => [created, ...prev]);
            }
          }}
          onDelete={
            loreModal.item
              ? async () => {
                  await api.deleteLore(loreModal.item!.id);
                  setLore((prev) => prev.filter((l) => l.id !== loreModal.item!.id));
                }
              : undefined
          }
          onClose={() => setLoreModal({ open: false, item: null })}
        />
      )}

      {newSceneOpen && activeStory && (
        <NewSceneModal
          places={places}
          characters={characters}
          onSave={async (data) => {
            const created = await api.createScene(activeStory.id, data);
            setScenes((prev) => [...prev, created]);
            setActiveSceneId(created.id);
          }}
          onClose={() => setNewSceneOpen(false)}
        />
      )}

      {commitModalOpen && activeScene && activeStory && (
        <CommitSceneModal
          scene={activeScene}
          defaultProvider={provider}
          geminiConfigured={Boolean(settingsData?.gemini.configured)}
          onClose={() => setCommitModalOpen(false)}
          onCanonUpdated={async () => {
            await loadStoryBundle(activeStory.id, activeScene.id);
          }}
        />
      )}

      {settingsOpen && settingsData && (
        <SettingsModal
          data={settingsData}
          activeStory={activeStory}
          onUpdated={setSettingsData}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
