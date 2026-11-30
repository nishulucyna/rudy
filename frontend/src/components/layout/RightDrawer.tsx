import { useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import type { Character, ContextPreview, Place, Scene } from "../../types";

interface RightDrawerProps {
  scene: Scene | null;
  characters: Character[];
  places: Place[];
  contextPreview: ContextPreview | null;
  onUpdateScene: (patch: Partial<Scene>) => Promise<void>;
  onRefreshPreview: () => void;
}

export function RightDrawer({
  scene,
  characters,
  places,
  contextPreview,
  onUpdateScene,
  onRefreshPreview,
}: RightDrawerProps) {
  const [section, setSection] = useState<"stage" | "memory">("stage");
  const [expandedBucket, setExpandedBucket] = useState<string | null>(null);
  const [showRawSystem, setShowRawSystem] = useState(false);

  const presentSet = new Set(scene?.present_character_ids || []);

  const toggleCharacter = (id: string) => {
    if (!scene) return;
    const next = presentSet.has(id)
      ? scene.present_character_ids.filter((x) => x !== id)
      : [...scene.present_character_ids, id];
    onUpdateScene({ present_character_ids: next });
  };

  return (
    <aside
      className="w-[312px] shrink-0 h-full flex flex-col z-10"
      style={{
        borderLeft: "1px solid var(--border-hairline)",
        background: "var(--bg-elevated)",
      }}
    >
      {/* Quiet Tabs */}
      <div
        className="grid grid-cols-2 px-3 py-2.5 gap-1.5"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        <button
          type="button"
          onClick={() => setSection("stage")}
          className="py-1.5 rounded font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer"
          style={{
            background: section === "stage" ? "var(--bg-active)" : "transparent",
            color: section === "stage" ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          Scene Stage
        </button>

        <button
          type="button"
          onClick={() => {
            setSection("memory");
            onRefreshPreview();
          }}
          className="py-1.5 rounded font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer"
          style={{
            background: section === "memory" ? "var(--bg-active)" : "transparent",
            color: section === "memory" ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
        >
          In Context
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {!scene ? (
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Select a scene to edit its setting and cast.
          </p>
        ) : section === "stage" ? (
          <>
            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Title
              </label>
              <input
                type="text"
                defaultValue={scene.title}
                key={`title-${scene.id}-${scene.title}`}
                onBlur={(e) => {
                  const val = e.target.value.trim();
                  if (val && val !== scene.title) onUpdateScene({ title: val });
                }}
                className="w-full px-3 py-2 rounded text-xs focus:outline-none polaroid-card"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Location
              </label>
              <select
                value={scene.place_id || ""}
                onChange={(e) => onUpdateScene({ place_id: e.target.value || null })}
                className="w-full px-3 py-2 rounded text-xs focus:outline-none cursor-pointer polaroid-card"
              >
                <option value="">Unset</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Time & Atmosphere
              </label>
              <input
                type="text"
                defaultValue={scene.time_atmosphere}
                key={`atmo-${scene.id}-${scene.time_atmosphere}`}
                placeholder="e.g. 2:14 AM · Rain on glass"
                onBlur={(e) => {
                  if (e.target.value !== scene.time_atmosphere) {
                    onUpdateScene({ time_atmosphere: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded text-xs focus:outline-none polaroid-card"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Present in Room
                </span>
                <span className="font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                  {scene.present_character_ids.length}
                </span>
              </div>
              {characters.length === 0 ? (
                <p className="text-xs leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                  Add characters on the left to mark who is here.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {characters.map((c) => {
                    const active = presentSet.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCharacter(c.id)}
                        className="px-2.5 py-1 rounded text-xs transition-colors cursor-pointer"
                        style={{
                          background: active ? "var(--ink-primary)" : "var(--bg-polaroid)",
                          color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
                          border: "1px solid var(--border-hairline)",
                        }}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Unspoken Tension
              </label>
              <textarea
                rows={3}
                defaultValue={scene.tension_note}
                key={`tension-${scene.id}-${scene.tension_note}`}
                placeholder="What lingers beneath the surface…"
                onBlur={(e) => {
                  if (e.target.value !== scene.tension_note) {
                    onUpdateScene({ tension_note: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none resize-none polaroid-card"
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Scene Summary
              </label>
              <textarea
                rows={4}
                defaultValue={scene.summary}
                key={`summary-${scene.id}-${scene.summary}`}
                placeholder="Drafted when archiving a scene, or write directly…"
                onBlur={(e) => {
                  if (e.target.value !== scene.summary) {
                    onUpdateScene({ summary: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none resize-y polaroid-card"
              />
            </div>
          </>
        ) : (
          /* Quiet Monochrome Context Window View */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div
                  className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Active Memory Window
                </div>
                {contextPreview && (
                  <div className="font-mono-meta text-xs mt-0.5" style={{ color: "var(--ink-secondary)" }}>
                    {contextPreview.used_tokens.toLocaleString()} /{" "}
                    {contextPreview.total_budget.toLocaleString()} tokens
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onRefreshPreview}
                className="p-1.5 rounded cursor-pointer polaroid-card"
                style={{ color: "var(--ink-secondary)" }}
                title="Refresh"
              >
                <RefreshCw size={12} />
              </button>
            </div>

            {contextPreview && (
              <>
                <div
                  className="h-1 w-full rounded-full overflow-hidden"
                  style={{ background: "var(--bg-hover)" }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((contextPreview.used_tokens / Math.max(1, contextPreview.total_budget)) * 100),
                      )}%`,
                      background: "var(--ink-secondary)",
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  {contextPreview.buckets.map((b) => {
                    const isOpen = expandedBucket === b.key;
                    return (
                      <div key={b.key} className="rounded overflow-hidden polaroid-card">
                        <button
                          type="button"
                          onClick={() => setExpandedBucket(isOpen ? null : b.key)}
                          className="w-full px-3 py-2 flex items-center justify-between text-left cursor-pointer"
                        >
                          <span className="text-xs truncate">{b.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                            <span>{b.tokens}</span>
                            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                          </div>
                        </button>

                        {b.items.length > 0 && !isOpen && (
                          <div className="px-3 pb-2 flex flex-wrap gap-1">
                            {b.items.slice(0, 4).map((it, idx) => (
                              <span
                                key={idx}
                                className="font-mono-meta text-[9px] px-1.5 py-0.5 rounded"
                                style={{
                                  background: "var(--bg-hover)",
                                  color: "var(--ink-muted)",
                                }}
                              >
                                {it}
                              </span>
                            ))}
                          </div>
                        )}

                        {isOpen && (
                          <div
                            className="px-3 py-2.5 text-[11px] font-mono-meta whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto"
                            style={{
                              borderTop: "1px solid var(--border-hairline)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {b.content || "(empty — space given to recent dialogue)"}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRawSystem((v) => !v)}
                    className="text-[11px] font-mono-meta underline decoration-dotted underline-offset-4 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {showRawSystem ? "Hide full prompt" : "View full prompt"}
                  </button>
                  {showRawSystem && (
                    <pre
                      className="mt-2 p-3 rounded text-[10px] font-mono-meta whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto polaroid-card"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {contextPreview.system_prompt}
                    </pre>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
