import { useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { api } from "../../api/client";
import type { CanonProposal, ProviderKind, Scene } from "../../types";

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
    let cancelled = false;
    api
      .listProposals(scene.id)
      .then((list) => {
        if (cancelled) return;
        setProposals(list);
        const map: Record<string, string> = {};
        list.forEach((p) => {
          map[p.id] = p.proposed_content;
        });
        setEdits(map);
      })
      .catch(() => {
        // ignore transient error if closed
      });
    return () => {
      cancelled = true;
    };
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
      setError(err instanceof Error ? err.message : "Failed to draft scene summary");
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] rounded-lg flex flex-col overflow-hidden polaroid-card animate-modal"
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
            <h2 className="font-display text-2xl italic font-normal">
              Archive Frame {String(scene.scene_number).padStart(2, "0")}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Review and approve what carries forward into long-term memory.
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
          <div
            className="p-3.5 rounded flex flex-wrap items-center justify-between gap-3"
            style={{
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <div className="inline-flex items-center gap-1 font-mono-meta text-[10px] tracking-wider">
              <button
                type="button"
                onClick={() => setProvider("ollama")}
                className="px-2 py-1 rounded cursor-pointer"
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
                onClick={() => setProvider("gemini")}
                className="px-2 py-1 rounded cursor-pointer"
                style={{
                  background: provider === "gemini" ? "var(--bg-active)" : "transparent",
                  color: provider === "gemini" ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                API
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleDraft}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium cursor-pointer disabled:opacity-50 btn-mono-primary"
            >
              {loading && <Loader2 size={13} className="animate-spin" />}
              <span>{proposals.length ? "Re-draft" : "Draft Summary & Updates"}</span>
            </button>
          </div>

          {error && (
            <div
              className="px-3.5 py-2.5 rounded text-xs polaroid-card"
              style={{ borderColor: "var(--danger)" }}
            >
              {error}
            </div>
          )}

          {proposals.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
              Draft a summary to review proposed updates before saving them.
            </div>
          ) : (
            <div className="space-y-3.5">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded space-y-2.5 polaroid-card"
                  style={{
                    borderColor:
                      p.status === "approved"
                        ? "var(--border-accent)"
                        : "var(--border-hairline)",
                    opacity: p.status === "rejected" ? 0.45 : 1,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-mono-meta text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded"
                        style={{
                          background: "var(--bg-hover)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        {p.target_type.replace("_", " ")}
                      </span>
                      <span className="font-display text-base italic">{p.title}</span>
                    </div>
                    <span
                      className="font-mono-meta text-[10px] uppercase tracking-wider"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {p.status}
                    </span>
                  </div>

                  <textarea
                    rows={3}
                    disabled={p.status !== "pending"}
                    value={edits[p.id] ?? p.proposed_content}
                    onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none resize-y"
                    style={{
                      background: "var(--bg-elevated)",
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
                        className="flex items-center gap-1 px-3 py-1 rounded text-xs font-medium cursor-pointer btn-mono-primary"
                      >
                        <Check size={12} /> Approve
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
