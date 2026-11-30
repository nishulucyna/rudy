from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass, field
from typing import Any

from .database import estimate_tokens, get_all_settings, parse_json_list


POV_DESCRIPTIONS = {
    "third_limited": "Third-person limited perspective, closely grounded in the immediate sensory and emotional reality of the scene.",
    "first_person": "First-person perspective when narrating the protagonist, keeping the surrounding world vivid and immediate.",
    "third_omniscient": "Third-person cinematic perspective with subtle awareness of characters' unspoken tension.",
    "second_person": "Second-person perspective ('you'), immersive and direct.",
}

TENSE_DESCRIPTIONS = {
    "past": "Write in past tense.",
    "present": "Write in present tense.",
}

LENGTH_DESCRIPTIONS = {
    "short": "Keep replies concise and punchy (1–2 tight paragraphs).",
    "medium": "Write well-paced literary continuations (2–4 paragraphs).",
    "long": "Write richly developed continuations (4–6 paragraphs) allowing beats to breathe.",
    "very_long": "Write expansive, immersive novel-length continuations (6+ paragraphs) without padding.",
}

DIALOGUE_DESCRIPTIONS = {
    "sparse": "Dialogue should be sparse and understated; let silence, gesture, and atmosphere carry meaning.",
    "balanced": "Balance natural, character-specific dialogue with grounded action and interior texture.",
    "heavy": "Favor lively, character-driven dialogue with crisp beats and subtext.",
}

DESCRIPTION_DESCRIPTIONS = {
    "minimal": "Keep description lean and clean—only essential concrete details.",
    "atmospheric": "Use evocative, cinematic sensory detail (light, weather, sound, micro-expressions) without purple prose.",
    "lush": "Use rich, textured imagery and layered environmental storytelling.",
}

PACING_DESCRIPTIONS = {
    "slow": "Unspool scenes slowly; let pauses, glances, and quiet domestic beats linger.",
    "measured": "Maintain natural, unhurried pacing that advances the scene steadily.",
    "fast": "Keep momentum tight and reactive with brisk scene progression.",
}

TONE_DESCRIPTIONS = {
    "intimate_cinematic": "Intimate, emotionally honest, slightly melancholic and cinematic—grounded in human nuance rather than melodrama.",
    "realistic": "Grounded, realistic, emotionally credible with natural dialogue.",
    "bleak": "Stark, atmospheric, unsentimental, with quiet dread or weight.",
    "romantic": "Tender, charged with longing, attentive to small unspoken gestures.",
    "humorous": "Wry, observant, dry humor arising organically from character flaws.",
    "dark_fantasy": "Atmospheric, shadowed, mythic, tactile, and morally textured.",
}

CONTINUITY_DESCRIPTIONS = {
    "strict": "Strictly obey every canonical fact, character trait, injury, location detail, and relationship note supplied below. Never invent contradictions.",
    "flexible": "Respect established canon and character voices while allowing natural creative improvisation.",
}

AUTONOMY_DESCRIPTIONS = {
    "high": "Other characters have independent agendas, stubbornness, blind spots, and realistic pushback; they do not passively agree with the protagonist.",
    "medium": "Other characters react faithfully to their personalities while keeping narrative flow cooperative.",
    "low": "Other characters gently follow the protagonist's lead.",
}


STOPWORDS = {
    "about", "after", "again", "against", "almost", "along", "already", "always",
    "around", "asked", "because", "before", "being", "between", "could", "didnt",
    "doesnt", "doing", "down", "during", "every", "first", "found", "from", "going",
    "gonna", "great", "have", "having", "heard", "heres", "herself", "himself",
    "into", "just", "know", "later", "leave", "like", "little", "look", "looked",
    "looking", "made", "make", "maybe", "might", "more", "most", "much", "must",
    "never", "night", "nothing", "other", "over", "really", "right", "said",
    "saying", "should", "since", "slowly", "some", "something", "still", "tell",
    "than", "that", "their", "them", "then", "there", "these", "they", "thing",
    "think", "this", "those", "though", "through", "time", "told", "took", "turn",
    "turned", "under", "until", "very", "voice", "wait", "walked", "want", "wanted",
    "watch", "were", "what", "when", "where", "which", "while", "with", "without",
    "would", "youre", "your",
}


