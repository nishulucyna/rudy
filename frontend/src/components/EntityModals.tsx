import { useState } from "react";
import { Trash2, X } from "lucide-react";
import type { Character, LoreEntry, Place, Story } from "../types";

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.58)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[86vh] rounded-xl flex flex-col overflow-hidden"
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
  onClose,
}: {
  initial: Story | null;
  onSave: (data: Partial<Story> & { title: string }) => Promise<void>;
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
      title={initial ? "Writing Voice & Story Settings" : "New Story Universe"}
      subtitle="Each story maintains its own isolated cast, places, canon, and literary voice."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Story Title *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Late November in Rain"
              className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
              style={inputStyle}
            />
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Your Protagonist Name
            </label>
            <input
              value={protagonistName}
              onChange={(e) => setProtagonistName(e.target.value)}
              placeholder="Rudy will never speak for them"
              className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
              style={inputStyle}
            />
          </div>
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Premise / Emotional Core
          </label>
          <textarea
            rows={2}
            value={premise}
            onChange={(e) => setPremise(e.target.value)}
            placeholder="A short anchor for the world and central tension…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none resize-none"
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
                ["past", "Past Tense"],
                ["present", "Present Tense"],
              ],
            },
            {
              label: "Prose Length",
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
                ["slow", "Slow & Quiet"],
                ["measured", "Measured"],
                ["fast", "Fast"],
              ],
            },
            {
              label: "Tone",
              value: tone,
              set: setTone,
              options: [
                ["intimate_cinematic", "Intimate Cinematic"],
                ["realistic", "Realistic"],
                ["romantic", "Romantic / Longing"],
                ["bleak", "Bleak / Weighty"],
                ["dark_fantasy", "Dark Fantasy"],
                ["humorous", "Dry Humor"],
              ],
            },
            {
              label: "Continuity",
              value: continuityMode,
              set: setContinuityMode,
              options: [
                ["strict", "Strict Canon"],
                ["flexible", "Flexible"],
              ],
            },
            {
              label: "Cast Autonomy",
              value: characterAutonomy,
              set: setCharacterAutonomy,
              options: [
                ["high", "High (Independent)"],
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
                className="w-full px-2.5 py-1.5 rounded-md text-xs focus:outline-none"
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
            Custom Writing Rules (Optional)
          </label>
          <textarea
            rows={2}
            value={customInstructions}
            onChange={(e) => setCustomInstructions(e.target.value)}
            placeholder="e.g. Avoid melodramatic clichés, favor subtext over exposition, keep dialogue grounded…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none resize-none"
            style={inputStyle}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-md text-xs cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="px-4 py-2 rounded-md text-xs font-medium cursor-pointer disabled:opacity-40"
            style={{ background: "var(--accent)", color: "#111113" }}
          >
            {saving ? "Saving…" : initial ? "Save Changes" : "Create Story"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

/* --- Character Modal --- */
export function CharacterModal({
  initial,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Character | null;
  onSave: (data: Partial<Character> & { name: string }) => Promise<void>;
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

  return (
    <ModalFrame
      title={initial ? initial.name : "New Character"}
      subtitle="Separate timeless personality (Core) from current mood, injuries, or active goals (State)."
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
              className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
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
              className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
              style={inputStyle}
            >
              <option value="protagonist">Protagonist</option>
              <option value="companion">Companion / Co-lead</option>
              <option value="npc">Supporting / NPC</option>
              <option value="antagonist">Antagonist</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Aliases / Trigger Names (comma-separated)
          </label>
          <input
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="Nicknames that pull this character into context when mentioned"
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Static Core (Canonical — Never Auto-Overwritten)
          </label>
          <textarea
            rows={4}
            value={staticCore}
            onChange={(e) => setStaticCore(e.target.value)}
            placeholder="Voice, speech cadence, core values, flaws, physical presence, backstory…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>

        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Dynamic State (Evolves Scene to Scene)
          </label>
          <textarea
            rows={2}
            value={dynamicState}
            onChange={(e) => setDynamicState(e.target.value)}
            placeholder="Current mood, exhaustion, secrets held right now, immediate goal…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none"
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
            placeholder="History, unspoken tension, loyalties with other characters…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
          <input
            type="checkbox"
            checked={alwaysInclude}
            onChange={(e) => setAlwaysInclude(e.target.checked)}
          />
          Always pin in context (even if not explicitly staged in the room)
        </label>

        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete character "${initial.name}"?`)) {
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
              className="px-3.5 py-2 rounded-md text-xs cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md text-xs font-medium cursor-pointer"
              style={{ background: "var(--accent)", color: "#111113" }}
            >
              Save Character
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
      subtitle="Locations ground sensory details and auto-trigger whenever mentioned in dialogue."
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
            placeholder="e.g. The Upstairs Kitchen on Elm"
            className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Aliases (comma-separated)
          </label>
          <input
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Sensory Description
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Lighting, layout, textures, objects that matter…"
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Atmosphere / Soundscape
          </label>
          <input
            value={atmosphere}
            onChange={(e) => setAtmosphere(e.target.value)}
            placeholder="e.g. Distant train hum, warm stove light, cool draft by the balcony door"
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Rules / Continuity Notes
          </label>
          <textarea
            rows={2}
            value={rulesOrNotes}
            onChange={(e) => setRulesOrNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete place "${initial.name}"?`)) {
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
            <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-md text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-md text-xs font-medium cursor-pointer" style={{ background: "var(--accent)", color: "#111113" }}>
              Save Place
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
      title={initial ? initial.title : "New Lore / Canon Entry"}
      subtitle="Triggered deterministically by keywords (zero VRAM cost) or pinned globally."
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
            placeholder="e.g. The Broken Watch, The Pact of Winter…"
            className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
              style={inputStyle}
            >
              <option value="lore">World Lore</option>
              <option value="event">Established Event</option>
              <option value="item">Object / Artifact</option>
              <option value="faction">Faction / Family</option>
              <option value="rule">World Rule</option>
            </select>
          </div>
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Memory Category
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "canonical" | "temporary" | "historical")}
              className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
              style={inputStyle}
            >
              <option value="canonical">Canonical (Protected)</option>
              <option value="temporary">Temporary</option>
              <option value="historical">Historical (Archive Only)</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Trigger Keywords (comma-separated)
          </label>
          <input
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Words that pull this entry into the prompt when mentioned"
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div>
          <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
            Canonical Facts
          </label>
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full px-3 py-2 rounded-md text-xs leading-relaxed focus:outline-none"
            style={inputStyle}
          />
        </div>
        <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Pin in every scene (world rules & core facts)
        </label>
        <div className="flex items-center justify-between pt-2">
          {initial && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                if (window.confirm(`Delete lore "${initial.title}"?`)) {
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
            <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-md text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-md text-xs font-medium cursor-pointer" style={{ background: "var(--accent)", color: "#111113" }}>
              Save Entry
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
      title="New Scene"
      subtitle="Prior committed scene summaries stay in memory automatically."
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
            className="w-full px-3 py-2 rounded-md text-sm focus:outline-none"
            style={inputStyle}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1" style={{ color: "var(--ink-muted)" }}>
              Location
            </label>
            <select
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
              className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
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
              Time & Atmosphere
            </label>
            <input
              value={timeAtmo}
              onChange={(e) => setTimeAtmo(e.target.value)}
              placeholder="e.g. Dusk · Damp pavement"
              className="w-full px-3 py-2 rounded-md text-xs focus:outline-none"
              style={inputStyle}
            />
          </div>
        </div>
        {characters.length > 0 && (
          <div>
            <label className="block font-mono-meta text-[10px] uppercase tracking-wider mb-1.5" style={{ color: "var(--ink-muted)" }}>
              Who Is Present?
            </label>
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => {
                const active = presentIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleId(c.id)}
                    className="px-2.5 py-1 rounded-full text-xs cursor-pointer"
                    style={{
                      background: active ? "var(--accent-soft)" : "var(--bg-hover)",
                      color: active ? "var(--accent)" : "var(--ink-secondary)",
                      border: active
                        ? "1px solid var(--border-accent)"
                        : "1px solid var(--border-hairline)",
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
            Opening Tension (Optional)
          </label>
          <textarea
            rows={2}
            value={tension}
            onChange={(e) => setTension(e.target.value)}
            className="w-full px-3 py-2 rounded-md text-xs focus:outline-none resize-none"
            style={inputStyle}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-md text-xs cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded-md text-xs font-medium cursor-pointer" style={{ background: "var(--accent)", color: "#111113" }}>
            Open Scene
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
