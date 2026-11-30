import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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

const MIN_TEXTAREA_HEIGHT = 48;
const MAX_TEXTAREA_HEIGHT = 220;

export const Composer = memo(function Composer({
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
  const [focused, setFocused] = useState(false);

  const syncHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!el.value) {
      el.style.height = `${MIN_TEXTAREA_HEIGHT}px`;
      el.style.overflowY = "hidden";
      return;
    }
    el.style.height = "auto";
    const measured = el.scrollHeight;
    const clamped = Math.min(Math.max(measured, MIN_TEXTAREA_HEIGHT), MAX_TEXTAREA_HEIGHT);
    el.style.height = `${clamped}px`;
    el.style.overflowY = measured > MAX_TEXTAREA_HEIGHT ? "auto" : "hidden";
  }, []);

  // Dynamically resize whenever value changes—including resetting cleanly on submit!
  useLayoutEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  // Reflow height smoothly when window or side panels resize
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let lastWidth = el.clientWidth;
    const observer = new ResizeObserver((entries) => {
      const nextWidth = entries[0]?.contentRect.width ?? lastWidth;
      if (Math.abs(nextWidth - lastWidth) > 2) {
        lastWidth = nextWidth;
        syncHeight();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncHeight]);

  const wordCount = useMemo(() => {
    const trimmed = value.trim();
    if (trimmed.length <= 140) return 0;
    return trimmed.split(/\s+/).length;
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && !disabled && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 flex justify-center px-4 sm:px-6 pb-5 pt-10 composer-veil">
      <div
        className="pointer-events-auto w-full max-w-[64ch] rounded-lg glass-panel px-4 py-3"
        style={{
          boxShadow: focused
            ? "var(--shadow-float), 0 0 0 1px var(--border-accent)"
            : "var(--shadow-float)",
          borderColor: focused ? "var(--border-accent)" : "var(--border-strong)",
        }}
      >
        <textarea
          ref={textareaRef}
          rows={2}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="What do you do or say next…"
          className="w-full bg-transparent resize-none focus:outline-none text-[15px] leading-relaxed font-prose block transition-[height] duration-150 ease-out"
          style={{
            minHeight: `${MIN_TEXTAREA_HEIGHT}px`,
            maxHeight: `${MAX_TEXTAREA_HEIGHT}px`,
          }}
        />

        <div
          className="mt-2 pt-2 flex items-center justify-between gap-2"
          style={{ borderTop: "1px solid var(--border-hairline)" }}
        >
          {/* Quiet Local / API switcher */}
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
                  ? "Use API model for this turn"
                  : "Add an API key in Settings"
              }
              className="px-2 py-0.5 rounded transition-colors cursor-pointer"
              style={{
                background: provider === "gemini" ? "var(--bg-active)" : "transparent",
                color: provider === "gemini" ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              API
            </button>

            {wordCount > 0 && (
              <span
                className="ml-2 font-mono-meta text-[9px] tracking-wider animate-passage"
                style={{ color: "var(--ink-muted)" }}
              >
                {wordCount} words
              </span>
            )}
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
                className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium cursor-pointer transition-opacity hover:opacity-90"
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
                title="Send (Enter · Shift+Enter for new line)"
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
});