def _passage_length_directive(max_output_tokens: int) -> tuple[str, str]:
    """Translate the live Passage Length token budget into an explicit prose-length directive.

    Returns (prompt_directive, short_badge_label).
    """
    tok = max(200, min(2400, int(max_output_tokens)))
    if tok <= 300:
        lo = max(65, int(tok * 0.42))
        hi = max(115, int(tok * 0.66))
        return (
            f"Target passage length: a brief, crisp beat — 1 tight paragraph (~{lo}–{hi} words). "
            f"Keep it focused and land cleanly on a complete sentence well within the {tok}-token ceiling.",
            f"~{tok} tok · 1 ¶",
        )
    if tok <= 550:
        lo = int(tok * 0.46)
        hi = int(tok * 0.70)
        return (
            f"Target passage length: concise and taut — 2–3 compact paragraphs (~{lo}–{hi} words). "
            f"Advance one clear beat and finish cleanly on a complete sentence.",
            f"~{tok} tok · 2–3 ¶",
        )
    if tok <= 900:
        lo = int(tok * 0.48)
        hi = int(tok * 0.72)
        return (
            f"Target passage length: well-paced literary continuation — 3–4 full paragraphs (~{lo}–{hi} words). "
            f"Let dialogue, gesture, and atmosphere breathe, ending on a natural pause.",
            f"~{tok} tok · 3–4 ¶",
        )
    if tok <= 1350:
        lo = int(tok * 0.50)
        hi = int(tok * 0.74)
        return (
            f"Target passage length: richly developed continuation — 5–7 substantial paragraphs (~{lo}–{hi} words). "
            f"Unfold layered beats, sensory texture, and subtext rather than stopping early.",
            f"~{tok} tok · 5–7 ¶",
        )
    lo = int(tok * 0.52)
    hi = int(tok * 0.75)
    return (
        f"Target passage length: expansive chapter-length continuation — 7–10+ rich paragraphs (~{lo}–{hi} words). "
        f"Immerse deeply in setting, interiority, and multi-beat exchanges without padding or ending prematurely.",
        f"~{tok} tok · 7+ ¶",
    )


@dataclass
class ContextBucket:
    key: str
    label: str
    budget: int
    tokens: int
    content: str
    items: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "label": self.label,
            "budget": self.budget,
            "tokens": self.tokens,
            "content": self.content,
            "items": self.items,
        }


@dataclass
class CompiledContext:
    provider: str
    total_budget: int
    used_tokens: int
    system_prompt: str
    chat_messages: list[dict[str, str]]
    buckets: list[ContextBucket]

    def to_preview_dict(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "total_budget": self.total_budget,
            "used_tokens": self.used_tokens,
            "system_prompt": self.system_prompt,
            "turn_count": len(self.chat_messages),
            "buckets": [b.to_dict() for b in self.buckets],
        }


def get_active_branch_messages(conn: sqlite3.Connection, scene_id: str) -> list[dict[str, Any]]:
    """Walk the active branch from root to leaf for a scene."""
    rows = conn.execute(
        """
        SELECT id, scene_id, parent_id, role, content, provider, model, token_estimate, is_active_branch, created_at, updated_at
        FROM messages
        WHERE scene_id = ?
        ORDER BY created_at ASC
        """,
        (scene_id,),
    ).fetchall()
    if not rows:
        return []

    by_parent: dict[str | None, list[dict[str, Any]]] = {}
    for row in rows:
        item = dict(row)
        by_parent.setdefault(item["parent_id"], []).append(item)

    chain: list[dict[str, Any]] = []
    current_parent: str | None = None
    visited: set[str] = set()

    while True:
        children = by_parent.get(current_parent, [])
        if not children:
            break
        active = next((c for c in children if c["is_active_branch"]), children[-1])
        if active["id"] in visited:
            break
        visited.add(active["id"])
        active["sibling_ids"] = [c["id"] for c in children]
        active["sibling_index"] = active["sibling_ids"].index(active["id"])
        chain.append(active)
        current_parent = active["id"]

    return chain


