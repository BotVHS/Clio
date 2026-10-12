"use client";

/**
 * Galeries de la cinta: formes, dissenys de diapositiva, temes, icones, selector
 * de mida de taula i símbols.
 */

import { useMemo, useRef, useState } from "react";
import {
  Home, User, Users, Mail, Phone, Calendar, Clock, MapPin, Globe, Building2, School, Hospital, Heart, Star, Lightbulb, Target, Trophy, Flag, BarChart3, PieChart, TrendingUp, Euro, Wallet, ShoppingCart, FileText, Folder, BookOpen, Pencil, Paperclip, Search, Settings, Wrench, Shield, Lock, Key, AlertTriangle, Info, HelpCircle, CheckCircle2, XCircle, PlusCircle, ArrowRight, Cloud, Sun, Moon, Leaf, TreePine, Droplets, Car, Bus, Bike, TrainFront, Plane, Rocket, Monitor, Smartphone, Wifi, Database, Code2, MessageCircle, Megaphone, Bell, Camera, Music, Video, Mic, Handshake, ThumbsUp, Gift, Coffee, Scale, Gavel,
  type LucideIcon,
} from "lucide-react";
import type { DeckModel } from "@/lib/office/slides/model";
import { presetPaths, SHAPE_GALLERY, isLineGeometry } from "@/lib/office/slides/geometry";
import { LAYOUTS, THEMES, blankDeck, layoutElements, newSlide, applyTheme, COLOR_VARIANTS, type LayoutId } from "@/lib/office/slides/templates";
import { usePopoverClose } from "@/components/office/common/ribbon";
import { SlideView } from "./render";

export function ShapeIcon({ id, size = 22 }: { id: string; size?: number }) {
  const w = size, h = Math.round(size * 0.8);
  const line = isLineGeometry(id);
  const paths = presetPaths(id, w - 2, h - 2);
  return (
    <svg width={w} height={h} viewBox={`-1 -1 ${w} ${h}`} aria-hidden>
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill={line || p.fill === "none" ? "none" : "rgba(183,71,42,0.12)"} stroke="currentColor" strokeWidth={1.1} strokeLinejoin="round" markerEnd={id === "straightConnector1" ? "url(#clio-shape-arrow)" : undefined} />
      ))}
      {id === "straightConnector1" && (
        <defs><marker id="clio-shape-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="currentColor" /></marker></defs>
      )}
    </svg>
  );
}

