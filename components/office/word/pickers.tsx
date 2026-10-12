"use client";

/** Selectors de la cinta: graella de taula, símbols, emojis i galeria d'estils. */

import { useState, type CSSProperties } from "react";
import { usePopoverClose } from "@/components/office/common/ribbon";
import type { StyleKey, TextStyleDef } from "@/lib/office/docx/types";
import { STYLE_LABELS } from "@/lib/office/docx/styles";
import { cssFontFamily } from "@/lib/office/docx/units";

export function TableGridPicker({ onPick, onMore }: { onPick: (rows: number, cols: number) => void; onMore: () => void }) {
  const [hover, setHover] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const close = usePopoverClose();
  const R = 8, C = 10;
  return (
    <div className="px-10 py-6 select-none">
      <div className="text-[12px] text-text-secondary mb-6 h-[16px]">
        {hover.r && hover.c ? `Taula de ${hover.c} × ${hover.r}` : "Insereix una taula"}
      </div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${C}, 18px)` }} onMouseLeave={() => setHover({ r: 0, c: 0 })}>
        {Array.from({ length: R * C }).map((_, i) => {
          const r = Math.floor(i / C) + 1, c = (i % C) + 1;
          const on = r <= hover.r && c <= hover.c;
          return (
            <button
              key={i}
              type="button"
              aria-label={`${c} columnes × ${r} files`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHover({ r, c })}
              onFocus={() => setHover({ r, c })}
              onClick={() => { onPick(r, c); close(); }}
              className={`w-[18px] h-[18px] rounded-[2px] border ${on ? "bg-[color:var(--office-accent)]/20 border-[color:var(--office-accent)]" : "bg-surface border-border"}`}
            />
          );
        })}
      </div>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { close(); onMore(); }}
        className="mt-8 w-full text-left px-6 py-5 rounded-[6px] text-[12.5px] hover:bg-background"
      >
        Inserir taula personalitzada…
      </button>
    </div>
  );
}

const SYMBOLS: { label: string; chars: string[] }[] = [
  { label: "Català", chars: ["·", "l·l", "L·L", "«", "»", "—", "–", "‘", "’", "“", "”", "…", "º", "ª", "à", "è", "é", "í", "ï", "ò", "ó", "ú", "ü", "ç", "À", "È", "É", "Í", "Ï", "Ò", "Ó", "Ú", "Ü", "Ç", "¡", "¿", "ñ", "Ñ", "€", "§"] },
  { label: "Matemàtics", chars: ["±", "×", "÷", "≠", "≈", "≤", "≥", "∞", "√", "∑", "∏", "∫", "∂", "∆", "π", "°", "‰", "¹", "²", "³", "½", "¼", "¾", "⅓", "∈", "∉", "∩", "∪", "⊂", "⊃", "∀", "∃", "¬", "∧", "∨", "⇒", "⇔", "µ", "∝", "∠"] },
  { label: "Monedes", chars: ["€", "$", "£", "¥", "¢", "₹", "₽", "₩", "₺", "₿", "¤", "฿", "₣", "₴", "₪", "₫"] },
  { label: "Fletxes", chars: ["←", "→", "↑", "↓", "↔", "↕", "⇐", "⇒", "⇑", "⇓", "⇔", "↖", "↗", "↘", "↙", "➜", "➔", "⟶", "↩", "↪", "⤴", "⤵", "▶", "◀", "▲", "▼"] },
  { label: "Grecs", chars: ["α", "β", "γ", "δ", "ε", "ζ", "η", "θ", "ι", "κ", "λ", "μ", "ν", "ξ", "ο", "π", "ρ", "σ", "τ", "υ", "φ", "χ", "ψ", "ω", "Γ", "Δ", "Θ", "Λ", "Ξ", "Π", "Σ", "Φ", "Ψ", "Ω"] },
  { label: "Altres", chars: ["©", "®", "™", "¶", "†", "‡", "•", "◦", "▪", "■", "□", "☐", "☑", "☒", "✓", "✔", "✗", "★", "☆", "♥", "♦", "♣", "♠", "☎", "✉", "☀", "☂", "♪", "♫", "№", "℃", "℉", "⌘", "✂", "⚠", "♻"] },
];

export function SymbolPicker({ onPick }: { onPick: (s: string) => void }) {
  const [cat, setCat] = useState(0);
  return (
    <div className="px-8 py-4 w-[300px]">
      <div className="flex flex-wrap gap-4 mb-6">
        {SYMBOLS.map((s, i) => (
          <button key={s.label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setCat(i)}
            className={`px-7 h-[24px] rounded-pill text-[11.5px] ${i === cat ? "bg-[color:var(--office-accent)] text-white" : "bg-background text-text-secondary hover:text-text-primary"}`}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-8 gap-[3px]">
        {SYMBOLS[cat].chars.map((c) => (
          <button key={c} type="button" title={c} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)}
            className="h-[32px] rounded-[5px] border border-border bg-surface text-[16px] hover:bg-background hover:border-[color:var(--office-accent)]">
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

const EMOJIS = ["😀", "😃", "😄", "😊", "😉", "😍", "🤔", "😎", "😢", "😡", "👍", "👎", "👏", "🙌", "🙏", "💪", "👉", "👀", "✅", "❌", "⚠️", "❗", "❓", "💡", "📌", "📎", "📅", "📈", "📉", "📊", "📝", "📄", "📁", "📧", "📞", "🔔", "🔒", "🔑", "⭐", "🔥", "🎉", "🎯", "🚀", "🏛️", "🗳️", "🌍", "🌱", "❤️", "💙", "💚", "💛", "🧡", "💜", "🟥", "🟧", "🟨", "🟩", "🟦", "⬛", "⬜"];

export function EmojiPicker({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="px-8 py-4 w-[280px] grid grid-cols-8 gap-[2px]">
      {EMOJIS.map((e) => (
        <button key={e} type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => onPick(e)}
          className="h-[32px] rounded-[5px] text-[18px] hover:bg-background">{e}</button>
      ))}
    </div>
  );
}

export function styleCss(d: TextStyleDef, k: StyleKey): CSSProperties {
  return {
    fontFamily: d.fontFamily ? cssFontFamily(d.fontFamily) : undefined,
    fontSize: Math.max(10, Math.min(20, (d.fontSizePt ?? 11) * (k === "title" ? 0.62 : 0.95))),
    color: d.color,
    fontWeight: d.bold ?? /^h\d$/.test(k) ? 700 : 400,
    fontStyle: d.italic ? "italic" : undefined,
    textTransform: d.allCaps ? "uppercase" : undefined,
  };
}

export const GALLERY: StyleKey[] = ["normal", "title", "subtitle", "h1", "h2", "h3", "h4", "h5", "h6", "quote", "intenseQuote", "code"];

export function StyleGallery({ styles, active, onApply, compact }: {
  styles: Record<StyleKey, TextStyleDef>;
  active: StyleKey | null;
  onApply: (k: StyleKey) => void;
  compact?: boolean;
}) {
  const close = usePopoverClose();
  const keys = compact ? (["normal", "title", "subtitle", "h1", "h2", "h3"] as StyleKey[]) : GALLERY;
  return (
    <div className={compact ? "flex items-stretch gap-3 h-[54px]" : "grid grid-cols-3 gap-6 p-8 w-[360px]"}>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          title={STYLE_LABELS[k]}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onApply(k); if (!compact) close(); }}
          className={`flex flex-col justify-between items-start text-left rounded-[6px] border transition-colors overflow-hidden ${compact ? "w-[76px] px-6 py-4" : "h-[62px] px-8 py-6"} ${
            active === k ? "border-[color:var(--office-accent)] bg-[color:var(--office-accent)]/5" : "border-border bg-white hover:border-text-tertiary"}`}
        >
          <span className="block w-full truncate leading-tight" style={k === "code" ? { fontFamily: "Consolas, monospace", fontSize: 12, color: "#333" } : styleCss(styles[k], k)}>
            {k === "code" ? "{ }" : "AaBbCc"}
          </span>
          <span className="block w-full truncate text-[10px] text-text-tertiary leading-none">{STYLE_LABELS[k]}</span>
        </button>
      ))}
    </div>
  );
}
