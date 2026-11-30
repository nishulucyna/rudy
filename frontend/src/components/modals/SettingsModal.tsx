import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Download, Eraser, HardDrive, RefreshCw, Trash2, X } from "lucide-react";
import { api } from "../../api/client";
import type { SettingsPayload, StorageStats, Story, SystemTelemetry } from "../../types";

interface SettingsModalProps {
  data: SettingsPayload;
  telemetry: SystemTelemetry | null;
  activeStory: Story | null;
  onUpdated: (next: SettingsPayload) => void;
  onArchiveWiped: (resetSettings: boolean) => Promise<void>;
  onBranchesPruned: () => Promise<void>;
  onClose: () => void;
}

const fieldStyle: React.CSSProperties = {
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-hairline)",
};

const SAMPLING_PRESETS = [
  {
    id: "grounded",
    label: "Grounded",
    temperature: 0.62,
    topP: 0.85,
    repeatPenalty: 1.1,
    maxOutput: 600,
  },
  {
    id: "balanced",
    label: "Balanced",
    temperature: 0.82,
    topP: 0.92,
    repeatPenalty: 1.12,
    maxOutput: 750,
  },
  {
    id: "dreamlike",
    label: "Dreamlike",
    temperature: 1.05,
    topP: 0.96,
    repeatPenalty: 1.16,
    maxOutput: 1000,
  },
] as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function describePassageLength(tokens: number): { badge: string; hint: string } {
  if (tokens <= 300) {
    return { badge: `${tokens} tok · 1 ¶`, hint: "Brief beat (~100–190 words)" };
  }
  if (tokens <= 550) {
    return { badge: `${tokens} tok · 2–3 ¶`, hint: "Concise continuation (~180–360 words)" };
  }
  if (tokens <= 900) {
    return { badge: `${tokens} tok · 3–4 ¶`, hint: "Well-paced scene (~320–620 words)" };
  }
  if (tokens <= 1350) {
    return { badge: `${tokens} tok · 5–7 ¶`, hint: "Rich layered passage (~520–960 words)" };
  }
  return { badge: `${tokens} tok · 7+ ¶`, hint: "Expansive chapter flow (~750–1,400 words)" };
}

interface PolaroidSliderProps {
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  leftLabel: string;
  rightLabel: string;
  displayValue: string;
  onChange: (val: number) => void;
}

