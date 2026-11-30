import { useState } from "react";
import {
  BookOpen,
  Check,
  Compass,
  Feather,
  MapPin,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import type { Character, LoreEntry, Place, Scene, Story } from "../types";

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
  onEditCharacter: (character: Character | null) => void;
  onToggleCharacterInScene: (characterId: string) => void;
  onEditPlace: (place: Place | null) => void;
  onSetScenePlace: (placeId: string) => void;
  onEditLore: (entry: LoreEntry | null) => void;
}

export function LeftRail({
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
  onEditCharacter,
  onToggleCharacterInScene,
  onEditPlace,
  onSetScenePlace,
  onEditLore,
}: LeftRailProps) {
  const [tab, setTab] = useState<RailTab>("scenes");
  const [storiesOpen, setStoriesOpen] = useState(false);

  const presentSet = new Set(activeScene?.present_character_ids || []);

  return (
    <aside
      className="w-[272px] shrink-0 h-full flex flex-col select-none z-10"
      style={{
        borderRight: "1px solid var(--border-hairline)",
        background: "var(--bg-elevated)",
      }}
    >
      {/* Story Selector Header */}
      <div
        className="px-4 py-3.5"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span
            className="font-mono-meta text-[10px] uppercase tracking-[0.18em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Universe
          </span>
          <button
            type="button"
            onClick={onNewStory}
            className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded transition-colors cursor-pointer"
            style={{ color: "var(--accent)" }}
            title="Create new story universe"
          >
            <Plus size={12} />
            <span>New</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setStoriesOpen((v) => !v)}
          className="w-full text-left flex items-center justify-between py-1.5 px-2.5 rounded-md transition-colors cursor-pointer"
          style={{
            background: "var(--bg-hover)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          <span className="font-display text-lg leading-tight truncate">
            {activeStory ? activeStory.title : "Select a story…"}
          </span>
          <BookOpen size={14} style={{ color: "var(--ink-muted)" }} className="shrink-0 ml-2" />
        </button>

        {storiesOpen && (
          <div
            className="mt-2 rounded-md overflow-hidden max-h-52 overflow-y-auto"
            style={{
              background: "var(--bg-surface-solid)",
              border: "1px solid var(--border-strong)",
            }}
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
                    <div className="font-medium truncate">{s.title}</div>
                    <div
                      className="font-mono-meta text-[10px] mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {s.scene_count ?? 0} scenes · {s.character_count ?? 0} cast
                    </div>
                  </button>
                  {stories.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`Delete "${s.title}" and all its scenes?`)) {
                          onDeleteStory(s.id);
                        }
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded cursor-pointer"
                      style={{ color: "var(--danger)" }}
                      title="Delete story"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div
        className="grid grid-cols-4 px-2 py-2 gap-1"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        {(
          [
            { id: "scenes", label: "Scenes", icon: Feather },
            { id: "cast", label: "Cast", icon: User },
            { id: "places", label: "Places", icon: MapPin },
            { id: "lore", label: "Lore", icon: Compass },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="flex flex-col items-center gap-1 py-1.5 rounded-md text-[10px] font-mono-meta uppercase tracking-wider transition-colors cursor-pointer"
              style={{
                background: active ? "var(--bg-active)" : "transparent",
                color: active ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              <Icon size={13} strokeWidth={1.6} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {!activeStory ? (
          <div className="text-xs px-2 py-6 text-center" style={{ color: "var(--ink-muted)" }}>
            Create a story universe to begin.
          </div>
        ) : tab === "scenes" ? (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Timeline ({scenes.length})
              </span>
              <button
                type="button"
                onClick={onNewScene}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                <Plus size={12} /> Scene
              </button>
            </div>
            {scenes.map((sc) => {
              const isSelected = sc.id === activeScene?.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onSelectScene(sc.id)}
                  className="w-full text-left px-3 py-2.5 rounded-md transition-colors cursor-pointer"
                  style={{
                    background: isSelected ? "var(--bg-active)" : "transparent",
                    border: isSelected
                      ? "1px solid var(--border-accent)"
                      : "1px solid transparent",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono-meta text-[10px] uppercase tracking-[0.14em]"
                      style={{ color: isSelected ? "var(--accent)" : "var(--ink-muted)" }}
                    >
                      SC {String(sc.scene_number).padStart(2, "0")}
                    </span>
                    <span
                      className="font-mono-meta text-[9px] uppercase tracking-wider"
                      style={{
                        color: sc.status === "committed" ? "var(--success)" : "var(--ink-muted)",
                      }}
                    >
                      {sc.status === "committed" ? "archived" : "live"}
                    </span>
                  </div>
                  <div
                    className="text-sm mt-0.5 truncate"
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
                Characters ({characters.length})
              </span>
              <button
                type="button"
                onClick={() => onEditCharacter(null)}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                <Plus size={12} /> Add
              </button>
            </div>
            {characters.length === 0 ? (
              <p className="text-xs px-1 py-4 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Add characters with a permanent Core and evolving State. Toggle who is in the room per scene.
              </p>
            ) : (
              characters.map((ch) => {
                const inScene = presentSet.has(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="px-3 py-2.5 rounded-md transition-colors"
                    style={{
                      background: inScene ? "var(--bg-active)" : "var(--bg-hover)",
                      border: inScene
                        ? "1px solid var(--border-accent)"
                        : "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onEditCharacter(ch)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-medium truncate">{ch.name}</div>
                        <div
                          className="font-mono-meta text-[10px] uppercase tracking-wider mt-0.5"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {ch.role}
                          {ch.always_include ? " · pinned" : ""}
                        </div>
                      </button>
                      {activeScene && (
                        <button
                          type="button"
                          onClick={() => onToggleCharacterInScene(ch.id)}
                          title={inScene ? "Remove from active scene" : "Bring into active scene"}
                          className="px-2 py-1 rounded text-[10px] font-mono-meta uppercase tracking-wider flex items-center gap-1 cursor-pointer shrink-0"
                          style={{
                            background: inScene ? "var(--accent-soft)" : "transparent",
                            color: inScene ? "var(--accent)" : "var(--ink-muted)",
                            border: "1px solid var(--border-hairline)",
                          }}
                        >
                          {inScene && <Check size={10} />}
                          <span>{inScene ? "Here" : "Stage"}</span>
                        </button>
                      )}
                    </div>
                    {ch.dynamic_state && (
                      <p
                        className="text-[11px] mt-1.5 line-clamp-2 leading-relaxed"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {ch.dynamic_state}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </>
        ) : tab === "places" ? (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Places ({places.length})
              </span>
              <button
                type="button"
                onClick={() => onEditPlace(null)}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                <Plus size={12} /> Add
              </button>
            </div>
            {places.length === 0 ? (
              <p className="text-xs px-1 py-4 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Create rooms, streets, cities, or taverns so Rudy anchors every scene in sensory reality.
              </p>
            ) : (
              places.map((pl) => {
                const isHere = activeScene?.place_id === pl.id;
                return (
                  <div
                    key={pl.id}
                    className="px-3 py-2.5 rounded-md"
                    style={{
                      background: isHere ? "var(--bg-active)" : "var(--bg-hover)",
                      border: isHere
                        ? "1px solid var(--border-accent)"
                        : "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onEditPlace(pl)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-medium truncate">{pl.name}</div>
                        {pl.atmosphere && (
                          <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--ink-muted)" }}>
                            {pl.atmosphere}
                          </div>
                        )}
                      </button>
                      {activeScene && (
                        <button
                          type="button"
                          onClick={() => onSetScenePlace(pl.id)}
                          className="px-2 py-1 rounded text-[10px] font-mono-meta uppercase tracking-wider cursor-pointer shrink-0"
                          style={{
                            color: isHere ? "var(--accent)" : "var(--ink-muted)",
                            border: "1px solid var(--border-hairline)",
                          }}
                        >
                          {isHere ? "Active" : "Set"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-1 mb-1">
              <span
                className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                World & Canon ({lore.length})
              </span>
              <button
                type="button"
                onClick={() => onEditLore(null)}
                className="flex items-center gap-1 text-[11px] cursor-pointer"
                style={{ color: "var(--accent)" }}
              >
                <Plus size={12} /> Add
              </button>
            </div>
            {lore.length === 0 ? (
              <p className="text-xs px-1 py-4 leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Add canonical facts, items, promises, or world rules with trigger keywords—or approve them automatically when committing a scene.
              </p>
            ) : (
              lore.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditLore(entry)}
                  className="w-full text-left px-3 py-2.5 rounded-md transition-colors cursor-pointer"
                  style={{
                    background: "var(--bg-hover)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-sm font-medium truncate">{entry.title}</span>
                    {entry.pinned && (
                      <Pin size={11} style={{ color: "var(--accent)" }} className="shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span
                      className="font-mono-meta text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded"
                      style={{
                        background:
                          entry.status === "canonical" ? "var(--accent-soft)" : "var(--mist-soft)",
                        color: entry.status === "canonical" ? "var(--accent)" : "var(--mist)",
                      }}
                    >
                      {entry.status}
                    </span>
                    <span className="font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                      {entry.category}
                    </span>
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
              ))
            )}
          </>
        )}
      </div>

      {/* Subtle footer signature */}
      <div
        className="px-4 py-2.5 flex items-center justify-between font-mono-meta text-[10px]"
        style={{
          borderTop: "1px solid var(--border-hairline)",
          color: "var(--ink-muted)",
        }}
      >
        <span className="flex items-center gap-1.5">
          <Sparkles size={11} style={{ color: "var(--accent)" }} />
          LOCAL-FIRST ENGINE
        </span>
        <span>SQLITE · FTS5</span>
      </div>
    </aside>
  );
}
