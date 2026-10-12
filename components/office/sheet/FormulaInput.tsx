"use client";

/**
 * Camp d'edició de fórmules (dins la cel·la i a la barra de fórmules): text amb
 * referències acolorides (capa mirall sota un textarea transparent),
 * autocompletat de funcions i noms, i rètol amb la sintaxi de l'argument actual.
 */

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { CATEGORY_LABELS } from "@/lib/office/sheet/formula/functions";
import type { DefinedName } from "@/lib/office/sheet/model";
import { argContext, argParts, autocompleteContext, highlightTokens, suggestions, type Suggestion } from "./formulaEdit";

export interface FormulaInputHandle {
  focus: () => void;
  el: () => HTMLTextAreaElement | null;
  setCaret: (pos: number) => void;
}

interface Props {
  value: string;
  onChange: (value: string, caret: number) => void;
  onCaret?: (caret: number) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  names: DefinedName[];
  className?: string;
  style?: CSSProperties;
  /** Estil del text (tipus de lletra, mida…) compartit pel mirall */
  textStyle?: CSSProperties;
  readOnly?: boolean;
  ariaLabel: string;
  spellCheck?: boolean;
  lang?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Mostrar ajuda i autocompletat */
  assist?: boolean;
  wrap?: boolean;
  placeholder?: string;
  onCompositionStart?: () => void;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onCopy?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onCut?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onInput?: (e: React.FormEvent<HTMLTextAreaElement>) => void;
}

