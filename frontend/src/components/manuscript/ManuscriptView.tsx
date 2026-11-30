import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { Character, Message, Place, Scene, Story } from "../../types";

interface ManuscriptViewProps {
  story: Story | null;
  scene: Scene | null;
  place: Place | null;
  presentCharacters: Character[];
  messages: Message[];
  streamingText: string;
  isStreaming: boolean;
  errorBanner: string | null;
  onDismissError: () => void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onRegenerateMessage: (messageId: string) => void;
  onSwitchBranch: (messageId: string) => void;
  onOpenStage: () => void;
}

function renderParagraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para, idx) => (
      <p key={idx} className="whitespace-pre-wrap">
        {para}
      </p>
    ));
}

interface MessageRowProps {
  msg: Message;
  isStreaming: boolean;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onRegenerateMessage: (messageId: string) => void;
  onSwitchBranch: (messageId: string) => void;
}

const MessageRow = memo(function MessageRow({
  msg,
  isStreaming,
  onEditMessage,
  onDeleteMessage,
  onRegenerateMessage,
  onSwitchBranch,
}: MessageRowProps) {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState("");
  const isUser = msg.role === "user";
  const siblings = msg.sibling_ids || [msg.id];
  const sibIdx = msg.sibling_index ?? 0;

  const startEdit = () => {
    setEditDraft(msg.content);
    setEditing(true);
  };

  const commitEdit = async () => {
    if (!editDraft.trim()) return;
    await onEditMessage(msg.id, editDraft.trim());
    setEditing(false);
    setEditDraft("");
  };

  return (
    <section
      className="group relative animate-passage"
      style={
        isUser
          ? {
              paddingLeft: "1.25rem",
              borderLeft: "1.5px solid var(--border-strong)",
            }
          : undefined
      }
    >
      {/* Invisible until hover: quiet edit / alternate-take / branch controls */}
      <div
        className="absolute -top-3 right-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity polaroid-card"
        style={{ zIndex: 5 }}
      >
        {siblings.length > 1 && (
          <div
            className="flex items-center gap-0.5 mr-1 font-mono-meta text-[10px]"
            style={{ color: "var(--ink-muted)" }}
          >
            <button
              type="button"
              disabled={sibIdx <= 0}
              onClick={() => onSwitchBranch(siblings[sibIdx - 1])}
              className="p-0.5 disabled:opacity-30 cursor-pointer"
              title="Previous take"
            >
              <ChevronLeft size={11} />
            </button>
            <span>
              {sibIdx + 1}/{siblings.length}
            </span>
            <button
              type="button"
              disabled={sibIdx >= siblings.length - 1}
              onClick={() => onSwitchBranch(siblings[sibIdx + 1])}
              className="p-0.5 disabled:opacity-30 cursor-pointer"
              title="Next take"
            >
              <ChevronRight size={11} />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={startEdit}
          title="Edit"
          className="p-1 rounded cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
        >
          <Pencil size={11} />
        </button>

        {!isUser && (
          <button
            type="button"
            disabled={isStreaming}
            onClick={() => onRegenerateMessage(msg.id)}
            title="Try another take"
            className="p-1 rounded cursor-pointer disabled:opacity-30"
            style={{ color: "var(--ink-muted)" }}
          >
            <RotateCcw size={11} />
          </button>
        )}

        <button
          type="button"
          disabled={isStreaming}
          onClick={() => {
            if (window.confirm("Remove this passage and any turns beneath it?")) {
              onDeleteMessage(msg.id);
            }
          }}
          title="Delete"
          className="p-1 rounded cursor-pointer disabled:opacity-30"
          style={{ color: "var(--ink-muted)" }}
        >
          <Trash2 size={11} />
        </button>
      </div>

      {editing ? (
        <div className="space-y-2.5">
          <textarea
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setEditing(false);
              }
            }}
            rows={Math.max(3, Math.min(14, editDraft.split("\n").length + 2))}
            className="w-full rounded px-3.5 py-3 manuscript-prose focus:outline-none resize-y"
            style={{
              background: "var(--bg-polaroid)",
              border: "1px solid var(--border-strong)",
            }}
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-2.5 py-1 rounded text-xs cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={commitEdit}
              className="flex items-center gap-1 px-3 py-1 rounded text-xs font-medium cursor-pointer btn-mono-primary"
            >
              <Check size={12} />
              Save
            </button>
          </div>
        </div>
      ) : (
        <div
          className="manuscript-prose"
          style={{
            color: isUser ? "var(--ink-secondary)" : "var(--ink-primary)",
            fontStyle: isUser ? "italic" : "normal",
          }}
        >
          {renderParagraphs(msg.content)}
        </div>
      )}
    </section>
  );
});

