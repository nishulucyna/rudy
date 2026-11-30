import { memo } from "react";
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
import type { Scene, Story, ThemeMode } from "../../types";
import { RudyMark } from "../common/RudyMark";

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
}

export const TitleBar = memo(function TitleBar({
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
}: TitleBarProps) {
  return (
    <header
      className="h-11 shrink-0 flex items-center justify-between px-4 select-none z-20"
      style={{
        borderBottom: "1px solid var(--border-hairline)",
        background: "var(--bg-surface)",
        backdropFilter: "blur(18px)",
      }}
    >
      {/* Left: Sidebar toggle + Polaroid mark & wordmark */}
      <div className="flex items-center gap-3 min-w-0">
        {!focusMode && (
          <button
            type="button"
            onClick={onToggleLeft}
            title={leftOpen ? "Hide notebook (Ctrl+[)" : "Show notebook (Ctrl+[)"}
            className="p-1.5 rounded transition-colors cursor-pointer"
            style={{
              color: leftOpen ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
          >
            <PanelLeft size={15} strokeWidth={1.5} />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <RudyMark size={20} />
          <span
            className="font-display text-[1.35rem] tracking-wide font-normal italic leading-none"
            style={{ color: "var(--ink-primary)" }}
          >
            rudy
          </span>
          {story && (
            <>
              <span style={{ color: "var(--ink-muted)" }} className="text-xs ml-0.5">
                /
              </span>
              <span
                className="text-xs tracking-wide truncate max-w-[180px] sm:max-w-[280px]"
                style={{ color: "var(--ink-secondary)" }}
              >
                {story.title}
              </span>
            </>
          )}
          {scene && (
            <span
              className="hidden md:inline-block font-mono-meta text-[10px] tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              — {String(scene.scene_number).padStart(2, "0")}
            </span>
          )}
        </div>
      </div>

      {/* Right: Quiet minimal tools */}
      <div className="flex items-center gap-1">
        {story && (
          <button
            type="button"
            onClick={onOpenStoryStyle}
            title="Voice & Story Tone"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <SlidersHorizontal size={12} strokeWidth={1.5} />
            <span>Voice</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to Matte Paper (Light)" : "Switch to Darkroom (Dark)"}
          className="p-1.5 rounded transition-colors cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          {theme === "dark" ? (
            <Sun size={14} strokeWidth={1.5} />
          ) : (
            <Moon size={14} strokeWidth={1.5} />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFocus}
          title={focusMode ? "Exit focus (Esc)" : "Focus mode (Ctrl+Shift+F)"}
          className="p-1.5 rounded transition-colors cursor-pointer"
          style={{
            color: focusMode ? "var(--ink-primary)" : "var(--ink-muted)",
            background: focusMode ? "var(--bg-active)" : "transparent",
          }}
        >
          {focusMode ? <Minimize2 size={14} strokeWidth={1.5} /> : <Maximize2 size={14} strokeWidth={1.5} />}
        </button>

        {!focusMode && (
          <button
            type="button"
            onClick={onToggleRight}
            title={rightOpen ? "Hide scene notes (Ctrl+])" : "Scene notes & memory (Ctrl+])"}
            className="p-1.5 rounded transition-colors cursor-pointer"
            style={{
              color: rightOpen ? "var(--ink-primary)" : "var(--ink-muted)",
              background: rightOpen ? "var(--bg-active)" : "transparent",
            }}
          >
            <PanelRight size={15} strokeWidth={1.5} />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings"
          className="p-1.5 rounded transition-colors cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
        >
          <Settings size={14} strokeWidth={1.5} />
        </button>
      </div>
    </header>
  );
});
