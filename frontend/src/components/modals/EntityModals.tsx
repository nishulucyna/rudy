import { useState } from "react";
import { GitMerge, Trash2, X } from "lucide-react";
import type { Character, LoreEntry, Place, Story } from "../../types";

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-backdrop"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[86vh] rounded-lg flex flex-col overflow-hidden polaroid-card animate-modal"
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
            <h2 className="font-display text-2xl italic font-normal">{title}</h2>
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
                {subtitle}
              </p>
            )}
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
        <div className="p-6 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-hairline)",
};

/* --- Story & Writing Voice Modal --- */
export function StoryModal({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Story | null;
  onSave: (data: Partial<Story> & { title: string }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initial?.title || "");
  const [protagonistName, setProtagonistName] = useState(initial?.protagonist_name || "");
  const [premise, setPremise] = useState(initial?.premise || "");
  const [pov, setPov] = useState(initial?.pov || "third_limited");
  const [tense, setTense] = useState(initial?.tense || "past");
  const [proseLength, setProseLength] = useState(initial?.prose_length || "medium");
  const [dialogueDensity, setDialogueDensity] = useState(initial?.dialogue_density || "balanced");
  const [descriptionDensity, setDescriptionDensity] = useState(
    initial?.description_density || "atmospheric",
  );
  const [pacing, setPacing] = useState(initial?.pacing || "measured");
  const [tone, setTone] = useState(initial?.tone || "intimate_cinematic");
  const [continuityMode, setContinuityMode] = useState(initial?.continuity_mode || "strict");
  const [characterAutonomy, setCharacterAutonomy] = useState(
    initial?.character_autonomy || "high",
  );
  const [customInstructions, setCustomInstructions] = useState(initial?.custom_instructions || "");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        protagonist_name: protagonistName.trim(),
        premise: premise.trim(),
        pov,
        tense,
        prose_length: proseLength,
        dialogue_density: dialogueDensity,
        description_density: descriptionDensity,
        pacing,
        tone,
        continuity_mode: continuityMode,
        character_autonomy: characterAutonomy,
        custom_instructions: customInstructions.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? "Voice & Tone" : "New Story"}
      subtitle="Shape how this story sounds and remembers."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Title *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Late November in Rain"
              className="w-full px-3 py-2 rounded text-sm focus:outline-none"
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Your Protagonist
            </label>
            <input
              value={protagonistName}
              onChange={(e) => setProtagonistName(e.target.value)}
              placeholder="Optional name"
              className="w-full px-3 py-2 rounded text-sm focus:outline-none"
              style={inputStyle}
            />
          </div>
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Premise
          </label>
          <textarea
            rows={2}
            value={premise}
            onChange={(e) => setPremise(e.target.value)}
            placeholder="Where the story begins, and what quietly pulls it forward…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none resize-none"
            style={inputStyle}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            {
              label: "Perspective",
              value: pov,
              set: setPov,
              options: [
                ["third_limited", "Third Limited"],
                ["first_person", "First Person"],
                ["third_omniscient", "Third Cinematic"],
                ["second_person", "Second Person"],
              ],
            },
            {
              label: "Tense",
              value: tense,
              set: setTense,
              options: [
                ["past", "Past"],
                ["present", "Present"],
              ],
            },
            {
              label: "Length",
              value: proseLength,
              set: setProseLength,
              options: [
                ["short", "Short"],
                ["medium", "Medium"],
                ["long", "Long"],
                ["very_long", "Very Long"],
              ],
            },
            {
              label: "Dialogue",
              value: dialogueDensity,
              set: setDialogueDensity,
              options: [
                ["sparse", "Sparse"],
                ["balanced", "Balanced"],
                ["heavy", "Dialogue-Heavy"],
              ],
            },
            {
              label: "Description",
              value: descriptionDensity,
              set: setDescriptionDensity,
              options: [
                ["minimal", "Minimal"],
                ["atmospheric", "Atmospheric"],
                ["lush", "Lush"],
              ],
            },
            {
              label: "Pacing",
              value: pacing,
              set: setPacing,
              options: [
                ["slow", "Slow"],
                ["measured", "Measured"],
                ["fast", "Fast"],
              ],
            },
            {
              label: "Tone",
              value: tone,
              set: setTone,
              options: [
                ["intimate_cinematic", "Intimate"],
                ["realistic", "Realistic"],
                ["romantic", "Longing"],
                ["bleak", "Bleak"],
                ["dark_fantasy", "Dark Fantasy"],
                ["humorous", "Dry Humor"],
              ],
            },
            {
              label: "Continuity",
              value: continuityMode,
              set: setContinuityMode,
              options: [
                ["strict", "Strict"],
                ["flexible", "Flexible"],
              ],
            },
            {
              label: "Autonomy",
              value: characterAutonomy,
              set: setCharacterAutonomy,
              options: [
                ["high", "High"],
                ["medium", "Medium"],
                ["low", "Low"],
              ],
            },
          ].map((field) => (
            <div key={field.label}>
              <label
                className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                {field.label}
              </label>
              <select
                value={field.value}
                onChange={(e) => field.set(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded text-xs focus:outline-none"
                style={inputStyle}
              >
                {field.options.map(([val, text]) => (
                  <option key={val} value={val}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Style Notes
          </label>
          <textarea
            rows={2}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="e.g. Favor silence and subtext over exposition…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none resize-none"
            style={inputStyle}
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (
                  window.confirm(
                    `Permanently delete "${initial.title}" and all its scenes, passages, cast, and notes from the database?`,
                  )
                ) {
                  await onDelete();
                  onClose();
                }
              }}
              className="flex items-center gap-1 text-xs cursor-pointer"
              style={{ color: "var(--danger)" }}
            >
              <Trash2 size={13} /> Delete Story
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded text-xs cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="px-4 py-2 rounded text-xs font-medium cursor-pointer disabled:opacity-40 btn-mono-primary"
            >
              {saving ? "Saving…" : initial ? "Save" : "Create"}
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

/* --- Character Modal --- */
export function CharacterModal({
  initial,
  otherCharacters,
  onSave,
  onMergeDuplicate,
  onDelete,
  onClose,
}: {
  initial: Character | null;
  otherCharacters?: Character[];
  onSave: (data: Partial<Character> & { name: string }) => Promise<void>;
  onMergeDuplicate?: (duplicateId: string) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [aliases, setAliases] = useState((initial?.aliases || []).join(", "));
  const [role, setRole] = useState(initial?.role || "companion");
  const [staticCore, setStaticCore] = useState(initial?.static_core || "");
  const [dynamicState, setDynamicState] = useState(initial?.dynamic_state || "");
  const [relationships, setRelationships] = useState(initial?.relationships || "");
  const [alwaysInclude, setAlwaysInclude] = useState(initial?.always_include || false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave({
      name: name.trim(),
      aliases: aliases
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      role,
      static_core: staticCore.trim(),
      dynamic_state: dynamicState.trim(),
      relationships: relationships.trim(),
      always_include: alwaysInclude,
    });
    onClose();
  };

  const handleMerge = async () => {
    if (!initial || !onMergeDuplicate || !mergeTargetId) return;
    const dup = (otherCharacters || []).find((c) => c.id === mergeTargetId);
    if (!dup) return;
    if (
      !window.confirm(
        `Merge "${dup.name}" into "${initial.name}"? "${dup.name}" will be kept as an alias and its notes, relationships, and scene presence will be combined into this profile.`,
      )
    ) {
      return;
    }
    setMerging(true);
    setMergeError(null);
    try {
      await onMergeDuplicate(mergeTargetId);
      onClose();
    } catch (err) {
      setMergeError(err instanceof Error ? err.message : "Could not merge profiles");
    } finally {
      setMerging(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? initial.name : "New Character"}
      subtitle="Who they always are, and how the last scene left them."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Name *
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded text-sm focus:outline-none"
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 rounded text-sm focus:outline-none"
              style={inputStyle}
            >
              <option value="protagonist">Protagonist</option>
              <option value="companion">Co-lead</option>
              <option value="npc">Supporting</option>
              <option value="antagonist">Antagonist</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Nicknames / Aliases
          </label>
          <input
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="Comma-separated"
            className="w-full px-3 py-2 rounded text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Core (Voice, Presence, History)
          </label>
          <textarea
            rows={4}
            value={staticCore}
            onChange={(e) => setStaticCore(e.target.value)}
            placeholder="How they speak, what they carry, flaws, temperament…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Current State
          </label>
          <textarea
            rows={2}
            value={dynamicState}
            onChange={(e) => setDynamicState(e.target.value)}
            placeholder="Mood, exhaustion, immediate tension…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Relationships
          </label>
          <textarea
            rows={2}
            value={relationships}
            onChange={(e) => setRelationships(e.target.value)}
            placeholder="Unspoken ties with others in the story…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
          <input
            type="checkbox"
            checked={alwaysInclude}
            onChange={(e) => setAlwaysInclude(e.target.checked)}
          />
          Keep pinned in every scene
        </label>

        {initial && onMergeDuplicate && otherCharacters && otherCharacters.length > 0 && (
          <div
            className="pt-2.5"
            style={{ borderTop: "1px solid var(--border-hairline)" }}
          >
            <button
              type="button"
              onClick={() => {
                setMergeOpen((v) => !v);
                setMergeError(null);
              }}
              className="flex items-center gap-1.5 font-mono-meta text-[10px] uppercase tracking-[0.14em] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <GitMerge size={11} />
              <span>{mergeOpen ? "Hide duplicate merge" : "Merge duplicate profile…"}</span>
            </button>

            {mergeOpen && (
              <div
                className="mt-2.5 p-3 rounded space-y-2.5"
                style={{
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-hairline)",
                }}
              >
                <p className="text-[11px] leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                  Combine an earlier or duplicate card into{" "}
                  <span style={{ color: "var(--ink-primary)" }}>{initial.name}</span>. Its old name
                  becomes an alias and its scene presence and relationships are preserved.
                </p>
                <div className="flex items-center gap-2">
                  <select
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded text-xs focus:outline-none"
                    style={{
                      background: "var(--bg-surface-solid)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    <option value="">Choose duplicate profile…</option>
                    {otherCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.tier === "passing" ? " (in passing)" : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!mergeTargetId || merging}
                    onClick={handleMerge}
                    className="px-3 py-1.5 rounded text-xs cursor-pointer disabled:opacity-40"
                    style={{
                      border: "1px solid var(--border-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    {merging ? "Merging…" : "Merge"}
                  </button>
                </div>
                {mergeError && (
                  <p className="text-[11px]" style={{ color: "var(--danger)" }}>
                    {mergeError}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete "${initial.name}"?`)) {
                  await onDelete();
                  onClose();
                }
              }}
              className="flex items-center gap-1 text-xs cursor-pointer"
              style={{ color: "var(--danger)" }}
            >
              <Trash2 size={13} /> Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded text-xs cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary">
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

/* --- Place Modal --- */
export function PlaceModal({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Place | null;
  onSave: (data: Partial<Place> & { name: string }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [aliases, setAliases] = useState((initial?.aliases || []).join(", "));
  const [description, setDescription] = useState(initial?.description || "");
  const [atmosphere, setAtmosphere] = useState(initial?.atmosphere || "");
  const [rulesOrNotes, setRulesOrNotes] = useState(initial?.rules_or_notes || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave({
      name: name.trim(),
      aliases: aliases
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      description: description.trim(),
      atmosphere: atmosphere.trim(),
      rules_or_notes: rulesOrNotes.trim(),
    });
    onClose();
  };

  return (
    <ModalFrame
      title={initial ? initial.name : "New Place"}
      subtitle="Light, geometry, and atmosphere."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Place Name *
          </label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Platform Four"
            className="w-full px-3 py-2 rounded text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Aliases
          </label>
          <input
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            className="w-full px-3 py-2 rounded text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Details
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What you see when you step inside…"
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Atmosphere
          </label>
          <input
            value={atmosphere}
            onChange={(e) => setAtmosphere(e.target.value)}
            placeholder="Sound, light, weather…"
            className="w-full px-3 py-2 rounded text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Continuity Notes
          </label>
          <textarea
            rows={2}
            value={rulesOrNotes}
            onChange={(e) => setRulesOrNotes(e.target.value)}
            className="w-full px-3 py-2 rounded text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete "${initial.name}"?`)) {
                  await onDelete();
                  onClose();
                }
              }}
              className="flex items-center gap-1 text-xs cursor-pointer"
              style={{ color: "var(--danger)" }}
            >
              <Trash2 size={13} /> Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3.5 py-2 rounded text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary">
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

/* --- Lore Modal --- */
export function LoreModal({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: LoreEntry | null;
  onSave: (data: Partial<LoreEntry> & { title: string }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initial?.title || "");
  const [category, setCategory] = useState(initial?.category || "lore");
  const [status, setStatus] = useState<"canonical" | "temporary" | "historical">(
    initial?.status || "canonical",
  );
  const [keywords, setKeywords] = useState((initial?.keywords || []).join(", "));
  const [content, setContent] = useState(initial?.content || "");
  const [pinned, setPinned] = useState(initial?.pinned || false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSave({
      title: title.trim(),
      category,
      status,
      keywords: keywords
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      content: content.trim(),
      pinned,
    });
    onClose();
  };

  return (
    <ModalFrame
      title={initial ? initial.title : "New World Note"}
      subtitle="Facts, promises, and objects remembered when mentioned."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Title *
          </label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. The Silver Lighter"
            className="w-full px-3 py-2 rounded text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Kind
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded text-xs focus:outline-none"
              style={inputStyle}
            >
              <option value="lore">World Note</option>
              <option value="event">Event</option>
              <option value="item">Object</option>
              <option value="faction">Group</option>
              <option value="rule">Rule</option>
            </select>
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Persistence
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "canonical" | "temporary" | "historical")}
              className="w-full px-3 py-2 rounded text-xs focus:outline-none"
              style={inputStyle}
            >
              <option value="canonical">Canonical</option>
              <option value="temporary">Temporary</option>
              <option value="historical">Archived</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Trigger Words (comma-separated)
          </label>
          <input
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            className="w-full px-3 py-2 rounded text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Details
          </label>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full px-3 py-2 rounded text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>
        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Always keep in memory
        </label>
        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete "${initial.title}"?`)) {
                  await onDelete();
                  onClose();
                }
              }}
              className="flex items-center gap-1 text-xs cursor-pointer"
              style={{ color: "var(--danger)" }}
            >
              <Trash2 size={13} /> Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3.5 py-2 rounded text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary">
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

/* --- New Scene Modal --- */
export function NewSceneModal({
  places,
  characters,
  onSave,
  onClose,
}: {
  places: Place[];
  characters: Character[];
  onSave: (data: {
    title: string;
    place_id: string | null;
    present_character_ids: string[];
    time_atmosphere: string;
    tension_note: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [placeId, setPlaceId] = useState<string>("");
  const [presentIds, setPresentIds] = useState<string[]>([]);
  const [timeAtmo, setTimeAtmo] = useState("");
  const [tension, setTension] = useState("");

  const toggleId = (id: string) =>
    setPresentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSave({
      title: title.trim(),
      place_id: placeId || null,
      present_character_ids: presentIds,
      time_atmosphere: timeAtmo.trim(),
      tension_note: tension.trim(),
    });
    onClose();
  };

  return (
    <ModalFrame
      title="New Frame"
      subtitle="Everything prior remains quietly remembered."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Scene Title *
          </label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. The Walk Home"
            className="w-full px-3 py-2 rounded text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Place
            </label>
            <select
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
              className="w-full px-3 py-2 rounded text-xs focus:outline-none"
              style={inputStyle}
            >
              <option value="">Unset</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Time & Weather
            </label>
            <input
              value={timeAtmo}
              onChange={(e) => setTimeAtmo(e.target.value)}
              placeholder="e.g. Dusk · Damp pavement"
              className="w-full px-3 py-2 rounded text-xs focus:outline-none"
              style={inputStyle}
            />
          </div>
        </div>
        {characters.length > 0 && (
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1.5" style={{ color: "var(--ink-muted)" }}>
              Present
            </label>
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => {
                const active = presentIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleId(c.id)}
                    className="px-2.5 py-1 rounded text-xs cursor-pointer"
                    style={{
                      background: active ? "var(--ink-primary)" : "var(--bg-elevated)",
                      color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
                      border: "1px solid var(--border-hairline)",
                    }}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Opening Tension
          </label>
          <textarea
            rows={2}
            value={tension}
            onChange={(e) => setTension(e.target.value)}
            className="w-full px-3 py-2 rounded text-xs focus:outline-none resize-none"
            style={inputStyle}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded text-xs font-medium cursor-pointer btn-mono-primary">
            Open Scene
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
