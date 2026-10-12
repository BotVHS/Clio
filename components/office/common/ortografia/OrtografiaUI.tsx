"use client";

/**
 * UI del detector de faltes:
 *  - SuggerimentsOrtografia: menú flotant en clicar (o clic dret) una paraula subratllada.
 *  - PanellOrtografia: panell lateral «Ortografia i gramàtica» amb totes les faltes del document.
 *  - DialegOrtografiaTextos: revisió pas a pas de textos solts (cel·les d'un full,
 *    quadres de text d'una presentació…), com el diàleg F7 de l'Office.
 *  - SelectorIdiomaOrtografia: idioma de revisió (per defecte, català).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BookPlus, Check, ChevronLeft, ChevronRight, EyeOff, Languages, Loader2, RefreshCw, SpellCheck, X } from "lucide-react";
import {
  IDIOMES_ORTOGRAFIA, ETIQUETA_TIPUS, esParaulaSola,
  type FaltaOrtografia, type IdiomaOrtografia, type TipusFalta,
} from "@/lib/office/ortografia-core";
import { Popover } from "../ribbon";
import { OfficeDialog } from "../dialog";
import { afegeixAlDiccionari, ignoraTot, revisaBlocs, idiomaDesat, desaIdioma, motorActual } from "./client";
import { ORTOGRAFIA_CSS, type ControladorOrtografia, type FaltaDocument } from "./tiptap";

const COLOR_TIPUS: Record<TipusFalta, string> = {
  ortografia: "bg-rose-500",
  gramatica: "bg-blue-500",
  estil: "bg-purple-500",
  tipografia: "bg-amber-500",
};

export function useControladorOrtografia(ctrl: ControladorOrtografia) {
  useSyncExternalStore(ctrl.subscribe, ctrl.getVersion, ctrl.getVersion);
  return ctrl;
}

export function EstilsOrtografia() {
  return <style>{ORTOGRAFIA_CSS}</style>;
}

// ─── Selector d'idioma ───────────────────────────────────────────────────────

export function SelectorIdiomaOrtografia({ value, onChange, compact }: { value: IdiomaOrtografia; onChange: (v: IdiomaOrtografia) => void; compact?: boolean }) {
  return (
    <label className={`inline-flex items-center gap-6 ${compact ? "" : "text-[12px] text-text-secondary"}`}>
      {!compact && <Languages size={14} aria-hidden />}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as IdiomaOrtografia)}
        aria-label="Idioma de revisió"
        title="Idioma de revisió ortogràfica"
        className={compact
          ? "h-[22px] bg-transparent text-[11.5px] text-text-secondary hover:text-text-primary outline-none cursor-pointer"
          : "h-[30px] px-8 rounded-small border border-border bg-surface text-[12.5px] text-text-primary outline-none focus:border-brand"}
      >
        {IDIOMES_ORTOGRAFIA.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
      </select>
    </label>
  );
}

// ─── Contingut comú d'una falta ──────────────────────────────────────────────

function CapcaleraFalta({ falta }: { falta: FaltaOrtografia }) {
  return (
    <div className="flex items-center gap-6 text-[10.5px] font-semibold uppercase tracking-wide text-text-tertiary">
      <span className={`w-[7px] h-[7px] rounded-full ${COLOR_TIPUS[falta.tipus]}`} aria-hidden />
      {ETIQUETA_TIPUS[falta.tipus]}
    </div>
  );
}

function Suggeriments({ falta, onTria }: { falta: FaltaOrtografia; onTria: (s: string) => void }) {
  if (!falta.suggeriments.length) return <p className="text-[12px] text-text-tertiary italic">Sense suggeriments</p>;
  return (
    <div className="flex flex-wrap gap-6">
      {falta.suggeriments.map((s, i) => (
        <button
          key={`${s}-${i}`}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onTria(s)}
          className={`px-10 h-[28px] rounded-small text-[13px] font-medium border transition-colors ${
            i === 0 ? "bg-brand text-white border-brand hover:bg-brand-hover" : "bg-surface border-border text-text-primary hover:border-brand hover:text-brand"
          }`}
        >
          {s === "" ? <span className="italic opacity-80">(suprimir)</span> : s.replace(/ /g, " ")}
        </button>
      ))}
    </div>
  );
}

// ─── Menú de suggeriments sobre el document ─────────────────────────────────

export function SuggerimentsOrtografia({ ctrl }: { ctrl: ControladorOrtografia }) {
  useControladorOrtografia(ctrl);
  const c = ctrl.clicada;
  const close = useCallback(() => ctrl.tancaClicada(), [ctrl]);
  if (!c) return null;
  const f = c.falta;
  const paraula = esParaulaSola(f.text);
  return (
    <Popover anchor={null} point={{ x: c.rect.left, y: c.rect.bottom + 6 }} onClose={close} width={300}>
      <div className="px-12 py-8 space-y-8">
        <CapcaleraFalta falta={f} />
        <p className="text-[12.5px] text-text-primary leading-snug">{f.missatge}</p>
        <Suggeriments falta={f} onTria={(s) => ctrl.aplica(c, s)} />
      </div>
      <div className="border-t border-border mt-4 pt-4">
        <BotoMenu icon={<EyeOff size={14} />} label="Ignorar-ho tot" onClick={() => { ignoraTot(f.text); close(); }} />
        {paraula && f.tipus === "ortografia" && (
          <BotoMenu icon={<BookPlus size={14} />} label={`Afegir «${f.text}» al diccionari`} onClick={() => { afegeixAlDiccionari(f.text); close(); }} />
        )}
      </div>
    </Popover>
  );
}

function BotoMenu({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="w-full flex items-center gap-8 px-12 py-6 text-[12.5px] text-left hover:bg-background">
      <span className="text-text-secondary">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

// ─── Panell lateral ──────────────────────────────────────────────────────────

function contextDe(ctrl: ControladorOrtografia, f: FaltaDocument): { abans: string; error: string; despres: string } {
  const doc = ctrl.editor?.state.doc;
  if (!doc) return { abans: "", error: f.falta.text, despres: "" };
  const a = Math.max(0, f.from - 40);
  const b = Math.min(doc.content.size, f.to + 40);
  const safe = (x: number, y: number) => { try { return doc.textBetween(x, y, " ", " "); } catch { return ""; } };
  return { abans: safe(a, f.from), error: safe(f.from, f.to), despres: safe(f.to, b) };
}

export function MotorOrtografiaNota({ motor }: { motor: "languagetool" | "local" | null }) {
  if (motor !== "local") return null;
  return (
    <p className="text-[11px] leading-snug text-amber-800 bg-amber-50 border border-amber-100 rounded-small px-8 py-6">
      Revisió bàsica: el servei LanguageTool no està disponible, només es detecten les faltes més habituals.
      L&apos;administrador el pot activar amb <code className="font-mono">LANGUAGETOOL_URL</code>.
    </p>
  );
}

export function PanellOrtografia({ ctrl, onClose }: { ctrl: ControladorOrtografia; onClose: () => void }) {
  useControladorOrtografia(ctrl);
  const [filtre, setFiltre] = useState<TipusFalta | "tot">("tot");
  const faltes = ctrl.faltes;
  const recompte = useMemo(() => {
    const r: Record<TipusFalta, number> = { ortografia: 0, gramatica: 0, estil: 0, tipografia: 0 };
    faltes.forEach((f) => { r[f.falta.tipus]++; });
    return r;
  }, [faltes]);
  const visibles = filtre === "tot" ? faltes : faltes.filter((f) => f.falta.tipus === filtre);

  return (
    <aside
      className="fixed z-[320] bg-surface border-border shadow-[0_12px_40px_-12px_rgba(13,27,42,0.35)] flex flex-col
                 inset-x-0 bottom-0 max-h-[70dvh] rounded-t-[16px] border-t
                 sm:inset-x-auto sm:right-12 sm:top-[120px] sm:bottom-40 sm:w-[340px] sm:max-h-none sm:rounded-card sm:border"
      aria-label="Ortografia i gramàtica"
    >
      <div className="flex items-center gap-8 px-14 py-10 border-b border-border shrink-0">
        <SpellCheck size={16} className="text-brand" />
        <h2 className="flex-1 text-[14px] font-semibold text-text-primary">Ortografia i gramàtica</h2>
        {ctrl.revisant && <Loader2 size={14} className="animate-spin text-text-tertiary" aria-label="Revisant" />}
        <button type="button" onClick={() => ctrl.refresca()} title="Tornar a revisar" aria-label="Tornar a revisar" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
          <RefreshCw size={14} />
        </button>
        <button type="button" onClick={onClose} title="Tancar" aria-label="Tancar" className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
          <X size={15} />
        </button>
      </div>
      <div className="px-14 py-10 space-y-8 border-b border-border shrink-0">
        <div className="flex items-center justify-between gap-8">
          <SelectorIdiomaOrtografia value={ctrl.idioma} onChange={(v) => ctrl.setIdioma(v)} />
          <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
            <input type="checkbox" checked={ctrl.actiu} onChange={(e) => ctrl.setActiu(e.target.checked)} className="accent-[#0f4c81]" />
            Revisar mentre escric
          </label>
        </div>
        <div className="flex flex-wrap gap-4">
          {(["tot", "ortografia", "gramatica", "estil", "tipografia"] as const).map((t) => {
            const n = t === "tot" ? faltes.length : recompte[t];
            return (
              <button
                key={t}
                type="button"
                onClick={() => setFiltre(t)}
                className={`inline-flex items-center gap-5 h-[24px] px-8 rounded-pill text-[11.5px] font-medium border ${
                  filtre === t ? "bg-brand-light border-brand/30 text-brand" : "bg-surface border-border text-text-secondary hover:text-text-primary"
                }`}
              >
                {t !== "tot" && <span className={`w-[6px] h-[6px] rounded-full ${COLOR_TIPUS[t]}`} aria-hidden />}
                {t === "tot" ? "Totes" : ETIQUETA_TIPUS[t]} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
        <MotorOrtografiaNota motor={ctrl.motor} />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {!ctrl.actiu ? (
          <p className="p-16 text-[12.5px] text-text-secondary">La revisió està desactivada. Activa «Revisar mentre escric» per detectar faltes.</p>
        ) : visibles.length === 0 ? (
          <div className="flex flex-col items-center gap-8 py-32 px-16 text-center">
            <span className="w-[44px] h-[44px] rounded-full bg-green-50 text-green-600 flex items-center justify-center"><Check size={20} /></span>
            <p className="text-[13px] font-medium text-text-primary">{ctrl.revisant ? "Revisant el document…" : "No s'ha trobat cap falta"}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visibles.map((f, i) => {
              const ctx = contextDe(ctrl, f);
              return (
                <li key={`${f.from}-${i}`} className="px-14 py-10 space-y-6 hover:bg-background/60">
                  <button type="button" onClick={() => ctrl.ves(f)} className="block w-full text-left space-y-4">
                    <CapcaleraFalta falta={f.falta} />
                    <p className="text-[12.5px] text-text-secondary leading-snug">
                      …{ctx.abans.slice(-28)}<mark className="bg-rose-100 text-rose-900 rounded-[2px] px-1">{ctx.error}</mark>{ctx.despres.slice(0, 28)}…
                    </p>
                    <p className="text-[12px] text-text-primary leading-snug">{f.falta.missatge}</p>
                  </button>
                  <div className="flex flex-wrap items-center gap-6">
                    <Suggeriments falta={f.falta} onTria={(s) => ctrl.aplica(f, s)} />
                    <button type="button" onClick={() => ignoraTot(f.falta.text)} className="text-[11.5px] text-text-tertiary hover:text-text-primary underline-offset-2 hover:underline">
                      Ignorar
                    </button>
                    {esParaulaSola(f.falta.text) && f.falta.tipus === "ortografia" && (
                      <button type="button" onClick={() => afegeixAlDiccionari(f.falta.text)} className="text-[11.5px] text-text-tertiary hover:text-text-primary underline-offset-2 hover:underline">
                        Afegir al diccionari
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}

// ─── Diàleg pas a pas per a textos solts ────────────────────────────────────

export interface TextRevisable {
  id: string;
  /** On és (p.ex. «Full 1 · B4», «Diapositiva 3 · Títol») */
  lloc?: string;
  text: string;
}

