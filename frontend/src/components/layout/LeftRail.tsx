import { memo, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Feather,
  MapPin,
  Pin,
  Plus,
  ScanSearch,
  Trash2,
  User,
  X,
} from "lucide-react";
import type { Character, LoreEntry, Place, Scene, Story } from "../../types";

type RailTab = "scenes" | "cast" | "places" | "lore";

interface LeftRailProps {
  stories: Story[];
  activeStory: Story | null;
  scenes: Scene[];
  activeScene: Scene | null;
  characters: Character[];
  places: Place[];
  lore: LoreEntry[];
  onSelectStory: (storyId: string) => void;
  onNewStory: () => void;
  onDeleteStory: (storyId: string) => void;
  onSelectScene: (sceneId: string) => void;
  onNewScene: () => void;
  onDeleteScene: (sceneId: string) => void;
  onEditCharacter: (character: Character | null) => void;
  onDeleteCharacter: (characterId: string) => void;
  onPromoteCharacter: (characterId: string) => void;
  onDismissCharacter: (characterId: string) => void;
  onToggleCharacterInScene: (characterId: string) => void;
  onEditPlace: (place: Place | null) => void;
  onDeletePlace: (placeId: string) => void;
  onPromotePlace: (placeId: string) => void;
  onDismissPlace: (placeId: string) => void;
  onSetScenePlace: (placeId: string) => void;
  onEditLore: (entry: LoreEntry | null) => void;
  onDeleteLore: (loreId: string) => void;
  onScanScene: () => void;
  isScanning: boolean;
}

