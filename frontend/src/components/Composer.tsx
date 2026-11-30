import { useRef } from "react";
import { ArrowUp, BookMarked, Cpu, Sparkles, Square } from "lucide-react";
import type { ProviderKind } from "../types";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled: boolean;
  provider: ProviderKind;
  onChangeProvider: (provider: ProviderKind) => void;
  localModelLabel: string;
  geminiModelLabel: string;
  geminiConfigured: boolean;
  onOpenCommitModal: () => void;
  canCommit: boolean;
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled,
  provider,
  onChangeProvider,
  localModelLabel,
  geminiModelLabel,
  geminiConfigured,
  onOpenCommitModal,
  canCommit,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && !disabled && value.trim()) {
        onSend();
      }
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  return (
    <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-20 flex justify-center px-4 pb-5 pt-8">
      <div
        className="pointer-events-auto w-full max-w-[68ch] rounded-xl glass-panel px-4 py-3"
        style={{
          boxShadow: "var(--shadow-float)",
          borderColor: "var(--border-strong)",
        }}
      >
        <textarea
          ref={textareaRef}
          rows={2}
          value={value}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Write your next beat, line of dialogue, or quiet gesture…"
          className="w-full bg-transparent resize-none focus:outline-none text-[15px] leading-relaxed font-prose"
          style={{ maxHeight: "180px" }}
        />

        <div
          className="mt-2 pt-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{ borderTop: "1px solid var(--border-hairline)" }}
        >
          {/* Left: Instant Local <-> Gemini Switcher */}
          <div className="flex items-center gap-2">
            <div
              className="inline-flex items-center p-0.5 rounded-lg"
              style={{
                background: "var(--bg-hover)",
                border: "1px solid var(--border-hairline)",
              }}
            >
              <button
                type="button"
                onClick={() => onChangeProvider("ollama")}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono-meta transition-colors cursor-pointer"
                style={{
                  background: provider === "ollama" ? "var(--bg-surface-solid)" : "transparent",
                  color: provider === "ollama" ? "var(--ink-primary)" : "var(--ink-muted)",
                  border:
                    provider === "ollama"
                      ? "1px solid var(--border-strong)"
                      : "1px solid transparent",
                }}
              >
                <Cpu size={12} style={{ color: provider === "ollama" ? "var(--accent)" : undefined }} />
                <span>Local</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeProvider("gemini")}
                title={
                  geminiConfigured
                    ? "Switch to Gemini API for this turn"
                    : "Configure Gemini API key in Settings"
                }
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono-meta transition-colors cursor-pointer"
                style={{
                  background: provider === "gemini" ? "var(--bg-surface-solid)" : "transparent",
                  color: provider === "gemini" ? "var(--ink-primary)" : "var(--ink-muted)",
                  border:
                    provider === "gemini"
                      ? "1px solid var(--border-accent)"
                      : "1px solid transparent",
                }}
              >
                <Sparkles
                  size={12}
                  style={{ color: provider === "gemini" ? "var(--accent)" : undefined }}
                />
                <span>Gemini</span>
              </button>
            </div>

            <span
              className="hidden sm:inline-block font-mono-meta text-[10px] truncate max-w-[180px]"
              style={{ color: "var(--ink-muted)" }}
            >
              {provider === "ollama"
                ? localModelLabel || "No local model selected"
                : geminiConfigured
                  ? geminiModelLabel
                  : "API key needed"}
            </span>
          </div>

          {/* Right: Commit Scene + Send / Stop */}
          <div className="flex items-center gap-2">
            {canCommit && (
              <button
                type="button"
                disabled={isStreaming}
                onClick={onOpenCommitModal}
                title="Summarize scene & propose canonical memory updates"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-meta transition-colors cursor-pointer disabled:opacity-40"
                style={{
                  color: "var(--ink-secondary)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <BookMarked size={12} style={{ color: "var(--accent)" }} />
                <span className="hidden sm:inline">Commit Scene</span>
              </button>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  background: "var(--danger)",
                  color: "#fff",
                }}
              >
                <Square size={12} fill="currentColor" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled || !value.trim()}
                onClick={onSend}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-opacity cursor-pointer disabled:opacity-35"
                style={{
                  background: "var(--accent)",
                  color: "#111113",
                }}
              >
                <span>Continue</span>
                <ArrowUp size={13} strokeWidth={2.2} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