interface Pas { id: string; lloc?: string; falta: FaltaOrtografia }

/**
 * Revisió ortogràfica de textos solts. `onReplace` rep el text sencer nou de
 * l'element (l'editor l'aplica on toqui: cel·la, quadre de text…).
 */
export function DialegOrtografiaTextos({
  items: itemsInicials, onReplace, onClose, titol = "Ortografia i gramàtica",
}: {
  items: TextRevisable[];
  onReplace: (id: string, nouText: string) => void;
  onClose: () => void;
  titol?: string;
}) {
  // Instantània dels textos en obrir el diàleg: els canvis que fa el mateix diàleg
  // (onReplace) tornen a renderitzar l'editor amb `items` nous, i no s'ha de reiniciar la revisió
  const [items] = useState(() => itemsInicials);
  const [idioma, setIdioma] = useState<IdiomaOrtografia>(() => idiomaDesat());
  const [passos, setPassos] = useState<Pas[] | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [motor, setMotor] = useState<"languagetool" | "local" | null>(null);
  const textsRef = useRef(new Map(items.map((i) => [i.id, i.text])));
  const [personalitzat, setPersonalitzat] = useState("");

  const revisa = useCallback(async (lang: IdiomaOrtografia) => {
    setPassos(null);
    setError(null);
    try {
      const r = await revisaBlocs(items.map((i) => ({ id: i.id, text: textsRef.current.get(i.id) ?? i.text })), lang);
      const out: Pas[] = [];
      for (const it of items) for (const f of r.get(it.id) ?? []) out.push({ id: it.id, lloc: it.lloc, falta: f });
      setPassos(out);
      setIndex(0);
      setMotor(motorActual());
    } catch {
      setError("No s'ha pogut fer la revisió");
      setPassos([]);
    }
  }, [items]);

  useEffect(() => { void revisa(idioma); }, [revisa, idioma]);

  const actual = passos?.[index] ?? null;
  useEffect(() => { setPersonalitzat(actual?.falta.suggeriments[0] ?? actual?.falta.text ?? ""); }, [actual]);

  const salta = () => setIndex((i) => i + 1);

  const canvia = (nou: string) => {
    if (!actual || !passos) return;
    const t = textsRef.current.get(actual.id) ?? "";
    const { offset, length } = actual.falta;
    if (t.slice(offset, offset + length) !== actual.falta.text) { salta(); return; }
    const nouText = t.slice(0, offset) + nou + t.slice(offset + length);
    textsRef.current.set(actual.id, nouText);
    onReplace(actual.id, nouText);
    const delta = nou.length - length;
    // Desplaça les faltes següents del mateix element
    setPassos(passos.map((p, i) => (i > index && p.id === actual.id && p.falta.offset >= offset + length
      ? { ...p, falta: { ...p.falta, offset: p.falta.offset + delta } }
      : p)));
    salta();
  };

  const ignoraTotes = () => {
    if (!actual || !passos) return;
    const k = actual.falta.text.toLocaleLowerCase("ca");
    ignoraTot(actual.falta.text);
    setPassos(passos.filter((p, i) => i <= index || p.falta.text.toLocaleLowerCase("ca") !== k));
    salta();
  };

  const afegeix = () => {
    if (!actual || !passos) return;
    const k = actual.falta.text.toLocaleLowerCase("ca");
    afegeixAlDiccionari(actual.falta.text);
    setPassos(passos.filter((p, i) => i <= index || p.falta.text.toLocaleLowerCase("ca") !== k));
    salta();
  };

  const text = actual ? (textsRef.current.get(actual.id) ?? "") : "";
  const total = passos?.length ?? 0;
  const acabat = passos !== null && index >= total;

  return (
    <OfficeDialog title={titol} icon={<SpellCheck size={17} />} onClose={onClose} width="sm:max-w-[560px]"
      footer={
        <div className="flex items-center gap-8">
          <SelectorIdiomaOrtografia value={idioma} onChange={(v) => { setIdioma(v); desaIdioma(v); }} />
          <div className="flex-1" />
          <button type="button" onClick={onClose} className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-medium hover:bg-background">
            {acabat ? "Tancar" : "Cancel·lar"}
          </button>
        </div>
      }
    >
      {passos === null ? (
        <div className="flex items-center gap-8 py-24 justify-center text-[13px] text-text-secondary"><Loader2 size={16} className="animate-spin" /> Revisant…</div>
      ) : error ? (
        <p className="text-[13px] text-red-700">{error}</p>
      ) : acabat ? (
        <div className="flex flex-col items-center gap-8 py-24 text-center">
          <span className="w-[48px] h-[48px] rounded-full bg-green-50 text-green-600 flex items-center justify-center"><Check size={22} /></span>
          <p className="text-[14px] font-semibold text-text-primary">{total ? "Revisió completada" : "No s'ha trobat cap falta"}</p>
          <p className="text-[12px] text-text-secondary">{items.length} {items.length === 1 ? "text revisat" : "textos revisats"}</p>
          <MotorOrtografiaNota motor={motor} />
        </div>
      ) : actual && (
        <div className="space-y-12">
          <div className="flex items-center justify-between gap-8">
            <CapcaleraFalta falta={actual.falta} />
            <span className="text-[11.5px] text-text-tertiary tabular-nums">{index + 1} de {total}{actual.lloc ? ` · ${actual.lloc}` : ""}</span>
          </div>
          <p className="text-[13px] text-text-primary">{actual.falta.missatge}</p>
          <div className="rounded-small border border-border bg-background/60 px-12 py-10 text-[13.5px] leading-relaxed text-text-primary max-h-[140px] overflow-auto whitespace-pre-wrap break-words">
            {text.slice(Math.max(0, actual.falta.offset - 120), actual.falta.offset)}
            <mark className="bg-rose-100 text-rose-900 rounded-[2px] px-1 underline decoration-wavy decoration-rose-500">{text.slice(actual.falta.offset, actual.falta.offset + actual.falta.length)}</mark>
            {text.slice(actual.falta.offset + actual.falta.length, actual.falta.offset + actual.falta.length + 120)}
          </div>
          <div>
            <p className="text-[11.5px] font-medium text-text-secondary mb-6">Suggeriments</p>
            <Suggeriments falta={actual.falta} onTria={canvia} />
          </div>
          <div className="flex gap-8">
            <input
              value={personalitzat}
              onChange={(e) => setPersonalitzat(e.target.value)}
              aria-label="Text de substitució"
              className="flex-1 min-w-0 h-[34px] px-10 rounded-small border border-border bg-surface text-[13px] outline-none focus:border-brand"
            />
            <button type="button" onClick={() => canvia(personalitzat)} className="h-[34px] px-12 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover">Canviar</button>
          </div>
          <div className="flex flex-wrap gap-6">
            <button type="button" onClick={salta} className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border text-[12.5px] hover:bg-background"><EyeOff size={13} /> Ignorar</button>
            <button type="button" onClick={ignoraTotes} className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border text-[12.5px] hover:bg-background">Ignorar-ho tot</button>
            {esParaulaSola(actual.falta.text) && actual.falta.tipus === "ortografia" && (
              <button type="button" onClick={afegeix} className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border text-[12.5px] hover:bg-background"><BookPlus size={13} /> Afegir al diccionari</button>
            )}
            <div className="flex-1" />
            <button type="button" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))} aria-label="Anterior" className="w-[30px] h-[30px] inline-flex items-center justify-center rounded-small border border-border disabled:opacity-40 hover:bg-background"><ChevronLeft size={14} /></button>
            <button type="button" onClick={salta} aria-label="Següent" className="w-[30px] h-[30px] inline-flex items-center justify-center rounded-small border border-border hover:bg-background"><ChevronRight size={14} /></button>
          </div>
          <MotorOrtografiaNota motor={motor} />
        </div>
      )}
    </OfficeDialog>
  );
}
