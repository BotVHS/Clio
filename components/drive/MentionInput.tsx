"use client";

/**
 * Camp de text amb autocompletat de mencions (@) per a les notes del Drive.
 * En triar un usuari s'insereix el token `@[Nom](userId)` (vegeu lib/mencions),
 * que és el que es desa al comentari i el que el servidor fa servir per
 * notificar. `MentionText` renderitza aquests tokens com a xips.
 *
 * Els suggeriments surten de /api/drive/members (només usuaris). Si l'usuari
 * no hi té accés (403), l'autocompletat es desactiva i es pot seguir escrivint
 * `@nom` a mà: el servidor també el resol.
 */

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { AtSign, Loader2 } from "lucide-react";
import { activeMentionQuery, formatMention, splitMentionSegments } from "@/lib/mencions";

interface Member {
  id: string;
  name: string | null;
  email?: string | null;
}

export interface MentionInputHandle {
  focus: () => void;
}

interface MentionInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Ctrl/Cmd+Enter (quan el desplegable no és obert) */
  onSubmit?: () => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  disabled?: boolean;
}

const MAX_SUGGESTIONS = 6;

export const MentionInput = forwardRef<MentionInputHandle, MentionInputProps>(function MentionInput(
  { id, value, onChange, onSubmit, placeholder, rows = 3, className, disabled },
  ref
) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [query, setQuery] = useState<{ query: string; start: number } | null>(null);
  const [results, setResults] = useState<Member[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const cacheRef = useRef(new Map<string, Member[]>());
  const disabledLookupRef = useRef(false);

  useImperativeHandle(ref, () => ({ focus: () => taRef.current?.focus() }), []);

  // Cerca (amb debounce) dels membres que coincideixen amb la consulta activa
  useEffect(() => {
    if (!query || disabledLookupRef.current) { setResults([]); return; }
    const q = query.query.trim().toLowerCase();
    const cached = cacheRef.current.get(q);
    if (cached) { setResults(cached); setActive(0); return; }
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/drive/members${q ? `?q=${encodeURIComponent(q)}` : ""}`, { signal: ctrl.signal });
        if (res.status === 401 || res.status === 403) { disabledLookupRef.current = true; setResults([]); return; }
        if (!res.ok) return;
        const data: Array<{ type: string; id: string; name?: string | null; email?: string | null }> = await res.json();
        const users = data
          .filter((d) => d.type === "user")
          .slice(0, MAX_SUGGESTIONS)
          .map((d) => ({ id: d.id, name: d.name ?? null, email: d.email ?? null }));
        cacheRef.current.set(q, users);
        setResults(users);
        setActive(0);
      } catch { /* abortada o sense xarxa */ }
      finally { if (!ctrl.signal.aborted) setLoading(false); }
    }, 180);
    return () => { ctrl.abort(); window.clearTimeout(t); };
  }, [query]);

  function syncQuery(text: string, caret: number | null) {
    setQuery(caret == null ? null : activeMentionQuery(text, caret));
  }

  function pick(m: Member) {
    const ta = taRef.current;
    if (!ta || !query) return;
    const caret = ta.selectionStart ?? value.length;
    const token = `${formatMention(m.name || m.email || "usuari", m.id)} `;
    const next = value.slice(0, query.start) + token + value.slice(caret);
    onChange(next);
    setQuery(null);
    setResults([]);
    const pos = query.start + token.length;
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(pos, pos);
    });
  }

  const open = !!query && (results.length > 0 || loading);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open && results.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % results.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + results.length) % results.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(results[active] ?? results[0]); return; }
    }
    if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setQuery(null); return; }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSubmit?.(); }
  }

  return (
    <div className="relative">
      <textarea
        ref={taRef}
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => { onChange(e.target.value); syncQuery(e.target.value, e.target.selectionStart); }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) syncQuery(e.currentTarget.value, e.currentTarget.selectionStart);
        }}
        onClick={(e) => syncQuery(e.currentTarget.value, e.currentTarget.selectionStart)}
        onBlur={() => window.setTimeout(() => setQuery(null), 120)}
        placeholder={placeholder}
        rows={rows}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && results[active] ? `${listId}-${results[active].id}` : undefined}
        className={className}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Usuaris per mencionar"
          className="absolute left-8 right-8 top-full mt-4 z-30 bg-surface border border-border rounded-small shadow-card-hover py-4 max-h-[220px] overflow-y-auto"
        >
          {loading && results.length === 0 ? (
            <li className="flex items-center gap-6 px-10 py-8 text-[12px] text-text-tertiary">
              <Loader2 size={12} className="animate-spin" /> Cercant…
            </li>
          ) : (
            results.map((m, i) => (
              <li
                key={m.id}
                id={`${listId}-${m.id}`}
                role="option"
                aria-selected={i === active}
                // mousedown: abans del blur del textarea
                onMouseDown={(e) => { e.preventDefault(); pick(m); }}
                onMouseEnter={() => setActive(i)}
                className={`flex items-center gap-8 px-10 py-6 cursor-pointer ${i === active ? "bg-brand-light" : "hover:bg-background"}`}
              >
                <span className="w-[22px] h-[22px] rounded-full bg-brand/10 text-brand flex items-center justify-center shrink-0">
                  <AtSign size={11} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-medium text-text-primary truncate">{m.name ?? m.email}</span>
                  {m.email && <span className="block text-[10px] text-text-tertiary truncate">{m.email}</span>}
                </span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
});

/** Text d'un comentari amb les mencions `@[Nom](id)` renderitzades com a xips. */
export function MentionText({ text, currentUserId }: { text: string; currentUserId?: string | null }) {
  const segments = splitMentionSegments(text);
  return <>{segments.map((s, i) =>
    s.type === "text" ? (
      <span key={i}>{s.text}</span>
    ) : (
      <span
        key={i}
        title={s.nom}
        className={`inline-flex items-center align-baseline px-4 rounded-[4px] font-medium ${
          currentUserId && s.userId === currentUserId ? "bg-brand text-white" : "bg-brand-light text-brand"
        }`}
      >
        @{s.nom}
      </span>
    )
  )}</>;
}