export const LeftRail = memo(function LeftRail({
  stories,
  activeStory,
  scenes,
  activeScene,
  characters,
  places,
  lore,
  onSelectStory,
  onNewStory,
  onDeleteStory,
  onSelectScene,
  onNewScene,
  onDeleteScene,
  onEditCharacter,
  onDeleteCharacter,
  onPromoteCharacter,
  onDismissCharacter,
  onToggleCharacterInScene,
  onEditPlace,
  onDeletePlace,
  onPromotePlace,
  onDismissPlace,
  onSetScenePlace,
  onEditLore,
  onDeleteLore,
  onScanScene,
  isScanning,
}: LeftRailProps) {
  const [tab, setTab] = useState<RailTab>("scenes");
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [passingCharsOpen, setPassingCharsOpen] = useState(false);
  const [passingPlacesOpen, setPassingPlacesOpen] = useState(false);

  const presentSet = useMemo(
    () => new Set(activeScene?.present_character_ids || []),
    [activeScene?.present_character_ids],
  );
  const canonCharacters = useMemo(
    () => characters.filter((c) => c.tier !== "passing"),
    [characters],
  );
  const passingCharacters = useMemo(
    () => characters.filter((c) => c.tier === "passing"),
    [characters],
  );
  const canonPlaces = useMemo(
    () => places.filter((p) => p.tier !== "passing"),
    [places],
  );
  const passingPlaces = useMemo(
    () => places.filter((p) => p.tier === "passing"),
    [places],
  );

  return (
    <aside
      className="w-[268px] shrink-0 h-full flex flex-col select-none z-10 animate-drawer-left"
      style={{
        borderRight: "1px solid var(--border-hairline)",
        background: "var(--bg-elevated)",
      }}
    >
      {/* Story Selector */}
      <div
        className="px-4 py-3.5"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span
            className="font-mono-meta text-[10px] uppercase tracking-[0.18em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Notebook
          </span>
          <button
            type="button"
            onClick={onNewStory}
            className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
            title="Begin a new story"
          >
            <Plus size={12} />
            <span>New</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setStoriesOpen((v) => !v)}
          className="w-full text-left flex items-center justify-between py-1.5 px-2.5 rounded polaroid-card cursor-pointer"
        >
          <span className="font-display text-lg italic leading-tight truncate">
            {activeStory ? activeStory.title : "Choose a story…"}
          </span>
          <BookOpen size={13} style={{ color: "var(--ink-muted)" }} className="shrink-0 ml-2" />
        </button>

        {storiesOpen && (
          <div
            className="mt-2 rounded overflow-hidden max-h-52 overflow-y-auto polaroid-card animate-passage"
            style={{ borderColor: "var(--border-strong)" }}
          >
            {stories.length === 0 ? (
              <div className="px-3 py-2.5 text-xs" style={{ color: "var(--ink-muted)" }}>
                No stories yet.
              </div>
            ) : (
              stories.map((s) => (
                <div
                  key={s.id}
                  className="group flex items-center justify-between px-3 py-2 text-xs transition-colors"
                  style={{
                    background: s.id === activeStory?.id ? "var(--bg-active)" : "transparent",
                    color: s.id === activeStory?.id ? "var(--ink-primary)" : "var(--ink-secondary)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStory(s.id);
                      setStoriesOpen(false);
                    }}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    <div className="font-display text-base italic truncate">{s.title}</div>
                    <div
                      className="font-mono-meta text-[10px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {s.scene_count ?? 0} scenes · {s.character_count ?? 0} cast
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (
                        window.confirm(
                          `Permanently delete "${s.title}" and all its scenes, passages, cast, and notes from the database?`,
                        )
                      ) {
                        onDeleteStory(s.id);
                        setStoriesOpen(false);
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer transition-opacity"
                    style={{ color: "var(--danger)" }}
                    title="Delete story permanently"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Quiet Section Tabs */}
      <div
        className="grid grid-cols-4 px-2 py-2 gap-1"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        {(
          [
            { id: "scenes", label: "Scenes", icon: Feather },
            { id: "cast", label: "Cast", icon: User },
            { id: "places", label: "Places", icon: MapPin },
            { id: "lore", label: "Notes", icon: Compass },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="flex flex-col items-center gap-1 py-1.5 rounded text-[10px] font-mono-meta uppercase tracking-wider transition-colors cursor-pointer"
              style={{
                background: active ? "var(--bg-active)" : "transparent",
                color: active ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              <Icon size={12} strokeWidth={1.5} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Polaroid Index Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
        {!activeStory ? (
          <div className="text-xs px-2 py-8 text-center" style={{ color: "var(--ink-muted)" }}>
            Open or create a story to begin.
          </div>
        ) : tab === "scenes" ? (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Frames ({scenes.length})
              </span>
              <button
                type="button"
                onClick={onNewScene}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                <Plus size={12} /> Scene
              </button>
            </div>
            {scenes.map((sc) => {
              const isSelected = sc.id === activeScene?.id;
              return (
                <div
                  key={sc.id}
                  className="group relative rounded polaroid-card transition-colors"
                  style={{
                    borderColor: isSelected ? "var(--border-accent)" : undefined,
                    background: isSelected ? "var(--bg-active)" : undefined,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectScene(sc.id)}
                    className="w-full text-left px-3 py-2.5 pr-8 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="font-mono-meta text-[10px] tracking-[0.14em]"
                        style={{ color: isSelected ? "var(--ink-primary)" : "var(--ink-muted)" }}
                      >
                        {String(sc.scene_number).padStart(2, "0")}
                      </span>
                      {sc.status === "committed" && (
                        <span
                          className="font-mono-meta text-[9px] uppercase tracking-wider"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          archived
                        </span>
                      )}
                    </div>
                    <div
                      className="font-display text-[1.05rem] italic mt-0.5 truncate"
                      style={{ color: isSelected ? "var(--ink-primary)" : "var(--ink-secondary)" }}
                    >
                      {sc.title}
                    </div>
                    {sc.time_atmosphere && (
                      <div className="text-[11px] mt-0.5 truncate" style={{ color: "var(--ink-muted)" }}>
                        {sc.time_atmosphere}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (
                        window.confirm(
                          `Permanently delete scene "${sc.title}" and all its passages from the database?`,
                        )
                      ) {
                        onDeleteScene(sc.id);
                      }
                    }}
                    title="Delete scene"
                    className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 p-1 rounded cursor-pointer transition-opacity"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              );
            })}
          </>
        ) : tab === "cast" ? (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Characters ({canonCharacters.length})
              </span>
              <div className="flex items-center gap-2.5">
                {activeScene && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onScanScene}
                    title="Scan current scene for characters & places"
                    className="flex items-center gap-1 text-[11px] cursor-pointer disabled:opacity-40"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <ScanSearch size={11} className={isScanning ? "animate-pulse" : ""} />
                    <span>{isScanning ? "Scanning…" : "Scan"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditCharacter(null)}
                  className="flex items-center gap-1 text-[11px] cursor-pointer"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <Plus size={12} /> Add
                </button>
              </div>
            </div>

            {canonCharacters.length === 0 ? (
              <p className="text-xs px-1 py-4 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Important people appear here automatically as your story unfolds.
              </p>
            ) : (
              canonCharacters.map((ch) => {
                const inScene = presentSet.has(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="group p-2.5 rounded polaroid-card"
                    style={{
                      borderColor: inScene ? "var(--border-accent)" : undefined,
                    }}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditCharacter(ch)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="font-display text-lg italic leading-snug truncate">
                          {ch.name}
                        </div>
                        <div
                          className="font-mono-meta text-[9px] uppercase tracking-[0.14em]"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {ch.role}
                          {ch.always_include ? " · pinned" : ""}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {activeScene && (
                          <button
                            type="button"
                            onClick={() => onToggleCharacterInScene(ch.id)}
                            title={inScene ? "Remove from scene" : "Bring into scene"}
                            className="px-2 py-0.5 rounded text-[9px] font-mono-meta uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                            style={{
                              background: inScene ? "var(--ink-primary)" : "transparent",
                              color: inScene ? "var(--bg-canvas)" : "var(--ink-muted)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            {inScene && <Check size={9} />}
                            <span>{inScene ? "Here" : "Stage"}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Permanently delete character "${ch.name}"?`)) {
                              onDeleteCharacter(ch.id);
                            }
                          }}
                          title="Delete character"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer transition-opacity"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                    {(ch.dynamic_state || ch.relationships) && (
                      <div
                        className="mt-2 pt-2 space-y-1"
                        style={{ borderTop: "1px solid var(--border-hairline)" }}
                      >
                        {ch.dynamic_state && (
                          <p
                            className="text-[11px] line-clamp-2 leading-relaxed"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            {ch.dynamic_state}
                          </p>
                        )}
                        {ch.relationships && (
                          <p
                            className="text-[10.5px] line-clamp-1 leading-snug"
                            style={{ color: "var(--ink-muted)" }}
                            title={ch.relationships}
                          >
                            <span className="font-mono-meta text-[9px] uppercase tracking-[0.12em] mr-1.5">
                              Ties
                            </span>
                            {ch.relationships}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Quiet In Passing Tray (0 prompt tokens) */}
            {passingCharacters.length > 0 && (
              <div
                className="pt-2.5 mt-2"
                style={{ borderTop: "1px solid var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setPassingCharsOpen((v) => !v)}
                  className="w-full flex items-center justify-between px-1 py-1 cursor-pointer"
                  title="Minor figures seen once — kept out of AI memory (0 tokens) unless they return or you keep them"
                >
                  <span
                    className="flex items-center gap-1.5 font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {passingCharsOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span>In Passing · {passingCharacters.length}</span>
                  </span>
                  <span className="font-mono-meta text-[9px]" style={{ color: "var(--ink-muted)" }}>
                    0 tok
                  </span>
                </button>

                {passingCharsOpen && (
                  <div className="mt-2 space-y-1.5">
                    {passingCharacters.map((ch) => (
                      <div
                        key={ch.id}
                        className="px-2.5 py-2 rounded"
                        style={{
                          background: "var(--bg-canvas)",
                          border: "1px dashed var(--border-hairline)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onEditCharacter(ch)}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                            title="Inspect & promote to canon"
                          >
                            <div
                              className="font-display text-[15px] italic leading-tight truncate"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {ch.name}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPromoteCharacter(ch.id)}
                              title="Keep in main Cast & memory"
                              className="px-1.5 py-0.5 rounded font-mono-meta text-[9px] uppercase tracking-wider cursor-pointer"
                              style={{
                                border: "1px solid var(--border-strong)",
                                color: "var(--ink-primary)",
                              }}
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              onClick={() => onDismissCharacter(ch.id)}
                              title="Ignore permanently"
                              className="p-1 rounded cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        </div>
                        {(ch.static_core || ch.dynamic_state) && (
                          <p
                            className="text-[10px] mt-1 line-clamp-1"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {ch.static_core || ch.dynamic_state}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        ) : tab === "places" ? (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Places ({canonPlaces.length})
              </span>
              <div className="flex items-center gap-2.5">
                {activeScene && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onScanScene}
                    title="Scan current scene for characters & places"
                    className="flex items-center gap-1 text-[11px] cursor-pointer disabled:opacity-40"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <ScanSearch size={11} className={isScanning ? "animate-pulse" : ""} />
                    <span>{isScanning ? "Scanning…" : "Scan"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditPlace(null)}
                  className="flex items-center gap-1 text-[11px] cursor-pointer"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <Plus size={12} /> Add
                </button>
              </div>
            </div>

            {canonPlaces.length === 0 ? (
              <p className="text-xs px-1 py-4 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Active rooms, train platforms, and diners appear here as scenes unfold.
              </p>
            ) : (
              canonPlaces.map((pl) => {
                const isHere = activeScene?.place_id === pl.id;
                return (
                  <div
                    key={pl.id}
                    className="group p-2.5 rounded polaroid-card"
                    style={{
                      borderColor: isHere ? "var(--border-accent)" : undefined,
                    }}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditPlace(pl)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="font-display text-lg italic leading-snug truncate">
                          {pl.name}
                        </div>
                        {pl.atmosphere && (
                          <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
                            {pl.atmosphere}
                          </div>
                        )}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {activeScene && (
                          <button
                            type="button"
                            onClick={() => onSetScenePlace(pl.id)}
                            className="px-2 py-0.5 rounded text-[9px] font-mono-meta uppercase tracking-wider cursor-pointer"
                            style={{
                              background: isHere ? "var(--ink-primary)" : "transparent",
                              color: isHere ? "var(--bg-canvas)" : "var(--ink-muted)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            {isHere ? "Here" : "Set"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Permanently delete place "${pl.name}"?`)) {
                              onDeletePlace(pl.id);
                            }
                          }}
                          title="Delete place"
                          className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer transition-opacity"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {/* Quiet Mentioned Places Tray (0 prompt tokens) */}
            {passingPlaces.length > 0 && (
              <div
                className="pt-2.5 mt-2"
                style={{ borderTop: "1px solid var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setPassingPlacesOpen((v) => !v)}
                  className="w-full flex items-center justify-between px-1 py-1 cursor-pointer"
                  title="Places only mentioned in conversation — kept out of AI memory (0 tokens) until you visit or keep them"
                >
                  <span
                    className="flex items-center gap-1.5 font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {passingPlacesOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span>In Passing · {passingPlaces.length}</span>
                  </span>
                  <span className="font-mono-meta text-[9px]" style={{ color: "var(--ink-muted)" }}>
                    0 tok
                  </span>
                </button>

                {passingPlacesOpen && (
                  <div className="mt-2 space-y-1.5">
                    {passingPlaces.map((pl) => (
                      <div
                        key={pl.id}
                        className="px-2.5 py-2 rounded"
                        style={{
                          background: "var(--bg-canvas)",
                          border: "1px dashed var(--border-hairline)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onEditPlace(pl)}
                            className="text-left flex-1 min-w-0 cursor-pointer"
                            title="Inspect & promote to canon"
                          >
                            <div
                              className="font-display text-[15px] italic leading-tight truncate"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {pl.name}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPromotePlace(pl.id)}
                              title="Keep in main Places & memory"
                              className="px-1.5 py-0.5 rounded font-mono-meta text-[9px] uppercase tracking-wider cursor-pointer"
                              style={{
                                border: "1px solid var(--border-strong)",
                                color: "var(--ink-primary)",
                              }}
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              onClick={() => onDismissPlace(pl.id)}
                              title="Ignore permanently"
                              className="p-1 rounded cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        </div>
                        {(pl.atmosphere || pl.description) && (
                          <p
                            className="text-[10px] mt-1 line-clamp-1"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {pl.atmosphere || pl.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                World Notes ({lore.length})
              </span>
              <button
                type="button"
                onClick={() => onEditLore(null)}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                <Plus size={12} /> Add
              </button>
            </div>
            {lore.length === 0 ? (
              <p className="text-xs px-1 py-5 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Keep promises, objects, rules, and past events here so the story never forgets them.
              </p>
            ) : (
              lore.map((entry) => (
                <div key={entry.id} className="group relative rounded polaroid-card">
                  <button
                    type="button"
                    onClick={() => onEditLore(entry)}
                    className="w-full text-left p-2.5 pr-8 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-base italic truncate">{entry.title}</span>
                      {entry.pinned && (
                        <Pin size={10} style={{ color: "var(--ink-secondary)" }} className="shrink-0" />
                      )}
                    </div>
                    <div
                      className="flex items-center gap-2 mt-1 font-mono-meta text-[9px] uppercase tracking-wider"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <span>{entry.status}</span>
                      <span>·</span>
                      <span>{entry.category}</span>
                    </div>
                    {entry.content && (
                      <p
                        className="text-[11px] mt-1.5 line-clamp-2 leading-relaxed"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {entry.content}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`Permanently delete note "${entry.title}"?`)) {
                        onDeleteLore(entry.id);
                      }
                    }}
                    title="Delete world note"
                    className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 p-1 rounded cursor-pointer transition-opacity"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </aside>
  );
});
