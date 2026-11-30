import { useState } from "react";
import { ChevronDown, ChevronRight, Cpu, Eye, Layers, RefreshCw } from "lucide-react";
import type {
  Character,
  ContextPreview,
  Place,
  Scene,
  SystemTelemetry,
} from "../types";

interface RightDrawerProps {
  scene: Scene | null;
  characters: Character[];
  places: Place[];
  contextPreview: ContextPreview | null;
  telemetry: SystemTelemetry | null;
  onUpdateScene: (patch: Partial<Scene>) => Promise<void>;
  onRefreshPreview: () => void;
}

const BUCKET_COLORS: Record<string, string> = {
  voice_and_rules: "#c8a575",
  active_scene: "#9ca9b8",
  active_cast: "#b68c6e",
  triggered_lore: "#86a789",
  scene_summaries: "#8c82a8",
  recent_turns: "#d6cec2",
};

export function RightDrawer({
  scene,
  characters,
  places,
  contextPreview,
  telemetry,
  onUpdateScene,
  onRefreshPreview,
}: RightDrawerProps) {
  const [section, setSection] = useState<"stage" | "inspector">("stage");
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
      className="w-[328px] shrink-0 h-full flex flex-col z-10"
      style={{
        borderLeft: "1px solid var(--border-hairline)",
        background: "var(--bg-elevated)",
      }}
    >
      {/* Top Tabs */}
      <div
        className="grid grid-cols-2 px-3 py-2.5 gap-1.5"
        style={{ borderBottom: "1px solid var(--border-hairline)" }}
      >
        <button
          type="button"
          onClick={() => setSection("stage")}
          className="flex items-center justify-center gap-1.5 py-1.5 rounded-md font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer"
          style={{
            background: section === "stage" ? "var(--bg-active)" : "transparent",
            color: section === "stage" ? "var(--accent)" : "var(--ink-muted)",
          }}
        >
          <Layers size={12} />
          <span>Scene Stage</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection("inspector");
            onRefreshPreview();
          }}
          className="flex items-center justify-center gap-1.5 py-1.5 rounded-md font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer"
          style={{
            background: section === "inspector" ? "var(--bg-active)" : "transparent",
            color: section === "inspector" ? "var(--accent)" : "var(--ink-muted)",
          }}
        >
          <Eye size={12} />
          <span>Prompt Inspector</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {!scene ? (
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Select or create a scene to manage stage context.
          </p>
        ) : section === "stage" ? (
          <>
            {/* Scene Title */}
            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Scene Title
              </label>
              <input
                type="text"
                defaultValue={scene.title}
                key={`title-${scene.id}-${scene.title}`}
                onBlur={(e) => {
                  const val = e.target.value.trim();
                  if (val && val !== scene.title) onUpdateScene({ title: val });
                }}
                className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
                style={{
                  background: "var(--bg-surface-solid)",
                  border: "1px solid var(--border-hairline)",
                }}
              />
            </div>

            {/* Active Place */}
            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Current Location
              </label>
              <select
                value={scene.place_id || ""}
                onChange={(e) => onUpdateScene({ place_id: e.target.value || null })}
                className="w-full px-3 py-2 rounded-md text-xs focus:outline-none cursor-pointer"
                style={{
                  background: "var(--bg-surface-solid)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <option value="">Unset location</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Time & Atmosphere */}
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
                placeholder="e.g. 2:14 AM · Rain against kitchen glass"
                onBlur={(e) => {
                  if (e.target.value !== scene.time_atmosphere) {
                    onUpdateScene({ time_atmosphere: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
                style={{
                  background: "var(--bg-surface-solid)",
                  border: "1px solid var(--border-hairline)",
                }}
              />
            </div>

            {/* Who Is Physically Present */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span
                  className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Present in Room
                </span>
                <span className="font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                  {scene.present_character_ids.length} active
                </span>
              </div>
              {characters.length === 0 ? (
                <p className="text-xs leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                  Add characters in the left rail to stage who is physically present here.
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
                        className="px-2.5 py-1 rounded-full text-xs transition-colors cursor-pointer"
                        style={{
                          background: active ? "var(--accent-soft)" : "var(--bg-hover)",
                          color: active ? "var(--accent)" : "var(--ink-secondary)",
                          border: active
                            ? "1px solid var(--border-accent)"
                            : "1px solid var(--border-hairline)",
                        }}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Immediate Tension / Focus */}
            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Scene Tension / Unspoken Thread
              </label>
              <textarea
                rows={3}
                defaultValue={scene.tension_note}
                key={`tension-${scene.id}-${scene.tension_note}`}
                placeholder="What lingers beneath the surface in this scene…"
                onBlur={(e) => {
                  if (e.target.value !== scene.tension_note) {
                    onUpdateScene({ tension_note: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none resize-none"
                style={{
                  background: "var(--bg-surface-solid)",
                  border: "1px solid var(--border-hairline)",
                }}
              />
            </div>

            {/* Scene Summary */}
            <div className="space-y-1.5">
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Archived Scene Summary
              </label>
              <textarea
                rows={4}
                defaultValue={scene.summary}
                key={`summary-${scene.id}-${scene.summary}`}
                placeholder="Auto-drafted when you click Commit Scene, or write manually…"
                onBlur={(e) => {
                  if (e.target.value !== scene.summary) {
                    onUpdateScene({ summary: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none resize-y"
                style={{
                  background: "var(--bg-surface-solid)",
                  border: "1px solid var(--border-hairline)",
                }}
              />
            </div>
          </>
        ) : (
          /* PROMPT & TOKEN INSPECTOR */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div
                  className="font-mono-meta text-[10px] uppercase tracking-[0.16em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Compiled Context
                </div>
                {contextPreview && (
                  <div className="font-mono-meta text-xs mt-0.5">
                    {contextPreview.used_tokens.toLocaleString()} /{" "}
                    {contextPreview.total_budget.toLocaleString()} tokens
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onRefreshPreview}
                className="p-1.5 rounded-md cursor-pointer"
                style={{
                  color: "var(--ink-secondary)",
                  border: "1px solid var(--border-hairline)",
                }}
                title="Refresh compiled prompt"
              >
                <RefreshCw size={12} />
              </button>
            </div>

            {/* Hairline 6-segment Budget Bar */}
            {contextPreview && (
              <>
                <div
                  className="h-2 w-full rounded-full overflow-hidden flex"
                  style={{ background: "var(--bg-hover)" }}
                >
                  {contextPreview.buckets.map((b) => {
                    const pct = Math.max(
                      0,
                      (b.tokens / Math.max(1, contextPreview.total_budget)) * 100,
                    );
                    if (pct < 0.3) return null;
                    return (
                      <div
                        key={b.key}
                        style={{
                          width: `${pct}%`,
                          background: BUCKET_COLORS[b.key] || "var(--accent)",
                        }}
                        title={`${b.label}: ${b.tokens} tok`}
                      />
                    );
                  })}
                </div>

                {/* Bucket Breakdown */}
                <div className="space-y-1.5">
                  {contextPreview.buckets.map((b) => {
                    const isOpen = expandedBucket === b.key;
                    return (
                      <div
                        key={b.key}
                        className="rounded-md overflow-hidden"
                        style={{
                          background: "var(--bg-surface-solid)",
                          border: "1px solid var(--border-hairline)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedBucket(isOpen ? null : b.key)}
                          className="w-full px-3 py-2 flex items-center justify-between text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: BUCKET_COLORS[b.key] || "var(--accent)" }}
                            />
                            <span className="text-xs truncate">{b.label}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono-meta text-[10px]">
                            <span style={{ color: "var(--ink-muted)" }}>{b.tokens}</span>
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
                            {b.content || "(empty — reclaimed for recent dialogue)"}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Raw Compiled System Prompt toggle */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRawSystem((v) => !v)}
                    className="text-[11px] font-mono-meta underline decoration-dotted underline-offset-4 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {showRawSystem ? "Hide raw system prompt" : "Inspect full system prompt"}
                  </button>
                  {showRawSystem && (
                    <pre
                      className="mt-2 p-3 rounded-md text-[10px] font-mono-meta whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto"
                      style={{
                        background: "var(--bg-surface-solid)",
                        border: "1px solid var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }}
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

      {/* Live RTX 4070 & RAM Telemetry Footer */}
      {telemetry && (
        <div
          className="px-4 py-3 space-y-1.5 font-mono-meta text-[10px]"
          style={{
            borderTop: "1px solid var(--border-hairline)",
            color: "var(--ink-muted)",
          }}
        >
          {telemetry.gpu_name && telemetry.vram_total_mb && (
            <div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 truncate">
                  <Cpu size={11} style={{ color: "var(--accent)" }} />
                  {telemetry.gpu_name.replace("NVIDIA GeForce ", "")}
                </span>
                <span>
                  {telemetry.vram_used_mb} / {telemetry.vram_total_mb} MiB
                </span>
              </div>
              <div
                className="h-1 rounded-full mt-1 overflow-hidden"
                style={{ background: "var(--bg-hover)" }}
              >
                <div
                  className="h-full transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(((telemetry.vram_used_mb || 0) / telemetry.vram_total_mb) * 100),
                    )}%`,
                    background: "var(--accent)",
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-0.5">
            <span>SYSTEM RAM</span>
            <span>
              {(telemetry.ram_used_mb / 1024).toFixed(1)} / {(telemetry.ram_total_mb / 1024).toFixed(1)} GB (
              {telemetry.ram_percent}%)
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