export const ManuscriptView = memo(function ManuscriptView({
  story,
  scene,
  place,
  presentCharacters,
  messages,
  streamingText,
  isStreaming,
  errorBanner,
  onDismissError,
  onEditMessage,
  onDeleteMessage,
  onRegenerateMessage,
  onSwitchBranch,
  onOpenStage,
}: ManuscriptViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevSceneIdRef = useRef<string | null>(null);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    const distanceFromBottom = maxScroll - el.scrollTop;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;

    // Only flip state when crossing the visibility threshold
    const shouldShowJump = maxScroll > 180 && distanceFromBottom > 180;
    setShowJumpButton((prev) => (prev === shouldShowJump ? prev : shouldShowJump));

    // GPU-composited hairline reading progress (zero React re-renders)
    if (progressBarRef.current) {
      const ratio = maxScroll > 80 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0;
      progressBarRef.current.style.transform = `scaleX(${ratio})`;
      progressBarRef.current.style.opacity = maxScroll > 80 && el.scrollTop > 12 ? "1" : "0";
    }
  }, []);

  // Reset scroll tracking cleanly on scene switch
  useEffect(() => {
    const currentId = scene?.id ?? null;
    if (prevSceneIdRef.current !== currentId) {
      prevSceneIdRef.current = currentId;
      isNearBottomRef.current = true;
      setShowJumpButton(false);
      const el = scrollContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        updateScrollIndicators();
      }
    }
  }, [scene?.id, updateScrollIndicators]);

  // Smooth scroll when new committed message lands (only if user hasn't scrolled up)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
    updateScrollIndicators();
  }, [messages.length, updateScrollIndicators]);

  // Zero-thrash instant follow during live token streaming (respects user scrolling up!)
  useEffect(() => {
    if (!isStreaming) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    updateScrollIndicators();
  }, [streamingText, isStreaming, updateScrollIndicators]);

  const jumpToLatest = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setShowJumpButton(false);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, []);

  if (!story || !scene) {
    return null;
  }

  return (
    <div className="flex-1 relative min-h-0 flex flex-col">
      {/* Hairline monochrome reading progress — updates via GPU transform only */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-[1.5px] z-20 overflow-hidden"
        aria-hidden="true"
      >
        <div
          ref={progressBarRef}
          className="h-full w-full origin-left transition-opacity duration-200"
          style={{
            background: "var(--ink-secondary)",
            transform: "scaleX(0)",
            opacity: 0,
          }}
        />
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={updateScrollIndicators}
        className="flex-1 overflow-y-auto px-5 sm:px-10 pt-10 pb-48"
      >
        <article className="max-w-[64ch] mx-auto">
          {/* Minimalist Polaroid / Vinyl Liner-Note Scene Header */}
          <header
            className="pb-8 mb-11 text-center"
            style={{ borderBottom: "1px solid var(--border-hairline)" }}
          >
            <div
              className="font-mono-meta text-[10px] uppercase tracking-[0.28em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Frame {String(scene.scene_number).padStart(2, "0")}
            </div>

            <h1 className="font-display text-4xl sm:text-[2.75rem] font-normal italic leading-tight mt-2 tracking-tight">
              {scene.title}
            </h1>

            <div
              className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono-meta text-[10px] tracking-[0.06em]"
              style={{ color: "var(--ink-muted)" }}
            >
              {place ? (
                <span>{place.name}</span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenStage}
                  className="underline decoration-dotted underline-offset-4 cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  set place
                </button>
              )}
              {scene.time_atmosphere && (
                <>
                  <span>·</span>
                  <span>{scene.time_atmosphere}</span>
                </>
              )}
              {presentCharacters.length > 0 && (
                <>
                  <span>·</span>
                  <span>{presentCharacters.map((c) => c.name).join(", ")}</span>
                </>
              )}
            </div>

            {scene.summary && (
              <div className="mt-6 max-w-md mx-auto px-4 py-3 rounded polaroid-card">
                <p
                  className="text-xs italic leading-relaxed font-prose"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  “{scene.summary}”
                </p>
              </div>
            )}
          </header>

          {/* Quiet Error Notice */}
          {errorBanner && (
            <div
              className="mb-8 px-4 py-3 rounded flex items-start justify-between gap-3 text-xs polaroid-card"
              style={{ borderColor: "var(--danger)" }}
            >
              <span className="leading-relaxed">{errorBanner}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="p-0.5 cursor-pointer shrink-0"
                style={{ color: "var(--ink-secondary)" }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Quiet Blank-Page Prompt */}
          {messages.length === 0 && !isStreaming && (
            <div className="py-16 text-center space-y-2.5">
              <p
                className="font-display text-2xl italic"
                style={{ color: "var(--ink-secondary)" }}
              >
                The room is quiet.
              </p>
              <p className="text-xs max-w-xs mx-auto leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Write the opening line or gesture below.
              </p>
            </div>
          )}

          {/* Unbroken Literary Manuscript Flow — Zero Chatbot Labels */}
          <div className="space-y-8">
            {messages.map((msg) => (
              <MessageRow
                key={msg.id}
                msg={msg}
                isStreaming={isStreaming}
                onEditMessage={onEditMessage}
                onDeleteMessage={onDeleteMessage}
                onRegenerateMessage={onRegenerateMessage}
                onSwitchBranch={onSwitchBranch}
              />
            ))}

            {/* Active Streaming Passage */}
            {isStreaming && (
              <section className="animate-passage">
                <div className="manuscript-prose">
                  {streamingText ? (
                    <>
                      {renderParagraphs(streamingText)}
                      <span className="streaming-cursor" />
                    </>
                  ) : (
                    <p className="italic" style={{ color: "var(--ink-muted)" }}>
                      …<span className="streaming-cursor" />
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>

          <div className="h-4" />
        </article>
      </div>

      {/* Sleek Polaroid "Latest" pill when scrolled up */}
      {showJumpButton && (
        <div className="pointer-events-none absolute bottom-[148px] left-0 right-0 z-20 flex justify-center">
          <button
            type="button"
            onClick={jumpToLatest}
            className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer glass-panel animate-passage hover:opacity-90"
            style={{
              color: "var(--ink-primary)",
              borderColor: "var(--border-strong)",
              boxShadow: "var(--shadow-soft)",
            }}
          >
            <ArrowDown size={11} />
            <span>{isStreaming ? "Follow live" : "Latest"}</span>
          </button>
        </div>
      )}
    </div>
  );
});
