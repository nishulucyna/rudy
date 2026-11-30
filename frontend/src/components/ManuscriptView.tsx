import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { Character, Message, Place, Scene, Story } from "../types";

interface ManuscriptViewProps {
  story: Story | null;
  scene: Scene | null;
  place: Place | null;
  presentCharacters: Character[];
  messages: Message[];
  streamingText: string;
  isStreaming: boolean;
  streamingProvider: string;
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

export function ManuscriptView({
  story,
  scene,
  place,
  presentCharacters,
  messages,
  streamingText,
  isStreaming,
  streamingProvider,
  errorBanner,
  onDismissError,
  onEditMessage,
  onDeleteMessage,
  onRegenerateMessage,
  onSwitchBranch,
  onOpenStage,
}: ManuscriptViewProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streamingText]);

  const startEdit = (msg: Message) => {
    setEditingId(msg.id);
    setEditDraft(msg.content);
  };

  const commitEdit = async (messageId: string) => {
    if (!editDraft.trim()) return;
    await onEditMessage(messageId, editDraft.trim());
    setEditingId(null);
    setEditDraft("");
  };

  if (!story || !scene) {
    return (
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="text-center max-w-md space-y-3">
          <h1 className="font-display text-4xl italic font-normal tracking-wide">
            rudy
          </h1>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            A quiet, local-first space for long-form stories, living characters, and unbroken memory.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-10 pt-10 pb-44">
      <article className="max-w-[66ch] mx-auto">
        {/* Editorial Scene Masthead */}
        <header
          className="pb-8 mb-10 text-center"
          style={{ borderBottom: "1px solid var(--border-hairline)" }}
        >
          <div
            className="font-mono-meta text-[11px] uppercase tracking-[0.26em]"
            style={{ color: "var(--accent)" }}
          >
            Scene {String(scene.scene_number).padStart(2, "0")}
            {scene.status === "committed" ? " · Archived" : ""}
          </div>

          <h1 className="font-display text-4xl sm:text-[2.65rem] font-normal italic leading-tight mt-2 tracking-tight">
            {scene.title}
          </h1>

          <div
            className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono-meta text-[11px]"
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
                set location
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
            <p
              className="mt-5 text-xs italic max-w-lg mx-auto leading-relaxed font-prose"
              style={{ color: "var(--ink-secondary)" }}
            >
              “{scene.summary}”
            </p>
          )}
        </header>

        {/* Error banner if provider fails */}
        {errorBanner && (
          <div
            className="mb-8 px-4 py-3 rounded-md flex items-start justify-between gap-3 text-xs"
            style={{
              background: "rgba(201, 111, 107, 0.12)",
              border: "1px solid rgba(201, 111, 107, 0.35)",
              color: "var(--ink-primary)",
            }}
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

        {/* Empty Scene Invitation */}
        {messages.length === 0 && !isStreaming && (
          <div className="py-16 text-center space-y-3">
            <p
              className="font-display text-2xl italic"
              style={{ color: "var(--ink-secondary)" }}
            >
              The room is still. Write the opening beat.
            </p>
            <p className="text-xs max-w-sm mx-auto leading-relaxed" style={{ color: "var(--ink-muted)" }}>
              Type an action, line of dialogue, or quiet detail below. Rudy will continue in your chosen voice without speaking for your protagonist.
            </p>
          </div>
        )}

        {/* Continuous Literary Passages */}
        <div className="space-y-9">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const isEditing = editingId === msg.id;
            const siblings = msg.sibling_ids || [msg.id];
            const sibIdx = msg.sibling_index ?? 0;

            return (
              <section
                key={msg.id}
                className="group relative animate-passage"
                style={
                  isUser
                    ? {
                        paddingLeft: "1.25rem",
                        borderLeft: "2px solid var(--border-accent)",
                      }
                    : undefined
                }
              >
                {/* Quiet Metadata Header */}
                <div className="flex items-center justify-between mb-2 h-5">
                  <div className="flex items-center gap-2 font-mono-meta text-[10px] uppercase tracking-[0.16em]">
                    <span style={{ color: isUser ? "var(--accent)" : "var(--ink-muted)" }}>
                      {isUser ? story.protagonist_name || "You" : "Continuation"}
                    </span>
                    {!isUser && msg.provider && (
                      <span style={{ color: "var(--ink-muted)" }}>
                        · {msg.provider === "gemini" ? "Gemini" : "Local"}
                        {msg.model ? ` (${msg.model.split(":")[0]})` : ""}
                      </span>
                    )}
                  </div>

                  {/* Hover Actions + Branch Switcher */}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {siblings.length > 1 && (
                      <div
                        className="flex items-center gap-0.5 mr-1.5 font-mono-meta text-[10px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <button
                          type="button"
                          disabled={sibIdx <= 0}
                          onClick={() => onSwitchBranch(siblings[sibIdx - 1])}
                          className="p-0.5 disabled:opacity-30 cursor-pointer"
                          title="Previous take"
                        >
                          <ChevronLeft size={12} />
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
                          <ChevronRight size={12} />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => startEdit(msg)}
                      title="Edit passage"
                      className="p-1 rounded transition-colors cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <Pencil size={12} />
                    </button>

                    {!isUser && (
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onRegenerateMessage(msg.id)}
                        title="Write alternate take (creates branch)"
                        className="p-1 rounded transition-colors cursor-pointer disabled:opacity-30"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <RotateCcw size={12} />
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
                      title="Delete passage"
                      className="p-1 rounded transition-colors cursor-pointer disabled:opacity-30"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Passage Content or Inline Editor */}
                {isEditing ? (
                  <div className="space-y-2.5">
                    <textarea
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      rows={Math.max(3, Math.min(14, editDraft.split("\n").length + 2))}
                      className="w-full rounded-md px-3.5 py-3 manuscript-prose focus:outline-none resize-y"
                      style={{
                        background: "var(--bg-surface-solid)",
                        border: "1px solid var(--border-accent)",
                      }}
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded text-xs cursor-pointer"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEdit(msg.id)}
                        className="flex items-center gap-1 px-3 py-1 rounded text-xs font-medium cursor-pointer"
                        style={{
                          background: "var(--accent)",
                          color: "#111113",
                        }}
                      >
                        <Check size={12} />
                        Save Edit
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
          })}

          {/* Active Streaming Passage */}
          {isStreaming && (
            <section className="animate-passage">
              <div className="flex items-center gap-2 mb-2 font-mono-meta text-[10px] uppercase tracking-[0.16em]">
                <span style={{ color: "var(--accent)" }}>
                  Writing · {streamingProvider === "gemini" ? "Gemini" : "Local"}
                </span>
              </div>
              <div className="manuscript-prose">
                {streamingText ? (
                  <>
                    {renderParagraphs(streamingText)}
                    <span className="streaming-cursor" />
                  </>
                ) : (
                  <p className="italic" style={{ color: "var(--ink-muted)" }}>
                    Listening to the scene<span className="streaming-cursor" />
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        <div ref={bottomRef} className="h-4" />
      </article>
    </div>
  );
}
