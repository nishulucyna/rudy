import { useState } from "react";
import { Check, Download, RefreshCw, X } from "lucide-react";
import { api } from "../../api/client";
import type { SettingsPayload, Story, SystemTelemetry } from "../../types";

interface SettingsModalProps {
  data: SettingsPayload;
  telemetry: SystemTelemetry | null;
  activeStory: Story | null;
  onUpdated: (next: SettingsPayload) => void;
  onClose: () => void;
}

const fieldStyle: React.CSSProperties = {
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-hairline)",
};

export function SettingsModal({
  data,
  telemetry,
  activeStory,
  onUpdated,
  onClose,
}: SettingsModalProps) {
  const s = data.settings;
  const [ollamaUrl, setOllamaUrl] = useState(s.ollama_url);
  const [ollamaModel, setOllamaModel] = useState(s.ollama_model);
  const [ollamaCtx, setOllamaCtx] = useState(s.ollama_context_tokens);
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState(s.gemini_model);
  const [geminiCtx, setGeminiCtx] = useState(s.gemini_context_tokens);
  const [temperature, setTemperature] = useState(s.temperature);
  const [topP, setTopP] = useState(s.top_p);
  const [repeatPenalty, setRepeatPenalty] = useState(s.repeat_penalty);
  const [maxOutput, setMaxOutput] = useState(s.max_output_tokens);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await api.getSettings();
      onUpdated(fresh);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ollama_url: ollamaUrl.trim(),
        ollama_model: ollamaModel,
        ollama_context_tokens: ollamaCtx,
        gemini_model: geminiModel,
        gemini_context_tokens: geminiCtx,
        temperature,
        top_p: topP,
        repeat_penalty: repeatPenalty,
        max_output_tokens: maxOutput,
      };
      if (geminiKey.trim()) {
        payload.gemini_api_key = geminiKey.trim();
      }
      const next = await api.updateSettings(payload);
      onUpdated(next);
      setGeminiKey("");
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleClearGeminiKey = async () => {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] rounded-lg flex flex-col overflow-hidden polaroid-card"
        style={{
          background: "var(--bg-surface-solid)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-float)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 flex items-start justify-between"
          style={{ borderBottom: "1px solid var(--border-hairline)" }}
        >
          <div>
            <h2 className="font-display text-2xl italic font-normal">Settings</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Models, prose sampling, and local archive backups.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-6">
          {/* LOCAL OLLAMA */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                  Local Model (Ollama)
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
                  Ollama URL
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
                  Local Context Tokens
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
                  placeholder="Start Ollama and pull a model (e.g. ollama pull gemma4:e4b)"
                  className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                  style={fieldStyle}
                />
              )}
            </div>
          </section>

          {/* CLOUD GEMINI */}
          <section
            className="space-y-3 pt-4"
            style={{ borderTop: "1px solid var(--border-hairline)" }}
          >
            <div className="flex items-center gap-2.5">
              <span className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
                Gemini API (Optional)
              </span>
              {s.has_gemini_key && (
                <span className="font-mono-meta text-[10px]" style={{ color: "var(--ink-muted)" }}>
                  · saved ({s.gemini_api_key_masked})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                  API Key
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder={s.has_gemini_key ? "Enter new key to replace…" : "AIza…"}
                    className="flex-1 px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                  {s.has_gemini_key && (
                    <button
                      type="button"
                      onClick={handleClearGeminiKey}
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
                  Gemini Context Tokens
                </label>
                <input
                  type="number"
                  min={4096}
                  max={128000}
                  step={2000}
                  value={geminiCtx}
                  onChange={(e) => setGeminiCtx(e.target.value)}
                  className="w-full px-3 py-2 rounded text-xs font-mono-meta focus:outline-none"
                  style={fieldStyle}
                />
              </div>
            </div>

            <div>
              <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                Gemini Model
              </label>
              <select
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="w-full px-3 py-2 rounded text-xs focus:outline-none"
                style={fieldStyle}
              >
                {data.gemini.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.meta}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* SAMPLING PARAMETERS */}
          <section
            className="space-y-3 pt-4"
            style={{ borderTop: "1px solid var(--border-hairline)" }}
          >
            <div className="font-mono-meta text-[11px] uppercase tracking-[0.16em]">
              Sampling
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Temperature", value: temperature, set: setTemperature, step: "0.02" },
                { label: "Top-P", value: topP, set: setTopP, step: "0.02" },
                { label: "Repeat Penalty", value: repeatPenalty, set: setRepeatPenalty, step: "0.02" },
                { label: "Max Tokens", value: maxOutput, set: setMaxOutput, step: "50" },
              ].map((item) => (
                <div key={item.label}>
                  <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
                    {item.label}
                  </label>
                  <input
                    type="number"
                    step={item.step}
                    value={item.value}
                    onChange={(e) => item.set(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded text-xs font-mono-meta focus:outline-none"
                    style={fieldStyle}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* HARDWARE & VAULT (quietly tucked into Settings) */}
          <section
            className="pt-4 space-y-3"
            style={{ borderTop: "1px solid var(--border-hairline)" }}
          >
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono-meta text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                  Archive File
                </div>
                <div className="font-mono-meta text-[11px] truncate max-w-sm mt-0.5" style={{ color: "var(--ink-secondary)" }}>
                  {data.db_path}
                </div>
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
          </section>

          <div className="flex items-center justify-end gap-3 pt-2">
            {savedToast && (
              <span className="flex items-center gap-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
                <Check size={13} /> Saved
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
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
        </form>
      </div>
    </div>
  );
}