def _truncate_to_tokens(text: str, max_tokens: int) -> str:
    if max_tokens <= 0:
        return ""
    if estimate_tokens(text) <= max_tokens:
        return text
    max_chars = max_tokens * 4
    clipped = text[:max_chars].rsplit(" ", 1)[0].strip()
    return clipped + "…" if clipped else text[:max_chars]


def _term_matches(haystack_lower: str, terms: list[str]) -> bool:
    for term in terms:
        cleaned = term.strip().lower()
        if not cleaned or len(cleaned) < 2:
            continue
        pattern = r"\b" + re.escape(cleaned) + r"\b"
        if re.search(pattern, haystack_lower):
            return True
    return False


def _extract_fts_terms(text: str) -> list[str]:
    words = re.findall(r"[A-Za-z][A-Za-z0-9'-]{3,}", text.lower())
    seen: list[str] = []
    for word in words:
        if word in STOPWORDS or word in seen:
            continue
        seen.append(word)
        if len(seen) >= 8:
            break
    return seen


def compile_scene_context(
    conn: sqlite3.Connection,
    scene_id: str,
    provider: str,
    total_budget: int,
    draft_input: str = "",
    exclude_message_id: str | None = None,
    max_output_tokens: int | None = None,
) -> CompiledContext:
    scene_row = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
    if scene_row is None:
        raise ValueError(f"Scene not found: {scene_id}")
    scene = dict(scene_row)

    story_row = conn.execute("SELECT * FROM stories WHERE id = ?", (scene["story_id"],)).fetchone()
    if story_row is None:
        raise ValueError(f"Story not found: {scene['story_id']}")
    story = dict(story_row)

    if max_output_tokens is None:
        app_cfg = get_all_settings(conn)
        try:
            max_output_tokens = int(app_cfg.get("max_output_tokens", "700"))
        except (TypeError, ValueError):
            max_output_tokens = 700
    max_out = max(200, min(2400, int(max_output_tokens)))

    # Budget allocation adapts dynamically to both context window and live Passage Length setting
    safe_total = max(2500, total_budget)
    reserve_output = min(max_out, int(safe_total * 0.35))
    usable = max(1600, safe_total - reserve_output)

    b_voice = min(600, int(usable * 0.10))
    b_scene = min(700, int(usable * 0.10))
    b_cast = min(1800, int(usable * 0.22))
    b_lore = min(1400, int(usable * 0.15))
    b_summaries = min(1400, int(usable * 0.12))
    b_turns = max(1000, usable - (b_voice + b_scene + b_cast + b_lore + b_summaries))

    active_chain = get_active_branch_messages(conn, scene_id)
    if exclude_message_id:
        active_chain = [m for m in active_chain if m["id"] != exclude_message_id]

    recent_text_parts = [m["content"] for m in active_chain[-4:]]
    if draft_input.strip():
        recent_text_parts.append(draft_input.strip())
    if scene["tension_note"]:
        recent_text_parts.append(scene["tension_note"])
    recent_haystack = "\n".join(recent_text_parts).lower()

    # 1. Voice & Rules bucket
    length_directive, length_badge = _passage_length_directive(max_out)
    protagonist_rule = (
        f"NEVER write dialogue, internal decisions, or unprompted physical actions for {story['protagonist_name']} (the user's protagonist) beyond what the user explicitly writes."
        if story["protagonist_name"].strip()
        else "NEVER write dialogue, internal decisions, or unprompted physical actions for the user's protagonist beyond what the user explicitly supplies."
    )
    voice_lines = [
        f"You are co-writing an interactive literary story titled \"{story['title']}\".",
        "Respond directly as the next story continuation—never add assistant preambles, meta commentary, or out-of-character notes.",
        POV_DESCRIPTIONS.get(story["pov"], POV_DESCRIPTIONS["third_limited"]),
        TENSE_DESCRIPTIONS.get(story["tense"], TENSE_DESCRIPTIONS["past"]),
        length_directive,
        DIALOGUE_DESCRIPTIONS.get(story["dialogue_density"], DIALOGUE_DESCRIPTIONS["balanced"]),
        DESCRIPTION_DESCRIPTIONS.get(story["description_density"], DESCRIPTION_DESCRIPTIONS["atmospheric"]),
        PACING_DESCRIPTIONS.get(story["pacing"], PACING_DESCRIPTIONS["measured"]),
        TONE_DESCRIPTIONS.get(story["tone"], TONE_DESCRIPTIONS["intimate_cinematic"]),
        CONTINUITY_DESCRIPTIONS.get(story["continuity_mode"], CONTINUITY_DESCRIPTIONS["strict"]),
        AUTONOMY_DESCRIPTIONS.get(story["character_autonomy"], AUTONOMY_DESCRIPTIONS["high"]),
        protagonist_rule,
    ]
    if story["premise"].strip():
        voice_lines.append(f"Story Premise: {story['premise'].strip()}")
    if story["custom_instructions"].strip():
        voice_lines.append(f"Author Style Notes: {story['custom_instructions'].strip()}")

    voice_text = _truncate_to_tokens("\n".join(voice_lines), b_voice)
    bucket_voice = ContextBucket(
        key="voice_and_rules",
        label="Voice & Rules",
        budget=b_voice,
        tokens=estimate_tokens(voice_text),
        content=voice_text,
        items=[story["pov"], story["tone"], length_badge],
    )

    # 2. Active Scene State bucket
    place_row = (
        conn.execute("SELECT * FROM places WHERE id = ?", (scene["place_id"],)).fetchone()
        if scene["place_id"]
        else None
    )
    present_ids = set(parse_json_list(scene["present_character_ids"]))
    all_chars = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM characters WHERE story_id = ? AND tier = 'canon' ORDER BY name ASC",
            (story["id"],),
        ).fetchall()
    ]
    present_names = [c["name"] for c in all_chars if c["id"] in present_ids]

    scene_lines = [f"Scene {scene['scene_number']:02d}: {scene['title']}"]
    scene_items: list[str] = [f"Scene {scene['scene_number']:02d}"]
    if place_row:
        place = dict(place_row)
        scene_items.append(place["name"])
        scene_lines.append(f"Current Location: {place['name']}")
        if place["description"]:
            scene_lines.append(f"Setting Details: {place['description']}")
        if place["atmosphere"]:
            scene_lines.append(f"Location Atmosphere: {place['atmosphere']}")
        if place["rules_or_notes"]:
            scene_lines.append(f"Location Notes: {place['rules_or_notes']}")
    if scene["time_atmosphere"]:
        scene_lines.append(f"Time & Atmosphere: {scene['time_atmosphere']}")
    if present_names:
        scene_lines.append(
            f"Physically Present in Scene: {', '.join(present_names)}. "
            "Do not make absent characters speak or act unless they naturally arrive or are contacted."
        )
    if scene["tension_note"]:
        scene_lines.append(f"Immediate Scene Focus / Tension: {scene['tension_note']}")

    scene_text = _truncate_to_tokens("\n".join(scene_lines), b_scene)
    bucket_scene = ContextBucket(
        key="active_scene",
        label="Active Scene",
        budget=b_scene,
        tokens=estimate_tokens(scene_text),
        content=scene_text,
        items=scene_items,
    )

    # 3. Active Cast bucket (present + always_include + mentioned)
    selected_chars: list[tuple[int, dict[str, Any], str]] = []
    for char in all_chars:
        aliases = parse_json_list(char["aliases"])
        terms = [char["name"], *aliases]
        is_present = char["id"] in present_ids
        is_pinned = bool(char["always_include"])
        is_mentioned = _term_matches(recent_haystack, terms)
        if is_present:
            selected_chars.append((0, char, "present"))
        elif is_pinned:
            selected_chars.append((1, char, "pinned"))
        elif is_mentioned:
            selected_chars.append((2, char, "mentioned"))

    selected_chars.sort(key=lambda item: (item[0], item[1]["name"].lower()))
    cast_chunks: list[str] = []
    cast_items: list[str] = []
    cast_tokens = 0
    for _, char, reason in selected_chars:
        parts = [f"### {char['name']} ({char['role']}, {reason})"]
        if char["static_core"].strip():
            parts.append(f"Core: {char['static_core'].strip()}")
        if char["dynamic_state"].strip():
            parts.append(f"Current State: {char['dynamic_state'].strip()}")
        if char["relationships"].strip():
            parts.append(f"Relationships: {char['relationships'].strip()}")
        block = "\n".join(parts)
        block_tokens = estimate_tokens(block)
        if cast_tokens + block_tokens > b_cast and cast_chunks:
            remaining = b_cast - cast_tokens
            if remaining > 60:
                cast_chunks.append(_truncate_to_tokens(block, remaining))
                cast_items.append(f"{char['name']} ({reason})")
                cast_tokens += remaining
            break
        cast_chunks.append(block)
        cast_items.append(f"{char['name']} ({reason})")
        cast_tokens += block_tokens

    cast_text = "\n\n".join(cast_chunks)
    bucket_cast = ContextBucket(
        key="active_cast",
        label="Active Cast",
        budget=b_cast,
        tokens=estimate_tokens(cast_text),
        content=cast_text,
        items=cast_items,
    )

    # 4. Triggered Lorebook, Referenced Places & FTS5 Archive Recall
    lore_rows = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM lore_entries WHERE story_id = ? AND status != 'historical' ORDER BY pinned DESC, updated_at DESC",
            (story["id"],),
        ).fetchall()
    ]
    other_places = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM places WHERE story_id = ? AND tier = 'canon' AND (? IS NULL OR id != ?)",
            (story["id"], scene["place_id"], scene["place_id"]),
        ).fetchall()
    ]

    lore_chunks: list[str] = []
    lore_items: list[str] = []
    lore_tokens = 0

    for entry in lore_rows:
        keywords = parse_json_list(entry["keywords"])
        is_pinned = bool(entry["pinned"])
        triggered = is_pinned or _term_matches(recent_haystack, [entry["title"], *keywords])
        if not triggered:
            continue
        tag = "pinned" if is_pinned else entry["category"]
        block = f"[{entry['title']} · {tag} · {entry['status']}]\n{entry['content'].strip()}"
        bt = estimate_tokens(block)
        if lore_tokens + bt > b_lore and lore_chunks:
            continue
        lore_chunks.append(block)
        lore_items.append(entry["title"])
        lore_tokens += bt

    for place in other_places:
        aliases = parse_json_list(place["aliases"])
        if _term_matches(recent_haystack, [place["name"], *aliases]):
            block = f"[Place: {place['name']}]\n{place['description'].strip()}"
            if place["atmosphere"].strip():
                block += f"\nAtmosphere: {place['atmosphere'].strip()}"
            bt = estimate_tokens(block)
            if lore_tokens + bt <= b_lore:
                lore_chunks.append(block)
                lore_items.append(f"Place: {place['name']}")
                lore_tokens += bt

    # FTS5 archive lookup for rare/historical mentions in the current prompt
    query_seed = draft_input.strip() or (active_chain[-1]["content"] if active_chain else "")
    fts_terms = _extract_fts_terms(query_seed)
    if fts_terms and lore_tokens < b_lore - 90:
        fts_query = " OR ".join(f'"{t}"' for t in fts_terms[:6])
        try:
            hits = conn.execute(
                """
                SELECT source_type, source_id, title, snippet(archive_fts, 4, '', '', '…', 28) AS excerpt
                FROM archive_fts
                WHERE story_id = ? AND archive_fts MATCH ?
                ORDER BY rank
                LIMIT 4
                """,
                (story["id"], fts_query),
            ).fetchall()
            for hit in hits:
                if hit["source_id"] == scene_id:
                    continue
                label = hit["title"] or hit["source_type"]
                if label in lore_items:
                    continue
                block = f"[Archive Recall: {label}]\n{hit['excerpt']}"
                bt = estimate_tokens(block)
                if lore_tokens + bt <= b_lore:
                    lore_chunks.append(block)
                    lore_items.append(f"Recall: {label}")
                    lore_tokens += bt
        except sqlite3.OperationalError:
            pass

    lore_text = "\n\n".join(lore_chunks)
    bucket_lore = ContextBucket(
        key="triggered_lore",
        label="Lore & Archive Recall",
        budget=b_lore,
        tokens=estimate_tokens(lore_text),
        content=lore_text,
        items=lore_items,
    )

    # 5. Chronological Scene Summaries bucket
    prior_scenes = [
        dict(r)
        for r in conn.execute(
            """
            SELECT scene_number, title, summary
            FROM scenes
            WHERE story_id = ? AND id != ? AND TRIM(summary) != ''
            ORDER BY scene_number ASC
            """,
            (story["id"], scene_id),
        ).fetchall()
    ]
    chosen_summaries: list[tuple[int, str, str]] = []
    sum_tokens = 0
    for ps in reversed(prior_scenes):
        line = f"Scene {ps['scene_number']:02d} — {ps['title']}: {ps['summary'].strip()}"
        lt = estimate_tokens(line)
        if sum_tokens + lt > b_summaries and chosen_summaries:
            break
        chosen_summaries.append((ps["scene_number"], ps["title"], line))
        sum_tokens += lt
    chosen_summaries.reverse()

    summary_text = "\n".join(item[2] for item in chosen_summaries)
    bucket_summaries = ContextBucket(
        key="scene_summaries",
        label="Prior Scene Summaries",
        budget=b_summaries,
        tokens=estimate_tokens(summary_text),
        content=summary_text,
        items=[f"Scene {n:02d}: {t}" for n, t, _ in chosen_summaries],
    )

    # Reclaim unused static bucket budget for recent verbatim dialogue!
    static_used = (
        bucket_voice.tokens
        + bucket_scene.tokens
        + bucket_cast.tokens
        + bucket_lore.tokens
        + bucket_summaries.tokens
    )
    dynamic_turns_budget = max(b_turns, usable - static_used)

    # 6. Verbatim Recent Turns bucket
    selected_turns: list[dict[str, str]] = []
    turns_tokens = 0
    draft_tokens = estimate_tokens(draft_input) if draft_input.strip() else 0
    available_for_history = max(400, dynamic_turns_budget - draft_tokens)

    for msg in reversed(active_chain):
        role = "user" if msg["role"] == "user" else "assistant"
        if msg["role"] == "system_note":
            role = "user"
        mt = estimate_tokens(msg["content"]) + 8
        if turns_tokens + mt > available_for_history and selected_turns:
            break
        selected_turns.append({"role": role, "content": msg["content"]})
        turns_tokens += mt

    selected_turns.reverse()
    if draft_input.strip():
        selected_turns.append({"role": "user", "content": draft_input.strip()})
        turns_tokens += draft_tokens + 8

    turns_preview = "\n\n".join(
        f"[{m['role'].upper()}] {m['content']}" for m in selected_turns
    )
    bucket_turns = ContextBucket(
        key="recent_turns",
        label="Recent Verbatim Turns",
        budget=dynamic_turns_budget,
        tokens=turns_tokens,
        content=turns_preview,
        items=[f"{len(selected_turns)} turn(s) in window"],
    )

    # Assemble clean system prompt
    system_sections = [
        f"## WRITING VOICE & RULES\n{bucket_voice.content}",
        f"## ACTIVE SCENE\n{bucket_scene.content}",
    ]
    if bucket_cast.content:
        system_sections.append(f"## CHARACTERS IN PLAY\n{bucket_cast.content}")
    if bucket_lore.content:
        system_sections.append(f"## WORLD LORE & ARCHIVE MEMORY\n{bucket_lore.content}")
    if bucket_summaries.content:
        system_sections.append(f"## PRIOR STORY TIMELINE\n{bucket_summaries.content}")

    system_prompt = "\n\n".join(system_sections)
    buckets = [
        bucket_voice,
        bucket_scene,
        bucket_cast,
        bucket_lore,
        bucket_summaries,
        bucket_turns,
    ]
    used_tokens = sum(b.tokens for b in buckets)

    return CompiledContext(
        provider=provider,
        total_budget=safe_total,
        used_tokens=used_tokens,
        system_prompt=system_prompt,
        chat_messages=selected_turns,
        buckets=buckets,
    )