export function ShapeGallery({ onPick, recent }: { onPick: (id: string) => void; recent?: string[] }) {
  const close = usePopoverClose();
  const [q, setQ] = useState("");
  const cats = useMemo(() => {
    const term = q.trim().toLowerCase();
    const base = recent?.length ? [{ category: "Formes utilitzades recentment", shapes: recent.map((id) => ({ id, label: SHAPE_GALLERY.flatMap((c) => c.shapes).find((s) => s.id === id)?.label ?? id })) }, ...SHAPE_GALLERY] : SHAPE_GALLERY;
    if (!term) return base;
    return SHAPE_GALLERY.map((c) => ({ ...c, shapes: c.shapes.filter((s) => s.label.toLowerCase().includes(term)) })).filter((c) => c.shapes.length);
  }, [q, recent]);
  return (
    <div className="w-[330px] px-10 py-4">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cercar formes…"
        aria-label="Cercar formes"
        className="w-full h-[28px] px-8 mb-6 rounded-[6px] border border-border bg-surface text-[12px] outline-none focus:border-[#b7472a]"
      />
      {cats.map((c) => (
        <div key={c.category} className="mb-6">
          <div className="text-[10.5px] font-semibold uppercase tracking-wide text-text-tertiary py-4">{c.category}</div>
          <div className="grid grid-cols-10 gap-[2px]">
            {c.shapes.map((s) => (
              <button
                key={c.category + s.id}
                type="button"
                title={s.label}
                aria-label={s.label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(s.id); close(); }}
                className="w-[30px] h-[28px] inline-flex items-center justify-center rounded-[4px] text-text-primary/80 hover:bg-background hover:text-[#b7472a]"
              >
                <ShapeIcon id={s.id} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LayoutGallery({ deck, onPick, current }: { deck: DeckModel; onPick: (id: LayoutId) => void; current?: string }) {
  const close = usePopoverClose();
  const previews = useMemo(() => LAYOUTS.map((l) => ({ ...l, slide: { ...newSlide(deck, l.id), elements: [...newSlide(deck, l.id).elements.filter((e) => e.locked), ...layoutElements(l.id, deck)] } })), [deck]);
  return (
    <div className="px-10 py-6 w-[min(92vw,470px)]">
      <div className="text-[10.5px] font-semibold uppercase tracking-wide text-text-tertiary pb-6">{deck.theme?.name ?? "Office"}</div>
      <div className="grid grid-cols-3 gap-8">
        {previews.map((l) => (
          <button
            key={l.id}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { onPick(l.id); close(); }}
            className={`group flex flex-col items-center gap-4 p-4 rounded-[6px] hover:bg-background ${current === l.id ? "bg-[#b7472a]/10" : ""}`}
            title={l.label}
          >
            <span className="block rounded-[2px] overflow-hidden ring-1 ring-border group-hover:ring-[#b7472a]">
              <SlideView deck={deck} slide={l.slide} index={0} width={132} prompts />
            </span>
            <span className="text-[11px] text-text-secondary text-center leading-tight">{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ThemeGallery({ deck, onPick, compact }: { deck: DeckModel; onPick: (id: string) => void; compact?: boolean }) {
  const close = usePopoverClose();
  const previews = useMemo(() => THEMES.map((t) => {
    const d = applyTheme({ ...blankDeck(), widthPt: deck.widthPt, heightPt: deck.heightPt, slides: [newSlide({ widthPt: deck.widthPt, heightPt: deck.heightPt, theme: blankDeck().theme }, "title")] }, t);
    const s = d.slides[0];
    const els = s.elements.map((e) => (e.type === "text" && e.placeholder === "ctrTitle" ? { ...e, text: { ...e.text!, paragraphs: e.text!.paragraphs.map((p) => ({ ...p, runs: [{ text: t.name, ...(p.defaults ?? {}) }] })) } } : e));
    return { t, deck: d, slide: { ...s, elements: els } };
  }), [deck.widthPt, deck.heightPt]);
  return (
    <div className={compact ? "flex items-center gap-6" : "grid grid-cols-3 gap-8 p-10 w-[min(92vw,460px)]"}>
      {previews.map(({ t, deck: d, slide }) => (
        <button
          key={t.id}
          type="button"
          title={`Tema ${t.name}`}
          aria-label={`Tema ${t.name}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onPick(t.id); if (!compact) close(); }}
          className={`shrink-0 rounded-[3px] overflow-hidden ring-offset-1 ${deck.theme?.id === t.id ? "ring-2 ring-[#b7472a]" : "ring-1 ring-border hover:ring-[#b7472a]"}`}
        >
          <SlideView deck={d} slide={slide} index={0} width={compact ? 84 : 132} />
        </button>
      ))}
    </div>
  );
}

export function VariantGallery({ onPick }: { onPick: (accents: string[]) => void }) {
  const close = usePopoverClose();
  return (
    <div className="py-4 w-[230px]">
      {COLOR_VARIANTS.map((v) => (
        <button key={v.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(v.accents); close(); }} className="w-full flex items-center gap-8 px-10 py-5 hover:bg-background text-[12.5px]">
          <span className="flex">{v.accents.map((c, i) => <span key={i} className="w-[14px] h-[14px] first:rounded-l-[3px] last:rounded-r-[3px]" style={{ background: c }} />)}</span>
          {v.name}
        </button>
      ))}
    </div>
  );
}

/** Selector de mida de taula (graella) */
export function TableGridPicker({ onPick, onMore }: { onPick: (rows: number, cols: number) => void; onMore?: () => void }) {
  const close = usePopoverClose();
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const R = 8, C = 10;
  return (
    <div className="px-10 py-6">
      <div className="text-[12px] text-text-secondary pb-6">{hover[0] && hover[1] ? `Taula de ${hover[1]}×${hover[0]}` : "Inserir taula"}</div>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${C}, 16px)` }} onMouseLeave={() => setHover([0, 0])}>
        {Array.from({ length: R * C }, (_, k) => {
          const r = Math.floor(k / C) + 1, c = (k % C) + 1;
          const on = r <= hover[0] && c <= hover[1];
          return (
            <button
              key={k}
              type="button"
              aria-label={`${c} columnes, ${r} files`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHover([r, c])}
              onFocus={() => setHover([r, c])}
              onClick={() => { onPick(r, c); close(); }}
              className={`w-[16px] h-[16px] border rounded-[2px] ${on ? "border-[#b7472a] bg-[#b7472a]/15" : "border-border bg-surface"}`}
            />
          );
        })}
      </div>
      {onMore && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { close(); onMore(); }} className="mt-8 w-full text-left px-4 py-4 rounded-[4px] text-[12.5px] hover:bg-background">Inserir taula…</button>
      )}
    </div>
  );
}

// ─── Icones ──────────────────────────────────────────────────────────────────

const ICON_SET: [string, LucideIcon][] = [
  ["Casa", Home], ["Usuari", User], ["Usuaris", Users], ["Correu", Mail], ["Telèfon", Phone], ["Calendari", Calendar], ["Rellotge", Clock], ["Ubicació", MapPin], ["Món", Globe], ["Edifici", Building2], ["Escola", School], ["Hospital", Hospital], ["Cor", Heart], ["Estrella", Star], ["Bombeta", Lightbulb], ["Objectiu", Target], ["Trofeu", Trophy], ["Bandera", Flag], ["Gràfic", BarChart3], ["Pastís", PieChart], ["Tendència", TrendingUp], ["Diners", Euro], ["Cartera", Wallet], ["Carro", ShoppingCart], ["Document", FileText], ["Carpeta", Folder], ["Llibre", BookOpen], ["Llapis", Pencil], ["Clip", Paperclip], ["Cerca", Search], ["Engranatge", Settings], ["Eina", Wrench], ["Escut", Shield], ["Cadenat", Lock], ["Clau", Key], ["Alerta", AlertTriangle], ["Informació", Info], ["Ajuda", HelpCircle], ["Correcte", CheckCircle2], ["Error", XCircle], ["Més", PlusCircle], ["Fletxa", ArrowRight], ["Núvol", Cloud], ["Sol", Sun], ["Lluna", Moon], ["Fulla", Leaf], ["Arbre", TreePine], ["Aigua", Droplets], ["Cotxe", Car], ["Bus", Bus], ["Bici", Bike], ["Tren", TrainFront], ["Avió", Plane], ["Coet", Rocket], ["Ordinador", Monitor], ["Mòbil", Smartphone], ["Wifi", Wifi], ["Base de dades", Database], ["Codi", Code2], ["Xat", MessageCircle], ["Megàfon", Megaphone], ["Campana", Bell], ["Càmera", Camera], ["Música", Music], ["Vídeo", Video], ["Micròfon", Mic], ["Mans", Handshake], ["Like", ThumbsUp], ["Regal", Gift], ["Cafè", Coffee], ["Balança", Scale], ["Martell", Gavel],
];

export function IconGallery({ onPick, color }: { onPick: (svg: string, name: string) => void; color: string }) {
  const close = usePopoverClose();
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const list = ICON_SET.filter(([label]) => label.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="w-[300px] px-10 py-4">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cercar icones…" aria-label="Cercar icones" className="w-full h-[28px] px-8 mb-6 rounded-[6px] border border-border bg-surface text-[12px] outline-none focus:border-[#b7472a]" />
      <div ref={ref} className="grid grid-cols-8 gap-[2px]">
        {list.map(([label, name]) => {
          const Icon = name;
          return (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                const svg = e.currentTarget.querySelector("svg");
                if (!svg) return;
                const clone = svg.cloneNode(true) as SVGElement;
                clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
                clone.setAttribute("width", "96");
                clone.setAttribute("height", "96");
                clone.setAttribute("stroke", color);
                clone.removeAttribute("class");
                onPick(clone.outerHTML, label);
                close();
              }}
              className="w-[34px] h-[32px] inline-flex items-center justify-center rounded-[4px] text-text-primary/80 hover:bg-background hover:text-[#b7472a]"
            >
              <Icon size={18} strokeWidth={1.75} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const SYMBOLS = [
  "©", "®", "™", "€", "£", "¥", "$", "¢", "§", "¶", "°", "±", "×", "÷", "≈", "≠", "≤", "≥", "∞", "√", "∑", "∏", "∫", "π", "µ", "Ω", "Δ", "α", "β", "γ", "λ", "σ",
  "→", "←", "↑", "↓", "↔", "⇒", "⇐", "⇔", "↗", "↘", "★", "☆", "✓", "✗", "✔", "✘", "•", "◦", "▪", "■", "□", "●", "○", "◆", "◇", "▶", "◀", "▲", "▼",
  "…", "–", "—", "«", "»", "‹", "›", "“", "”", "‘", "’", "¿", "¡", "·", "l·l", "½", "¼", "¾", "‰", "№", "℃", "♀", "♂", "☎", "✉", "✂", "♥", "♦", "♣", "♠", "☀", "☁", "☂", "⚑",
];

export function SymbolGrid({ onPick }: { onPick: (s: string) => void }) {
  const close = usePopoverClose();
  return (
    <div className="grid grid-cols-10 gap-[2px] p-8 w-[300px]">
      {SYMBOLS.map((s) => (
        <button key={s} type="button" title={s} aria-label={`Símbol ${s}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(s); close(); }} className="h-[26px] rounded-[4px] text-[15px] hover:bg-background hover:text-[#b7472a]">{s}</button>
      ))}
    </div>
  );
}

/** Mostra de transició/animació (icona amb etiqueta) */
export function EffectButton({ label, icon, active, onClick }: { label: string; icon: React.ReactNode; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 flex flex-col items-center justify-center gap-3 w-[58px] h-[54px] rounded-[6px] text-[10.5px] leading-tight ${active ? "bg-[#b7472a]/10 text-[#b7472a] ring-1 ring-inset ring-[#b7472a]/25" : "text-text-primary/80 hover:bg-background"}`}
      title={label}
    >
      {icon}
      <span className="truncate max-w-full">{label}</span>
    </button>
  );
}
