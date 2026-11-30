import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Settings } from "lucide-react";
import { api, streamRegenerateMessage, streamSendMessage } from "./api/client";
import { RudyMark } from "./components/common/RudyMark";
import { LeftRail } from "./components/layout/LeftRail";
import { RightDrawer } from "./components/layout/RightDrawer";
import { TitleBar } from "./components/layout/TitleBar";
import { Composer } from "./components/manuscript/Composer";
import { ManuscriptView } from "./components/manuscript/ManuscriptView";
import { CommitSceneModal } from "./components/modals/CommitSceneModal";
import {
  CharacterModal,
  LoreModal,
  NewSceneModal,
  PlaceModal,
  StoryModal,
} from "./components/modals/EntityModals";
import { SettingsModal } from "./components/modals/SettingsModal";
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
  const [isScanningEntities, setIsScanningEntities] = useState(false);
  const [notedToast, setNotedToast] = useState<string | null>(null);
  const notedTimerRef = useRef<number | null>(null);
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
  const canonCharacters = useMemo(
    () => characters.filter((c) => c.tier !== "passing"),
    [characters],
  );
  const canonPlaces = useMemo(
    () => places.filter((p) => p.tier !== "passing"),
    [places],
  );
  const activePlace = useMemo(
    () => canonPlaces.find((p) => p.id === activeScene?.place_id) || null,
    [canonPlaces, activeScene],
  );
  const presentCharacters = useMemo(() => {
    if (!activeScene) return [];
    const set = new Set(activeScene.present_character_ids);
    return canonCharacters.filter((c) => set.has(c.id));
  }, [canonCharacters, activeScene]);

  const syncStoryCounts = useCallback(
    (storyId: string | null, nextChars: Character[], nextPlaces: Place[]) => {
      if (!storyId) return;
      const charCount = nextChars.filter((c) => c.tier !== "passing").length;
      const placeCount = nextPlaces.filter((p) => p.tier !== "passing").length;
      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId ? { ...s, character_count: charCount, place_count: placeCount } : s,
        ),
      );
    },
    [],
  );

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

  useEffect(() => {
    if (!backendReady || !settingsOpen) return;
    api
      .getTelemetry()
      .then(setTelemetry)
      .catch(() => {});
  }, [backendReady, settingsOpen]);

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
      // ignore transient errors
    }
  }, [activeSceneId, draft, provider]);

  useEffect(() => {
    if (!activeSceneId || !rightOpen) return;
    const handle = setTimeout(() => {
      refreshContextPreview();
    }, 280);
    return () => clearTimeout(handle);
  }, [
    activeSceneId,
    rightOpen,
    provider,
    draft,
    scenes,
    characters,
    places,
    lore,
    messages.length,
    refreshContextPreview,
  ]);

  const showNotedToast = useCallback((text: string) => {
    if (notedTimerRef.current) window.clearTimeout(notedTimerRef.current);
    setNotedToast(text);
    notedTimerRef.current = window.setTimeout(() => {
      setNotedToast(null);
      notedTimerRef.current = null;
    }, 4200);
  }, []);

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
        setContextPreview(null);
      }
    }
  };

  const handleUpdateScene = async (patch: Partial<Scene>) => {
    if (!activeScene) return;
    const updated = await api.updateScene(activeScene.id, patch);
    setScenes((prev) => prev.map((sc) => (sc.id === updated.id ? updated : sc)));
  };

  const handleDeleteScene = async (sceneId: string) => {
    await api.deleteScene(sceneId);
    const remaining = scenes.filter((sc) => sc.id !== sceneId);
    setScenes(remaining);
    if (activeStoryId) {
      setStories((prev) =>
        prev.map((s) =>
          s.id === activeStoryId ? { ...s, scene_count: remaining.length } : s,
        ),
      );
    }
    if (activeSceneId === sceneId) {
      const next = remaining[remaining.length - 1] || null;
      setActiveSceneId(next?.id || null);
      if (!next) {
        setMessages([]);
        setContextPreview(null);
      }
    }
  };

  const handleClearSceneMessages = async (sceneId: string) => {
    await api.clearSceneMessages(sceneId);
    if (activeSceneId === sceneId) {
      setMessages([]);
      setContextPreview(null);
    }
  };

  const handleDeleteCharacter = async (characterId: string) => {
    await api.deleteCharacter(characterId);
    const nextChars = characters.filter((c) => c.id !== characterId);
    setCharacters(nextChars);
    setScenes((prev) =>
      prev.map((sc) => ({
        ...sc,
        present_character_ids: sc.present_character_ids.filter((id) => id !== characterId),
      })),
    );
    syncStoryCounts(activeStoryId, nextChars, places);
  };

  const handlePromoteCharacter = async (characterId: string) => {
    const promoted = await api.promoteCharacter(characterId);
    const nextChars = characters.map((c) => (c.id === promoted.id ? promoted : c));
    setCharacters(nextChars);
    syncStoryCounts(activeStoryId, nextChars, places);
    showNotedToast(`Kept · ${promoted.name}`);
  };

  const handleDismissCharacter = async (characterId: string) => {
    await api.dismissCharacter(characterId);
    const nextChars = characters.filter((c) => c.id !== characterId);
    setCharacters(nextChars);
    setScenes((prev) =>
      prev.map((sc) => ({
        ...sc,
        present_character_ids: sc.present_character_ids.filter((id) => id !== characterId),
      })),
    );
    syncStoryCounts(activeStoryId, nextChars, places);
  };

  const handleDeletePlace = async (placeId: string) => {
    await api.deletePlace(placeId);
    const nextPlaces = places.filter((p) => p.id !== placeId);
    setPlaces(nextPlaces);
    setScenes((prev) =>
      prev.map((sc) => (sc.place_id === placeId ? { ...sc, place_id: null } : sc)),
    );
    syncStoryCounts(activeStoryId, characters, nextPlaces);
  };

  const handlePromotePlace = async (placeId: string) => {
    const promoted = await api.promotePlace(placeId);
    const nextPlaces = places.map((p) => (p.id === promoted.id ? promoted : p));
    setPlaces(nextPlaces);
    syncStoryCounts(activeStoryId, characters, nextPlaces);
    showNotedToast(`Kept · ${promoted.name}`);
  };

  const handleDismissPlace = async (placeId: string) => {
    await api.dismissPlace(placeId);
    const nextPlaces = places.filter((p) => p.id !== placeId);
    setPlaces(nextPlaces);
    setScenes((prev) =>
      prev.map((sc) => (sc.place_id === placeId ? { ...sc, place_id: null } : sc)),
    );
    syncStoryCounts(activeStoryId, characters, nextPlaces);
  };

  const handleDeleteLore = async (loreId: string) => {
    await api.deleteLore(loreId);
    setLore((prev) => prev.filter((l) => l.id !== loreId));
  };

  const handleArchiveWiped = async (resetSettings: boolean) => {
    setStories([]);
    setActiveStoryId(null);
    setScenes([]);
    setActiveSceneId(null);
    setCharacters([]);
    setPlaces([]);
    setLore([]);
    setMessages([]);
    setContextPreview(null);
    setDraft("");
    setErrorBanner(null);
    if (resetSettings) {
      const freshCfg = await api.getSettings();
      setSettingsData(freshCfg);
      setProvider(freshCfg.settings.default_provider || "ollama");
    }
  };

  const handleBranchesPruned = async () => {
    if (activeSceneId) {
      await refreshMessages(activeSceneId);
    }
  };

  const runEntityExtraction = useCallback(
    async (sceneId: string, fullScene: boolean) => {
      setIsScanningEntities(true);
      try {
        const res = await api.extractSceneEntities(sceneId, {
          provider,
          full_scene: fullScene,
        });
        setCharacters(res.characters);
        setPlaces(res.places);
        if (res.scene) {
          setScenes((prev) => prev.map((sc) => (sc.id === res.scene.id ? res.scene : sc)));
        }
        syncStoryCounts(activeStoryId, res.characters, res.places);
        if (res.summary_note) {
          showNotedToast(`Noted · ${res.summary_note}`);
        } else if (fullScene) {
          if (res.passing_added_count > 0) {
            showNotedToast(
              `Tucked ${res.passing_added_count} minor ${res.passing_added_count === 1 ? "sighting" : "sightings"} under In Passing (0 tokens).`,
            );
          } else {
            showNotedToast("Everything in this scene is already cataloged.");
          }
        }
      } catch {
        // Silent background fail when auto-extracting
      } finally {
        setIsScanningEntities(false);
      }
    },
    [provider, activeStoryId, syncStoryCounts, showNotedToast],
  );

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
            if (settingsData?.settings.auto_extract_entities !== "false") {
              void runEntityExtraction(activeSceneId, false);
            }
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
        setErrorBanner(err instanceof Error ? err.message : "Could not connect");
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
            if (settingsData?.settings.auto_extract_entities !== "false") {
              void runEntityExtraction(activeSceneId, false);
            }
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
        setErrorBanner(err instanceof Error ? err.message : "Could not rewrite passage");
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

  if (!backendReady) {
    return (
      <div className="h-full w-full rudy-atmosphere rudy-grain flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 animate-passage">
          <RudyMark size={76} />
          <div className="font-display text-3xl italic font-normal tracking-wide">rudy</div>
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
            onDeleteScene={handleDeleteScene}
            onEditCharacter={(item) => setCharModal({ open: true, item })}
            onDeleteCharacter={handleDeleteCharacter}
            onPromoteCharacter={handlePromoteCharacter}
            onDismissCharacter={handleDismissCharacter}
            onToggleCharacterInScene={handleToggleCharacterInScene}
            onEditPlace={(item) => setPlaceModal({ open: true, item })}
            onDeletePlace={handleDeletePlace}
            onPromotePlace={handlePromotePlace}
            onDismissPlace={handleDismissPlace}
            onSetScenePlace={(placeId) => handleUpdateScene({ place_id: placeId })}
            onEditLore={(item) => setLoreModal({ open: true, item })}
            onDeleteLore={handleDeleteLore}
            onScanScene={() => activeSceneId && void runEntityExtraction(activeSceneId, true)}
            isScanning={isScanningEntities}
          />
        )}

        <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
          {notedToast && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 animate-passage">
              <div
                className="px-3.5 py-1.5 rounded font-mono-meta text-[10px] tracking-[0.08em] polaroid-card"
                style={{
                  background: "var(--bg-surface-solid)",
                  borderColor: "var(--border-strong)",
                  color: "var(--ink-secondary)",
                  boxShadow: "var(--shadow-soft)",
                }}
              >
                {notedToast}
              </div>
            </div>
          )}
          {!activeStory ? (
            <div className="flex-1 flex items-center justify-center px-6">
              <div className="max-w-xs w-full flex flex-col items-center text-center space-y-6 animate-passage">
                <RudyMark size={172} />

                <div className="space-y-1">
                  <h1 className="font-display text-4xl italic font-normal tracking-wide">
                    rudy
                  </h1>
                  <p className="font-prose italic text-sm" style={{ color: "var(--ink-secondary)" }}>
                    A quiet place for stories that remember.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setStoryModalMode("new")}
                    className="flex items-center gap-1.5 px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary"
                  >
                    <Plus size={13} /> Begin a Story
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded text-xs cursor-pointer"
                    style={{
                      border: "1px solid var(--border-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Settings size={12} /> Settings
                  </button>
                </div>
              </div>
            </div>
          ) : !activeScene ? (
            <div className="flex-1 flex items-center justify-center px-6">
              <div className="max-w-xs text-center space-y-4">
                <p className="font-display text-2xl italic" style={{ color: "var(--ink-secondary)" }}>
                  No scenes in this notebook yet.
                </p>
                <button
                  type="button"
                  onClick={() => setNewSceneOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary"
                >
                  <Plus size={13} /> Open a Scene
                </button>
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
            messageCount={messages.length}
            onUpdateScene={handleUpdateScene}
            onClearSceneMessages={handleClearSceneMessages}
            onDeleteScene={handleDeleteScene}
            onRefreshPreview={refreshContextPreview}
          />
        )}
      </div>

      {/* MODALS */}
      {storyModalMode !== "closed" && (
        <StoryModal
          initial={storyModalMode === "edit" ? activeStory : null}
          onSave={handleSaveStory}
          onDelete={
            storyModalMode === "edit" && activeStory
              ? async () => {
                  await handleDeleteStory(activeStory.id);
                }
              : undefined
          }
          onClose={() => setStoryModalMode("closed")}
        />
      )}

      {charModal.open && activeStory && (
        <CharacterModal
          initial={charModal.item}
          onSave={async (data) => {
            if (charModal.item) {
              const updated = await api.updateCharacter(charModal.item.id, data);
              const nextChars = characters.map((c) => (c.id === updated.id ? updated : c));
              setCharacters(nextChars);
              syncStoryCounts(activeStoryId, nextChars, places);
            } else {
              const created = await api.createCharacter(activeStory.id, data);
              const nextChars = [...characters, created];
              setCharacters(nextChars);
              syncStoryCounts(activeStoryId, nextChars, places);
            }
          }}
          onDelete={
            charModal.item
              ? async () => {
                  await handleDeleteCharacter(charModal.item!.id);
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
              const nextPlaces = places.map((p) => (p.id === updated.id ? updated : p));
              setPlaces(nextPlaces);
              syncStoryCounts(activeStoryId, characters, nextPlaces);
            } else {
              const created = await api.createPlace(activeStory.id, data);
              const nextPlaces = [...places, created];
              setPlaces(nextPlaces);
              syncStoryCounts(activeStoryId, characters, nextPlaces);
            }
          }}
          onDelete={
            placeModal.item
              ? async () => {
                  await handleDeletePlace(placeModal.item!.id);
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
                  await handleDeleteLore(loreModal.item!.id);
                }
              : undefined
          }
          onClose={() => setLoreModal({ open: false, item: null })}
        />
      )}

      {newSceneOpen && activeStory && (
        <NewSceneModal
          places={canonPlaces}
          characters={canonCharacters}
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
          telemetry={telemetry}
          activeStory={activeStory}
          onUpdated={setSettingsData}
          onArchiveWiped={handleArchiveWiped}
          onBranchesPruned={handleBranchesPruned}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
