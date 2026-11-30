import { useEffect, useState } from "react";
import { BookMarked, Check, Cpu, Loader2, Sparkles, X } from "lucide-react";
import { api } from "../api/client";
import type { CanonProposal, ProviderKind, Scene } from "../types";

interface CommitSceneModalProps {
  scene: Scene;
  defaultProvider: ProviderKind;
  geminiConfigured: boolean;
  onClose: () => void;
  onCanonUpdated: () => Promise<void>;
}

export function CommitSceneModal({
  scene,
  defaultProvider,
  geminiConfigured,
  onClose,
  onCanonUpdated,
}: CommitSceneModalProps) {
  const [provider, setProvider] = useState<ProviderKind>(
    geminiConfigured ? "gemini" : defaultProvider,
  );
  const [proposals, setProposals] = useState<CanonProposal[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listProposals(scene.id).then((list) => {
      setProposals(list);
      const map: Record<string, string> = {};
      list.forEach((p) => {
        map[p.id] = p.proposed_content;
      });
      setEdits(map);
    });
  }, [scene.id]);

  const handleDraft = async () => {
    setLoading(true);
    setError(null);
    try {
      const drafted = await api.proposeSceneCommit(scene.id, provider);
      setProposals(drafted);
      const map: Record<string, string> = {};
      drafted.forEach((p) => {
        map[p.id] = p.proposed_content;
      });
      setEdits(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draft scene commit");
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (p: CanonProposal, status: "approved" | "rejected") => {
    try {
      const updated = await api.decideProposal(p.id, status, edits[p.id] ?? p.proposed_content);
      setProposals((prev) => prev.map((item) => (item.id === p.id ? updated : item)));
      if (status === "approved") {
        await onCanonUpdated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save decision");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.6)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] rounded-xl flex flex-col overflow-hidden"
        style={{
          background: "var(--bg-surface-solid)",
          border: "1px solid var(--border-strong)",
          boxShadow: "var(--shadow-float)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 flex items-start justify-between"
          style={{ borderBottom: "1px solid var(--border-hairline)" }}
        >
          <div>
            <h2 className="font-display text-2xl italic font-normal flex items-center gap-2">
              <BookMarked size={18} style={{ color: "var(--accent)" }} />
              Commit Scene {String(scene.scene_number).padStart(2, "0")}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Draft a chronological summary & memory updates. Nothing touches canonical memory until you approve it.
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

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Draft Controls */}
          <div
            className="p-3.5 rounded-lg flex flex-wrap items-center justify-between gap-3"
            style={{
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <div className="flex items-center gap-2">
              <span className="font-mono-meta text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                Archivist Model
              </span>
              <div
                className="inline-flex p-0.5 rounded-md"
                style={{ border: "1px solid var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setProvider("ollama")}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono-meta cursor-pointer"
                  style={{
                    background: provider === "ollama" ? "var(--bg-active)" : "transparent",
                    color: provider === "ollama" ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  <Cpu size={11} /> Local
                </button>
                <button
                  type="button"
                  onClick={() => setProvider("gemini")}
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono-meta cursor-pointer"
                  style={{
                    background: provider === "gemini" ? "var(--bg-active)" : "transparent",
                    color: provider === "gemini" ? "var(--accent)" : "var(--ink-muted)",
                  }}
                >
                  <Sparkles size={11} /> Gemini
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleDraft}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{ background: "var(--accent)", color: "#111113" }}
            >
              {loading && <Loader2 size={13} className="animate-spin" />}
              <span>{proposals.length ? "Re-draft Proposals" : "Draft Summary & Canon Updates"}</span>
            </button>
          </div>

          {error && (
            <div
              className="px-3.5 py-2.5 rounded-md text-xs"
              style={{
                background: "rgba(201, 111, 107, 0.14)",
                border: "1px solid rgba(201, 111, 107, 0.35)",
              }}
            >
              {error}
            </div>
          )}

          {proposals.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
              Click “Draft Summary & Canon Updates” to inspect proposed memory updates for this scene.
            </div>
          ) : (
            <div className="space-y-3.5">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-lg space-y-2.5"
                  style={{
                    background: "var(--bg-elevated)",
                    border:
                      p.status === "approved"
                        ? "1px solid var(--success)"
                        : p.status === "rejected"
                          ? "1px solid var(--border-hairline)"
                          : "1px solid var(--border-accent)",
                    opacity: p.status === "rejected" ? 0.55 : 1,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-mono-meta text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {p.target_type.replace("_", " ")}
                      </span>
                      <span className="text-sm font-medium">{p.title}</span>
                    </div>
                    <span
                      className="font-mono-meta text-[10px] uppercase tracking-wider"
                      style={{
                        color:
                          p.status === "approved"
                            ? "var(--success)"
                            : p.status === "rejected"
                              ? "var(--ink-muted)"
                              : "var(--accent)",
                      }}
                    >
                      {p.status}
                    </span>
                  </div>

                  <textarea
                    rows={3}
                    disabled={p.status !== "pending"}
                    value={edits[p.id] ?? p.proposed_content}
                    onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none resize-y"
                    style={{
                      background: "var(--bg-surface-solid)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  />

                  {p.status === "pending" && (
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleDecision(p, "rejected")}
                        className="px-2.5 py-1 rounded text-xs cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(p, "approved")}
                        className="flex items-center gap-1 px-3 py-1 rounded text-xs font-medium cursor-pointer"
                        style={{ background: "var(--success)", color: "#111113" }}
                      >
                        <Check size={12} /> Approve into Canon
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