export const FormulaInput = forwardRef<FormulaInputHandle, Props>(function FormulaInput(props, ref) {
  const { value, onChange, onCaret, names, readOnly, assist = true, wrap = true } = props;
  const ta = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [caret, setCaretState] = useState(value.length);
  const [focused, setFocused] = useState(false);
  const [hi, setHi] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const pendingCaret = useRef<number | null>(null);

  useImperativeHandle(ref, () => ({
    focus: () => ta.current?.focus({ preventScroll: true }),
    el: () => ta.current,
    setCaret: (pos: number) => {
      pendingCaret.current = pos;
      const el = ta.current;
      if (el && el.value.length >= pos) { el.setSelectionRange(pos, pos); pendingCaret.current = null; setCaretState(pos); }
    },
  }), []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ta.current;
    if (el && pendingCaret.current !== null && el.value.length >= pendingCaret.current) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      setCaretState(pendingCaret.current);
      pendingCaret.current = null;
    }
    if (mirror.current && el) { mirror.current.scrollTop = el.scrollTop; mirror.current.scrollLeft = el.scrollLeft; }
  });

  const formula = value.startsWith("=");
  const ctx = assist && focused && formula ? autocompleteContext(value, caret) : null;
  const sugg: Suggestion[] = ctx && ctx.prefix !== dismissed ? suggestions(ctx.prefix, names) : [];
  const showSugg = sugg.length > 0;
  const arg = assist && focused && formula && !showSugg ? argContext(value, caret) : null;
  useEffect(() => { setHi(0); setNavigated(false); }, [ctx?.prefix]);

  const accept = (s: Suggestion) => {
    if (!ctx) return;
    const ins = s.kind === "fn" ? s.name + "(" : s.name;
    const next = value.slice(0, ctx.start) + ins + value.slice(caret);
    const pos = ctx.start + ins.length;
    pendingCaret.current = pos;
    onChange(next, pos);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSugg) {
      if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % sugg.length); setNavigated(true); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + sugg.length) % sugg.length); setNavigated(true); return; }
      if (e.key === "Tab" || (e.key === "Enter" && navigated && !e.altKey)) { e.preventDefault(); accept(sugg[hi]); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDismissed(ctx!.prefix); return; }
    }
    props.onKeyDown?.(e);
  };

  const syncCaret = () => {
    const el = ta.current;
    if (!el) return;
    const p = el.selectionStart ?? el.value.length;
    if (p !== caret) { setCaretState(p); onCaret?.(p); }
    if (mirror.current) { mirror.current.scrollTop = el.scrollTop; mirror.current.scrollLeft = el.scrollLeft; }
  };

  // Posició del desplegable (portal fix)
  const [pos, setPos] = useState<{ left: number; top: number; bottom: number } | null>(null);
  useLayoutEffect(() => {
    if (!(showSugg || arg) || !ta.current) { setPos(null); return; }
    const r = ta.current.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 2, bottom: r.top });
  }, [showSugg, !!arg, value, caret]); // eslint-disable-line react-hooks/exhaustive-deps

  const common: CSSProperties = {
    whiteSpace: wrap ? "pre-wrap" : "pre",
    overflowWrap: wrap ? "anywhere" : undefined,
    ...props.textStyle,
  };

  return (
    <div className={`relative ${props.className ?? ""}`} style={props.style}>
      {formula && (
        <div ref={mirror} aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none" style={common}>
          {highlightTokens(value).map((t, i) => (
            <span key={i} style={{ color: t.color ?? (common.color as string) ?? "#1F1F1F", fontWeight: t.bold ? 600 : undefined }}>{t.text}</span>
          ))}
          {"​"}
        </div>
      )}
      <textarea
        ref={ta}
        value={value}
        readOnly={readOnly}
        aria-label={props.ariaLabel}
        spellCheck={props.spellCheck ?? false}
        lang={props.lang}
        placeholder={props.placeholder}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        rows={1}
        className="absolute inset-0 w-full h-full resize-none border-0 outline-none bg-transparent p-0 m-0 block overflow-hidden"
        style={{ ...common, color: formula ? "transparent" : common.color, caretColor: "#111" }}
        onChange={(e) => {
          const el = e.currentTarget;
          const p = el.selectionStart ?? el.value.length;
          setCaretState(p);
          setDismissed(null);
          onChange(el.value, p);
        }}
        onKeyDown={onKeyDown}
        onKeyUp={syncCaret}
        onSelect={syncCaret}
        onClick={syncCaret}
        onScroll={syncCaret}
        onFocus={() => { setFocused(true); props.onFocus?.(); }}
        onBlur={() => { setFocused(false); props.onBlur?.(); }}
        onCompositionStart={props.onCompositionStart}
        onPaste={props.onPaste}
        onCopy={props.onCopy}
        onCut={props.onCut}
        onInput={props.onInput}
      />
      {pos && typeof document !== "undefined" && createPortal(
        <div className="fixed z-[520]" style={{ left: Math.max(4, Math.min(pos.left, window.innerWidth - 340)), top: pos.top + 260 > window.innerHeight ? undefined : pos.top, bottom: pos.top + 260 > window.innerHeight ? window.innerHeight - pos.bottom + 2 : undefined }}>
          {showSugg ? (
            <div role="listbox" aria-label="Funcions suggerides" className="w-[330px] max-h-[240px] overflow-y-auto bg-surface border border-border rounded-[8px] shadow-[0_10px_28px_-6px_rgba(13,27,42,0.28)] py-3">
              {sugg.map((s, i) => (
                <button
                  key={s.name + s.kind}
                  type="button"
                  role="option"
                  aria-selected={i === hi}
                  onMouseDown={(e) => { e.preventDefault(); accept(s); }}
                  onMouseEnter={() => setHi(i)}
                  className={`w-full text-left px-10 py-4 ${i === hi ? "bg-[#217346]/10" : ""}`}
                >
                  <div className="flex items-center gap-6">
                    <span className={`text-[10px] font-bold w-[16px] h-[16px] rounded-[3px] inline-flex items-center justify-center ${s.kind === "fn" ? "bg-[#217346] text-white" : "bg-[#5B3F9E] text-white"}`}>{s.kind === "fn" ? "fx" : "N"}</span>
                    <span className="text-[12.5px] font-semibold text-text-primary">{s.name}</span>
                    {s.spec && <span className="ml-auto text-[10px] text-text-tertiary truncate">{CATEGORY_LABELS[s.spec.cat]}</span>}
                  </div>
                  {i === hi && <div className="text-[11.5px] text-text-secondary mt-2 leading-snug">{s.desc}</div>}
                </button>
              ))}
              <div className="px-10 pt-4 pb-2 text-[10.5px] text-text-tertiary border-t border-border mt-3">Tab per inserir · ↑↓ per triar</div>
            </div>
          ) : arg ? (
            <div className="max-w-[440px] bg-[#FFFFF0] border border-[#c9c9a3] rounded-[4px] shadow-md px-8 py-4 text-[12px] text-[#333]">
              {argParts(arg.spec, arg.arg).map((p, i) => <span key={i} className={p.current ? "font-bold text-[#111]" : ""}>{p.text}</span>)}
              <div className="text-[11px] text-[#666] mt-2 leading-snug">{arg.spec.desc}</div>
            </div>
          ) : null}
        </div>,
        document.body,
      )}
    </div>
  );
});
