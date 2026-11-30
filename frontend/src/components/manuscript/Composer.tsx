import { useRef } from "react";
import { ArrowUp, Square } from "lucide-react";
import type { ProviderKind } from "../../types";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled: boolean;
  provider: ProviderKind;
  onChangeProvider: (provider: ProviderKind) => void;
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
        className="pointer-events-auto w-full max-w-[64ch] rounded-lg glass-panel px-4 py-3"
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
          placeholder="What do you do or say next…"
          className="w-full bg-transparent resize-none focus:outline-none text-[15px] leading-relaxed font-prose"
          style={{ maxHeight: "180px" }}
        />

        <div
          className="mt-2 pt-2 flex items-center justify-between gap-2"
          style={{ borderTop: "1px solid var(--border-hairline)" }}
        >
          {/* Quiet understated voice source switcher */}
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1 font-mono-meta text-[10px] tracking-wider">
              <button
                type="button"
                onClick={() => onChangeProvider("ollama")}
                className="px-2 py-0.5 rounded transition-colors cursor-pointer"
                style={{
                  background: provider === "ollama" ? "var(--bg-active)" : "transparent",
                  color: provider === "ollama" ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                Local
              </button>
              <span style={{ color: "var(--ink-muted)" }}>/</span>
              <button
                type="button"
                onClick={() => onChangeProvider("gemini")}
                title={
                  geminiConfigured
                    ? "Use Gemini for this turn"
                    : "Add Gemini API key in Settings"
                }
                className="px-2 py-0.5 rounded transition-colors cursor-pointer"
                style={{
                  background: provider === "gemini" ? "var(--bg-active)" : "transparent",
                  color: provider === "gemini" ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                Gemini
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canCommit && (
              <button
                type="button"
                disabled={isStreaming}
                onClick={onOpenCommitModal}
                title="Summarize scene & update memory"
                className="px-2 py-1 text-[11px] font-mono-meta tracking-wide transition-colors cursor-pointer disabled:opacity-35"
                style={{ color: "var(--ink-muted)" }}
              >
                Archive scene
              </button>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium cursor-pointer"
                style={{
                  background: "var(--danger)",
                  color: "#fff",
                }}
              >
                <Square size={11} fill="currentColor" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled || !value.trim()}
                onClick={onSend}
                aria-label="Send"
                className="flex items-center justify-center w-7 h-7 rounded transition-opacity cursor-pointer disabled:opacity-25 btn-mono-primary"
              >
                <ArrowUp size={14} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