function PolaroidSlider({
  label,
  description,
  value,
  min,
  max,
  step,
  leftLabel,
  rightLabel,
  displayValue,
  onChange,
}: PolaroidSliderProps) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <div className="p-3.5 rounded polaroid-card space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <div className="font-display text-base italic leading-tight">{label}</div>
          <p className="text-[11px] mt-0.5 leading-snug" style={{ color: "var(--ink-muted)" }}>
            {description}
          </p>
        </div>
        <span
          className="font-mono-meta text-[11px] px-2 py-0.5 rounded shrink-0"
          style={{
            background: "var(--bg-hover)",
            color: "var(--ink-primary)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          {displayValue}
        </span>
      </div>

      <div className="pt-1">
        <div className="relative flex items-center">
          {/* Subtle analog center tick */}
          <span
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-px h-2.5"
            style={{ background: "var(--border-strong)" }}
          />
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            className="polaroid-slider relative z-10"
            style={{ "--slider-pct": `${pct}%` } as React.CSSProperties}
          />
        </div>

        <div
          className="flex items-center justify-between font-mono-meta text-[9px] uppercase tracking-[0.12em] mt-1"
          style={{ color: "var(--ink-muted)" }}
        >
          <span>{leftLabel}</span>
          <span>{rightLabel}</span>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({
  data,
  telemetry,
  activeStory,
  onUpdated,
  onArchiveWiped,
  onBranchesPruned,
  onClose,
}: SettingsModalProps) {
  const s = data.settings;
  const [ollamaUrl, setOllamaUrl] = useState(s.ollama_url);
  const [ollamaModel, setOllamaModel] = useState(s.ollama_model);
  const [ollamaCtx, setOllamaCtx] = useState(s.ollama_context_tokens);
  const [apiKey, setApiKey] = useState("");
  const [apiModel, setApiModel] = useState(s.gemini_model);
  const [apiCtx, setApiCtx] = useState(s.gemini_context_tokens);

  const [temperature, setTemperature] = useState(
    Math.min(1.4, Math.max(0.2, parseFloat(s.temperature) || 0.82)),
  );
  const [topP, setTopP] = useState(
    Math.min(1.0, Math.max(0.5, parseFloat(s.top_p) || 0.92)),
  );
  const [repeatPenalty, setRepeatPenalty] = useState(
    Math.min(1.35, Math.max(1.0, parseFloat(s.repeat_penalty) || 1.12)),
  );
  const [maxOutput, setMaxOutput] = useState(
    Math.min(2000, Math.max(200, parseInt(s.max_output_tokens, 10) || 700)),
  );
  const [autoExtract, setAutoExtract] = useState(s.auto_extract_entities !== "false");

  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [liveStatus, setLiveStatus] = useState<"idle" | "saving" | "applied" | "saved">("idle");

  // Timers & mount tracking (properly cleaned up on unmount)
  const mountedRef = useRef(true);
  const liveDirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const latestLiveValuesRef = useRef({
    temperature,
    topP,
    repeatPenalty,
    maxOutput,
    autoExtract,
  });
  latestLiveValuesRef.current = { temperature, topP, repeatPenalty, maxOutput, autoExtract };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoSaveTimerRef.current !== null) window.clearTimeout(autoSaveTimerRef.current);
      if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const flashStatus = useCallback((state: "applied" | "saved") => {
    if (!mountedRef.current) return;
    setLiveStatus(state);
    if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setLiveStatus("idle");
      statusTimerRef.current = null;
    }, 2000);
  }, []);

  const persistLiveProseSettings = useCallback(async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!liveDirtyRef.current) return;
    liveDirtyRef.current = false;
    const vals = latestLiveValuesRef.current;
    if (mountedRef.current) setLiveStatus("saving");
    try {
      const next = await api.updateSettings({
        temperature: vals.temperature.toFixed(2),
        top_p: vals.topP.toFixed(2),
        repeat_penalty: vals.repeatPenalty.toFixed(2),
        max_output_tokens: String(vals.maxOutput),
        auto_extract_entities: vals.autoExtract ? "true" : "false",
      });
      onUpdated(next);
      flashStatus("applied");
    } catch {
      if (mountedRef.current) setLiveStatus("idle");
    }
  }, [onUpdated, flashStatus]);

  const scheduleLiveSave = useCallback(() => {
    liveDirtyRef.current = true;
    setLiveStatus("saving");
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void persistLiveProseSettings();
    }, 260);
  }, [persistLiveProseSettings]);

  const handleClose = useCallback(() => {
    if (liveDirtyRef.current) {
      void persistLiveProseSettings();
    }
    onClose();
  }, [persistLiveProseSettings, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  // Storage & Cleanup state
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [storageBusy, setStorageBusy] = useState<"compact" | "prune" | "wipe" | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [alsoResetSettings, setAlsoResetSettings] = useState(false);

  const loadStorage = useCallback(async () => {
    try {
      const stats = await api.getStorage();
      if (mountedRef.current) setStorage(stats);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await api.getSettings();
      onUpdated(fresh);
      await loadStorage();
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  const applyPreset = (preset: (typeof SAMPLING_PRESETS)[number]) => {
    setTemperature(preset.temperature);
    setTopP(preset.topP);
    setRepeatPenalty(preset.repeatPenalty);
    setMaxOutput(preset.maxOutput);
    latestLiveValuesRef.current = {
      ...latestLiveValuesRef.current,
      temperature: preset.temperature,
      topP: preset.topP,
      repeatPenalty: preset.repeatPenalty,
      maxOutput: preset.maxOutput,
    };
    scheduleLiveSave();
  };

  const activePresetId = SAMPLING_PRESETS.find(
    (p) =>
      Math.abs(p.temperature - temperature) < 0.015 &&
      Math.abs(p.topP - topP) < 0.015 &&
      Math.abs(p.repeatPenalty - repeatPenalty) < 0.015 &&
      Math.abs(p.maxOutput - maxOutput) <= 10,
  )?.id;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    liveDirtyRef.current = false;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ollama_url: ollamaUrl.trim(),
        ollama_model: ollamaModel,
        ollama_context_tokens: ollamaCtx,
        gemini_model: apiModel,
        gemini_context_tokens: apiCtx,
        temperature: temperature.toFixed(2),
        top_p: topP.toFixed(2),
        repeat_penalty: repeatPenalty.toFixed(2),
        max_output_tokens: String(maxOutput),
        auto_extract_entities: autoExtract ? "true" : "false",
      };
      if (apiKey.trim()) {
        payload.gemini_api_key = apiKey.trim();
      }
      const next = await api.updateSettings(payload);
      onUpdated(next);
      setApiKey("");
      flashStatus("saved");
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleClearApiKey = async () => {
    const next = await api.updateSettings({ clear_gemini_key: true });
    onUpdated(next);
  };

  const handleExportStory = async () => {
    if (!activeStory) return;
    const bundle = await api.exportStory(activeStory.id);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeStory.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-rudy-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCompact = async () => {
    setStorageBusy("compact");
    setStorageNote(null);
    try {
      const res = await api.compactStorage();
      if (!mountedRef.current) return;
      setStorage(res.storage);
      setStorageNote(
        res.reclaimed_bytes > 0
          ? `Compacted archive — reclaimed ${formatBytes(res.reclaimed_bytes)} on disk.`
          : `Archive is already compact (${formatBytes(res.after_bytes)} on disk).`,
      );
    } finally {
      if (mountedRef.current) setStorageBusy(null);
    }
  };

  const handlePruneBranches = async () => {
    setStorageBusy("prune");
    setStorageNote(null);
    try {
      const res = await api.pruneBranches();
      if (!mountedRef.current) return;
      setStorage(res.storage);
      await onBranchesPruned();
      setStorageNote(
        `Removed ${res.pruned_messages ?? 0} alternate take${(res.pruned_messages ?? 0) === 1 ? "" : "s"} & compacted (${formatBytes(res.after_bytes)} on disk).`,
      );
    } finally {
      if (mountedRef.current) setStorageBusy(null);
    }
  };

  const handleWipeAll = async () => {
    setStorageBusy("wipe");
    setStorageNote(null);
    try {
      const res = await api.wipeAllArchive(alsoResetSettings);
      if (!mountedRef.current) return;
      setStorage(res.storage);
      setConfirmWipeOpen(false);
      await onArchiveWiped(alsoResetSettings);
      setStorageNote(
        `Archive wiped & compacted (${formatBytes(res.after_bytes)} on disk).`,
      );
      if (alsoResetSettings) {
        setAlsoResetSettings(false);
      }
    } finally {
      if (mountedRef.current) setStorageBusy(null);
    }
  };

  const hasCurrentApiModelInList = data.gemini.models.some((m) => m.id === apiModel);
  const totalEntities = storage
    ? storage.characters + storage.places + storage.lore_entries
    : 0;
  const passageInfo = describePassageLength(maxOutput);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(6px)" }}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] rounded-lg flex flex-col overflow-hidden polaroid-card animate-modal"
        style={{
          background: "var(--bg-surface-solid)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-float)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 flex items-start justify-between shrink-0"
          style={{ borderBottom: "1px solid var(--border-hairline)" }}
        >
          <div>
            <h2 className="font-display text-2xl italic font-normal">Settings</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Prose feel applies live on your next turn. Models & storage below.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 rounded cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Close settings"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 overflow-y-auto space-y-7 flex-1">
            {/* PROSE FEEL / POLAROID SAMPLING PANEL */}
            <section className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                    Prose Feel
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>
                    Sliders save automatically and shape the very next passage.
                  </p>
                </div>

                {/* Matte Polaroid Mood Presets */}
                <div
                  className="inline-flex p-0.5 rounded"
                  style={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-hairline)",
                  }}
                >
                  {SAMPLING_PRESETS.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="px-2.5 py-1 rounded-sm font-mono-meta text-[10px] tracking-wider transition-colors cursor-pointer"
                        style={{
                          background: isActive ? "var(--ink-primary)" : "transparent",
                          color: isActive ? "var(--bg-canvas)" : "var(--ink-muted)",
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <PolaroidSlider
                  label="Temperature"
                  description="How predictable or surprising the prose and twists feel."
                  value={temperature}
                  min={0.2}
                  max={1.4}
                  step={0.02}
                  leftLabel="Steady & Faithful"
                  rightLabel="Wild & Inventive"
                  displayValue={temperature.toFixed(2)}
                  onChange={(v) => {
                    setTemperature(v);
                    latestLiveValuesRef.current.temperature = v;
                    scheduleLiveSave();
                  }}
                />

                <PolaroidSlider
                  label="Word Choice"
                  description="Narrows or widens the vocabulary drawn from for each line."
                  value={topP}
                  min={0.5}
                  max={1.0}
                  step={0.01}
                  leftLabel="Tight & Direct"
                  rightLabel="Rich & Varied"
                  displayValue={topP.toFixed(2)}
                  onChange={(v) => {
                    setTopP(v);
                    latestLiveValuesRef.current.topP = v;
                    scheduleLiveSave();
                  }}
                />

                <PolaroidSlider
                  label="Freshness"
                  description="Steers the writer away from repeating recent phrases."
                  value={repeatPenalty}
                  min={1.0}
                  max={1.35}
                  step={0.01}
                  leftLabel="Natural Echo"
                  rightLabel="Strict Freshness"
                  displayValue={repeatPenalty.toFixed(2)}
                  onChange={(v) => {
                    setRepeatPenalty(v);
                    latestLiveValuesRef.current.repeatPenalty = v;
                    scheduleLiveSave();
                  }}
                />

                <PolaroidSlider
                  label="Passage Length"
                  description={passageInfo.hint}
                  value={maxOutput}
                  min={200}
                  max={2000}
                  step={50}
                  leftLabel="Brief Beat"
                  rightLabel="Long Chapter"
                  displayValue={passageInfo.badge}
                  onChange={(v) => {
                    const rounded = Math.round(v);
                    setMaxOutput(rounded);
                    latestLiveValuesRef.current.maxOutput = rounded;
                    scheduleLiveSave();
                  }}
                />
              </div>

              {/* Auto-Catalog Toggle */}
              <div className="p-3.5 rounded polaroid-card flex items-center justify-between gap-4">
                <div>
                  <div className="font-display text-base italic leading-tight">
                    Auto-Catalog Cast & Places
                  </div>
                  <p className="text-[11px] mt-0.5 leading-snug" style={{ color: "var(--ink-muted)" }}>
                    Quietly create character & place cards and stage the active scene whenever new ones appear in your prose.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoExtract}
                  onClick={() => {
                    const next = !autoExtract;
                    setAutoExtract(next);
                    latestLiveValuesRef.current.autoExtract = next;
                    scheduleLiveSave();
                  }}
                  className="relative w-10 h-5 rounded-sm transition-colors cursor-pointer shrink-0"
                  style={{
                    background: autoExtract ? "var(--ink-primary)" : "var(--bg-elevated)",
                    border: "1px solid var(--border-strong)",
                  }}
                >
                  <span
                    className="block w-3.5 h-3.5 rounded-[1px] transition-transform"
                    style={{
                      background: autoExtract ? "var(--bg-canvas)" : "var(--ink-muted)",
                      transform: autoExtract ? "translateX(21px)" : "translateX(2px)",
                    }}
                  />
                </button>
              </div>
            </section>

            {/* LOCAL MODEL */}
            <section
              className="space-y-3 pt-5"
              style={{ borderTop: "1px solid var(--border-hairline)" }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                    Local
                  </span>
                  <span
                    className="font-mono-meta text-[10px]"
                    style={{ color: data.ollama.reachable ? "var(--ink-secondary)" : "var(--ink-muted)" }}
                  >
                    · {data.ollama.reachable ? "connected" : "offline"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="flex items-center gap-1 text-[11px] font-mono-meta cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                    Server URL
                  </label>
                  <input
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
                <div>
                  <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                    Context Window
                  </label>
                  <input
                    type="number"
                    min={2048}
                    max={32768}
                    step={512}
                    value={ollamaCtx}
                    onChange={(e) => setOllamaCtx(e.target.value)}
                    className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                  Active Local Model
                </label>
                {data.ollama.models.length > 0 ? (
                  <select
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    className="w-full px-3 py-2 rounded text-xs focus:outline-none"
                    style={fieldStyle}
                  >
                    <option value="">Select an installed model…</option>
                    {data.ollama.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} {m.meta ? `(${m.meta})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    placeholder="Start Ollama and pull a model (e.g. gemma4:e4b)"
                    className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                )}
              </div>
            </section>

            {/* API MODEL */}
            <section
              className="space-y-3 pt-5"
              style={{ borderTop: "1px solid var(--border-hairline)" }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                    API
                  </span>
                  {s.has_gemini_key && (
                    <span className="font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                      · key saved ({s.gemini_api_key_masked})
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                    API Key
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={s.has_gemini_key ? "Enter new key to replace…" : "Paste key…"}
                      className="flex-1 px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                      style={fieldStyle}
                    />
                    {s.has_gemini_key && (
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="px-2.5 py-1 rounded text-[11px] cursor-pointer"
                        style={{ color: "var(--danger)", border: "1px solid var(--border-hairline)" }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                    Context Window
                  </label>
                  <input
                    type="number"
                    min={4096}
                    max={128000}
                    step={2000}
                    value={apiCtx}
                    onChange={(e) => setApiCtx(e.target.value)}
                    className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                  Active API Model
                </label>
                <select
                  value={apiModel}
                  onChange={(e) => setApiModel(e.target.value)}
                  className="w-full px-3 py-2 rounded text-xs focus:outline-none"
                  style={fieldStyle}
                >
                  {!hasCurrentApiModelInList && apiModel && (
                    <option value={apiModel}>{apiModel}</option>
                  )}
                  {data.gemini.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.meta}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* STORAGE, ARCHIVE & CLEANUP */}
            <section
              className="pt-5 space-y-3.5"
              style={{ borderTop: "1px solid var(--border-hairline)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                    Archive & Storage
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: "var(--ink-muted)" }}>
                    Deleting items purges rows, search indexes, and compacts SQLite to free disk space.
                  </p>
                </div>
                {activeStory && (
                  <button
                    type="button"
                    onClick={handleExportStory}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs cursor-pointer"
                    style={{ border: "1px solid var(--border-strong)", color: "var(--ink-primary)" }}
                  >
                    <Download size={12} /> Export JSON
                  </button>
                )}
              </div>

              {/* Disk & Database Summary Card */}
              <div className="p-3.5 rounded polaroid-card space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono-meta text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                      Database File
                    </div>
                    <div className="font-mono-meta text-[11px] truncate max-w-md mt-0.5" style={{ color: "var(--ink-secondary)" }}>
                      {data.db_path}
                    </div>
                  </div>
                  {storage && (
                    <span
                      className="font-mono-meta text-[11px] px-2.5 py-1 rounded shrink-0"
                      style={{
                        background: "var(--bg-hover)",
                        color: "var(--ink-primary)",
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      {formatBytes(storage.total_bytes)} on disk
                    </span>
                  )}
                </div>

                {storage && (
                  <div
                    className="flex flex-wrap gap-x-4 gap-y-1 pt-2 font-mono-meta text-[10px]"
                    style={{
                      color: "var(--ink-muted)",
                      borderTop: "1px solid var(--border-hairline)",
                    }}
                  >
                    <span>{storage.stories} stories</span>
                    <span>{storage.scenes} scenes</span>
                    <span>{storage.messages} passages</span>
                    <span>{storage.inactive_messages} alternate takes</span>
                    <span>{totalEntities} cast / places / notes</span>
                  </div>
                )}

                {/* Cleanup Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={storageBusy !== null}
                    onClick={handleCompact}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs cursor-pointer disabled:opacity-40"
                    style={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                    title="Run SQLite VACUUM and optimize search index to shrink rudy.db on disk"
                  >
                    <HardDrive size={12} />
                    <span>{storageBusy === "compact" ? "Compacting…" : "Compact Database"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={storageBusy !== null || !storage || storage.inactive_messages === 0}
                    onClick={handlePruneBranches}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs cursor-pointer disabled:opacity-35"
                    style={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--ink-secondary)",
                    }}
                    title="Permanently delete discarded regenerations and inactive branches from the database"
                  >
                    <Eraser size={12} />
                    <span>
                      {storageBusy === "prune"
                        ? "Pruning…"
                        : `Prune Alternate Takes (${storage?.inactive_messages ?? 0})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={storageBusy !== null}
                    onClick={() => setConfirmWipeOpen((v) => !v)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs cursor-pointer disabled:opacity-40 ml-auto"
                    style={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-hairline)",
                      color: "var(--danger)",
                    }}
                    title="Permanently delete every story, scene, passage, character, place, and note"
                  >
                    <Trash2 size={12} />
                    <span>Delete Everything</span>
                  </button>
                </div>

                {confirmWipeOpen && (
                  <div
                    className="mt-2 p-3 rounded space-y-2.5"
                    style={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--danger)",
                    }}
                  >
                    <p className="text-xs leading-relaxed" style={{ color: "var(--ink-primary)" }}>
                      Permanently erase <strong>all stories, scenes, passages, cast, places, world notes, and search indexes</strong> from{" "}
                      <span className="font-mono-meta text-[11px]">rudy.db</span> and compact the file? This cannot be undone.
                    </p>
                    <label
                      className="flex items-center gap-2 text-[11px] cursor-pointer"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      <input
                        type="checkbox"
                        checked={alsoResetSettings}
                        onChange={(e) => setAlsoResetSettings(e.target.checked)}
                      />
                      Also reset model settings & clear saved API key
                    </label>
                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={storageBusy === "wipe"}
                        onClick={() => {
                          setConfirmWipeOpen(false);
                          setAlsoResetSettings(false);
                        }}
                        className="px-3 py-1.5 rounded text-xs cursor-pointer"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={storageBusy === "wipe"}
                        onClick={handleWipeAll}
                        className="px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer disabled:opacity-40"
                        style={{
                          background: "var(--danger)",
                          color: "var(--bg-canvas)",
                        }}
                      >
                        {storageBusy === "wipe" ? "Wiping…" : "Confirm Permanent Wipe"}
                      </button>
                    </div>
                  </div>
                )}

                {storageNote && (
                  <div className="font-mono-meta text-[11px] pt-1" style={{ color: "var(--ink-secondary)" }}>
                    {storageNote}
                  </div>
                )}
              </div>

              {telemetry && (
                <div className="flex flex-wrap gap-x-6 gap-y-1 font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                  {telemetry.gpu_name && telemetry.vram_total_mb && (
                    <span>
                      {telemetry.gpu_name.replace("NVIDIA GeForce ", "")}: {telemetry.vram_used_mb} /{" "}
                      {telemetry.vram_total_mb} MiB VRAM
                    </span>
                  )}
                  <span>
                    RAM: {(telemetry.ram_used_mb / 1024).toFixed(1)} /{" "}
                    {(telemetry.ram_total_mb / 1024).toFixed(1)} GB ({telemetry.ram_percent}%)
                  </span>
                </div>
              )}
            </section>
          </div>

          {/* Sticky Footer — Live Status + Save/Close always within reach */}
          <div
            className="px-6 py-3.5 flex items-center justify-between gap-3 shrink-0"
            style={{
              borderTop: "1px solid var(--border-hairline)",
              background: "var(--bg-surface-solid)",
            }}
          >
            <div className="font-mono-meta text-[10px] tracking-wider" style={{ color: "var(--ink-muted)" }}>
              {liveStatus === "saving" && <span>Applying…</span>}
              {liveStatus === "applied" && (
                <span className="inline-flex items-center gap-1" style={{ color: "var(--ink-secondary)" }}>
                  <Check size={12} /> Applied live
                </span>
              )}
              {liveStatus === "saved" && (
                <span className="inline-flex items-center gap-1" style={{ color: "var(--ink-secondary)" }}>
                  <Check size={12} /> All settings saved
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2 rounded text-xs cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded text-xs font-medium cursor-pointer disabled:opacity-40 btn-mono-primary"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
