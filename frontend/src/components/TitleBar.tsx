import {
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  Settings,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import type { ContextPreview, Scene, Story, ThemeMode } from "../types";

interface TitleBarProps {
  story: Story | null;
  scene: Scene | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  leftOpen: boolean;
  onToggleLeft: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  focusMode: boolean;
  onToggleFocus: () => void;
  onOpenSettings: () => void;
  onOpenStoryStyle: () => void;
  contextPreview: ContextPreview | null;
}

export function TitleBar({
  story,
  scene,
  theme,
  onToggleTheme,
  leftOpen,
  onToggleLeft,
  rightOpen,
  onToggleRight,
  focusMode,
  onToggleFocus,
  onOpenSettings,
  onOpenStoryStyle,
  contextPreview,
}: TitleBarProps) {
  const tokenRatio = contextPreview
    ? Math.min(100, Math.round((contextPreview.used_tokens / contextPreview.total_budget) * 100))
    : 0;

  return (
    <header
      className="h-12 shrink-0 flex items-center justify-between px-4 select-none z-20"
      style={{
        borderBottom: "1px solid var(--border-hairline)",
        background: "var(--bg-surface)",
        backdropFilter: "blur(16px)",
      }}
    >
      {/* Left: Rail toggle + Rudy wordmark / Story title */}
      <div className="flex items-center gap-3 min-w-0">
        {!focusMode && (
          <button
            type="button"
            onClick={onToggleLeft}
            title={leftOpen ? "Hide sidebar" : "Show sidebar"}
            className="p-1.5 rounded-md transition-colors cursor-pointer"
            style={{
              color: leftOpen ? "var(--ink-primary)" : "var(--ink-muted)",
              background: leftOpen ? "var(--bg-hover)" : "transparent",
            }}
          >
            <PanelLeft size={16} strokeWidth={1.6} />
          </button>
        )}

        <div className="flex items-baseline gap-2.5 min-w-0">
          <span
            className="font-display text-xl tracking-wide font-medium italic"
            style={{ color: "var(--ink-primary)" }}
          >
            rudy
          </span>
          {story && (
            <>
              <span style={{ color: "var(--ink-muted)" }} className="text-xs">
                /
              </span>
              <span
                className="text-sm truncate max-w-[200px] sm:max-w-[280px]"
                style={{ color: "var(--ink-secondary)" }}
              >
                {story.title}
              </span>
            </>
          )}
          {scene && (
            <span
              className="hidden md:inline-block font-mono-meta text-[11px] uppercase tracking-[0.14em] ml-1"
              style={{ color: "var(--ink-muted)" }}
            >
              · SC {String(scene.scene_number).padStart(2, "0")}
            </span>
          )}
        </div>
      </div>

      {/* Right: Context pill, Voice controls, Focus mode, Theme toggle, Inspector, Settings */}
      <div className="flex items-center gap-1.5">
        {story && (
          <button
            type="button"
            onClick={onOpenStoryStyle}
            title="Writing Voice & Story Settings"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer"
            style={{
              color: "var(--ink-secondary)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <SlidersHorizontal size={13} strokeWidth={1.6} />
            <span>Voice</span>
          </button>
        )}

        {contextPreview && (
          <button
            type="button"
            onClick={onToggleRight}
            title="Open Context & Prompt Inspector"
            className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-md font-mono-meta text-[11px] transition-colors cursor-pointer"
            style={{
              color: "var(--ink-secondary)",
              border: "1px solid var(--border-hairline)",
              background: rightOpen ? "var(--bg-active)" : "transparent",
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                background:
                  tokenRatio > 88 ? "var(--danger)" : tokenRatio > 65 ? "var(--accent)" : "var(--success)",
              }}
            />
            <span>
              {contextPreview.used_tokens.toLocaleString()} / {contextPreview.total_budget.toLocaleString()}
            </span>
          </button>
        )}

        {/* Light / Dark Mode Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to Lyric Sheet (Light)" : "Switch to Silver-Halide (Dark)"}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer"
          style={{
            color: "var(--ink-secondary)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          {theme === "dark" ? (
            <>
              <Sun size={14} strokeWidth={1.6} style={{ color: "var(--accent)" }} />
              <span className="hidden lg:inline">Light</span>
            </>
          ) : (
            <>
              <Moon size={14} strokeWidth={1.6} style={{ color: "var(--accent)" }} />
              <span className="hidden lg:inline">Dark</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFocus}
          title={focusMode ? "Exit focus mode" : "Focus mode"}
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{
            color: focusMode ? "var(--accent)" : "var(--ink-muted)",
            background: focusMode ? "var(--bg-active)" : "transparent",
          }}
        >
          {focusMode ? <Minimize2 size={15} strokeWidth={1.6} /> : <Maximize2 size={15} strokeWidth={1.6} />}
        </button>

        {!focusMode && (
          <button
            type="button"
            onClick={onToggleRight}
            title={rightOpen ? "Hide Context Studio" : "Show Context Studio"}
            className="p-1.5 rounded-md transition-colors cursor-pointer"
            style={{
              color: rightOpen ? "var(--ink-primary)" : "var(--ink-muted)",
              background: rightOpen ? "var(--bg-hover)" : "transparent",
            }}
          >
            <PanelRight size={16} strokeWidth={1.6} />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          title="Models & Engine Settings"
          className="p-1.5 rounded-md transition-colors cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
        >
          <Settings size={15} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
