"use client";

/**
 * Editors reutilitzables (arxiu de mocions i preparador): xips amb
 * suggeriments, llista de textos ordenable (acords), votació per grups,
 * esmenes, posicions dels grups i zona per deixar-hi fitxers.
 */

import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, Upload, Users, X } from "lucide-react";
import { ActionButton, IconButton, controlCls, fieldCls, labelCls, textareaCls } from "@/components/municipi/tauler/ui";
import {
  SENTITS_VOT,
  SENTIT_VOT_LABEL,
  TIPUS_ESMENA,
  TIPUS_ESMENA_LABEL,
  type EsmenaMocio,
  type SentitVot,
  type TipusEsmena,
  type VotGrup,
} from "@/lib/municipi-coneixement-api";
import { ordinal } from "@/lib/municipi-mocions-api";
import { SENTIT_CLS, nomGrup, type GrupOpcio } from "./ui";
import { EXTENSIONS_CONEIXEMENT } from "./useConeixement";

// ─── Xips (etiquetes, àmbits, grups...) ──────────────────────────────────────

export function XipsInput({
  label,
  valor,
  onChange,
  suggeriments = [],
  placeholder = "Escriu i prem Intro",
  hint,
  normalitza = (s: string) => s.trim(),
  max = 20,
  disabled,
  prefix = "",
}: {
  label: string;
  valor: string[];
  onChange: (v: string[]) => void;
  suggeriments?: string[];
  placeholder?: string;
  hint?: React.ReactNode;
  normalitza?: (s: string) => string;
  max?: number;
  disabled?: boolean;
  prefix?: string;
}) {
  const [text, setText] = useState("");
  const id = useId();
  const llista = `${id}-sugg`;
  const afegeix = (raw: string) => {
    const parts = raw.split(/[,;\n]/).map(normalitza).filter(Boolean);
    if (!parts.length) return;
    const nou = [...valor];
    for (const p of parts) if (!nou.includes(p) && nou.length < max) nou.push(p);
    onChange(nou);
    setText("");
  };
  const restants = suggeriments.filter((s) => !valor.includes(s));
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className={`${fieldCls} min-h-[38px] py-4 flex flex-wrap items-center gap-4 focus-within:border-brand/60 focus-within:ring-[3px] focus-within:ring-brand/15`}>
        {valor.map((v) => (
          <span key={v} className="inline-flex items-center gap-3 max-w-full pl-8 pr-2 py-[1px] rounded-pill bg-brand-light text-brand text-[12px] font-medium">
            <span className="truncate">
              {prefix}
              {v}
            </span>
            {!disabled && (
              <button
                type="button"
                onClick={() => onChange(valor.filter((x) => x !== v))}
                className="inline-flex items-center justify-center w-[20px] h-[20px] rounded-full hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                aria-label={`Treu «${v}»`}
              >
                <X size={11} aria-hidden />
              </button>
            )}
          </span>
        ))}
        <input
          id={id}
          value={text}
          disabled={disabled || valor.length >= max}
          list={restants.length ? llista : undefined}
          onChange={(e) => {
            const v = e.target.value;
            // Triar una opció del datalist no dispara Intro: l'afegim si coincideix exactament
            if (restants.includes(v)) afegeix(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              afegeix(text);
            } else if (e.key === "Backspace" && !text && valor.length) {
              onChange(valor.slice(0, -1));
            }
          }}
          onBlur={() => text.trim() && afegeix(text)}
          placeholder={valor.length ? "" : placeholder}
          className="flex-1 min-w-[120px] h-[28px] bg-transparent outline-none text-[13px] placeholder:text-text-tertiary"
        />
        {restants.length > 0 && (
          <datalist id={llista}>
            {restants.slice(0, 60).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
      </div>
      {hint && <span className="block mt-4 text-[11px] text-text-tertiary">{hint}</span>}
    </div>
  );
}

// ─── Llista de textos ordenable ──────────────────────────────────────────────

export function LlistaEditor({
  label,
  valor,
  onChange,
  numeracio = "ordinal",
  placeholder,
  afegeixLabel = "Afegeix",
  files = 2,
  disabled,
  buit,
}: {
  label: string;
  valor: string[];
  onChange: (v: string[]) => void;
  numeracio?: "ordinal" | "numero" | "cap";
  placeholder?: string;
  afegeixLabel?: string;
  files?: number;
  disabled?: boolean;
  buit?: string;
}) {
  const refs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const mou = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= valor.length) return;
    const nou = [...valor];
    [nou[i], nou[j]] = [nou[j], nou[i]];
    onChange(nou);
    window.setTimeout(() => refs.current[j]?.focus(), 0);
  };
  const etiqueta = (i: number) => (numeracio === "ordinal" ? `${ordinal(i)}.–` : numeracio === "numero" ? `${i + 1}.` : "•");
  return (
    <fieldset className="min-w-0">
      <legend className={labelCls}>{label}</legend>
      {valor.length === 0 && buit && <p className="text-[12px] text-text-tertiary mb-6">{buit}</p>}
      <ol className="space-y-6">
        {valor.map((t, i) => (
          <li key={i} className="flex items-start gap-6">
            <span className="w-[64px] shrink-0 pt-8 text-[12px] font-bold text-text-primary tabular-nums text-right" aria-hidden>
              {etiqueta(i)}
            </span>
            <textarea
              ref={(el) => {
                refs.current[i] = el;
              }}
              aria-label={`${label}: ${numeracio === "ordinal" ? ordinal(i).toLowerCase() : `element ${i + 1}`}`}
              value={t}
              disabled={disabled}
              rows={files}
              placeholder={placeholder}
              onChange={(e) => onChange(valor.map((x, k) => (k === i ? e.target.value : x)))}
              className={`${textareaCls} resize-y flex-1 min-w-0`}
            />
            {!disabled && (
              <span className="flex flex-col sm:flex-row items-center shrink-0">
                <IconButton label="Puja" size={32} onClick={() => mou(i, -1)} disabled={i === 0}>
                  <ArrowUp size={14} />
                </IconButton>
                <IconButton label="Baixa" size={32} onClick={() => mou(i, 1)} disabled={i === valor.length - 1}>
                  <ArrowDown size={14} />
                </IconButton>
                <IconButton label="Elimina" tone="danger" size={32} onClick={() => onChange(valor.filter((_, k) => k !== i))}>
                  <Trash2 size={14} />
                </IconButton>
              </span>
            )}
          </li>
        ))}
      </ol>
      {!disabled && (
        <ActionButton
          size="sm"
          variant="ghost"
          className="mt-6"
          onClick={() => {
            onChange([...valor, ""]);
            window.setTimeout(() => refs.current[valor.length]?.focus(), 0);
          }}
        >
          <Plus size={12} aria-hidden /> {afegeixLabel}
        </ActionButton>
      )}
    </fieldset>
  );
}

// ─── Votació per grups ───────────────────────────────────────────────────────

export function VotacioEditor({
  valor,
  onChange,
  grups,
  disabled,
}: {
  valor: VotGrup[];
  onChange: (v: VotGrup[]) => void;
  grups: GrupOpcio[];
  disabled?: boolean;
}) {
  const id = useId();
  const actius = grups.filter((g) => g.actiu !== false);
  const falten = actius.filter((g) => !valor.some((v) => v.grupId === g.id));
  const canvia = (i: number, c: Partial<VotGrup>) => onChange(valor.map((v, k) => (k === i ? { ...v, ...c } : v)));
  return (
    <fieldset className="min-w-0">
      <legend className={labelCls}>Votació per grups</legend>
      {valor.length === 0 && <p className="text-[12px] text-text-tertiary mb-6">Encara no hi ha cap vot registrat.</p>}
      <ul className="space-y-6">
        {valor.map((v, i) => {
          const g = grups.find((x) => x.id === v.grupId);
          return (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_76px_auto] gap-6 items-center rounded-small border border-border bg-background/50 p-6">
              <span className="relative block min-w-0">
                <span className="absolute left-10 top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-[2px] pointer-events-none" style={{ backgroundColor: g?.color ?? "#cbd5e1" }} aria-hidden />
                <input
                  aria-label={`Grup del vot ${i + 1}`}
                  value={v.grup}
                  disabled={disabled}
                  list={`${id}-grups`}
                  onChange={(e) => {
                    const nom = e.target.value;
                    const coincident = grups.find((x) => nomGrup(x) === nom || x.nom === nom);
                    canvia(i, { grup: nom, grupId: coincident?.id ?? null });
                  }}
                  placeholder="Grup"
                  className={`${controlCls} h-[34px] pl-28`}
                />
              </span>
              <IconButton label={`Treu el vot de ${v.grup || "aquest grup"}`} tone="danger" size={32} disabled={disabled} onClick={() => onChange(valor.filter((_, k) => k !== i))} className="sm:order-last">
                <Trash2 size={14} />
              </IconButton>
              <select
                aria-label={`Sentit del vot de ${v.grup || `la fila ${i + 1}`}`}
                value={v.sentit}
                disabled={disabled}
                onChange={(e) => canvia(i, { sentit: e.target.value as SentitVot })}
                className={`${controlCls} h-[34px] font-semibold ${SENTIT_CLS[v.sentit].text}`}
              >
                {SENTITS_VOT.map((s) => (
                  <option key={s} value={s}>
                    {SENTIT_VOT_LABEL[s]}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={99}
                inputMode="numeric"
                aria-label={`Vots de ${v.grup || `la fila ${i + 1}`}`}
                placeholder="Vots"
                value={v.vots ?? ""}
                disabled={disabled}
                onChange={(e) => canvia(i, { vots: e.target.value === "" ? null : Math.max(0, Math.min(99, Number(e.target.value))) })}
                className={`${controlCls} h-[34px] tabular-nums`}
              />
            </li>
          );
        })}
      </ul>
      <datalist id={`${id}-grups`}>
        {grups.map((g) => (
          <option key={g.id} value={nomGrup(g)}>
            {g.nom}
          </option>
        ))}
      </datalist>
      {!disabled && (
        <div className="flex flex-wrap gap-6 mt-6">
          <ActionButton size="sm" variant="ghost" onClick={() => onChange([...valor, { grup: "", grupId: null, sentit: "FAVOR", vots: null }])}>
            <Plus size={12} aria-hidden /> Afegeix un vot
          </ActionButton>
          {falten.length > 0 && (
            <ActionButton size="sm" variant="ghost" onClick={() => onChange([...valor, ...omplVotacio(falten, "FAVOR")])}>
              <Users size={12} aria-hidden /> {valor.length ? `Afegeix els grups que falten (${falten.length})` : "Omple amb els grups del municipi"}
            </ActionButton>
          )}
        </div>
      )}
    </fieldset>
  );
}

export function omplVotacio(grups: GrupOpcio[], sentit: SentitVot): VotGrup[] {
  return grups.filter((g) => g.actiu !== false).map((g) => ({ grupId: g.id, grup: nomGrup(g), sentit, vots: null }));
}

// ─── Esmenes ─────────────────────────────────────────────────────────────────

export function EsmenesEditor({
  valor,
  onChange,
  grups,
  label = "Esmenes",
  disabled,
}: {
  valor: EsmenaMocio[];
  onChange: (v: EsmenaMocio[]) => void;
  grups: GrupOpcio[];
  label?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const canvia = (i: number, c: Partial<EsmenaMocio>) => onChange(valor.map((v, k) => (k === i ? { ...v, ...c } : v)));
  return (
    <fieldset className="min-w-0">
      <legend className={labelCls}>{label}</legend>
      {valor.length === 0 && <p className="text-[12px] text-text-tertiary mb-6">Cap esmena registrada.</p>}
      <ul className="space-y-8">
        {valor.map((e, i) => (
          <li key={i} className="rounded-small border border-border bg-background/50 p-8 space-y-6">
            <div className="grid gap-6 grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_88px_minmax(0,1fr)_auto] items-center">
              <input
                aria-label={`Grup que presenta l'esmena ${i + 1}`}
                placeholder="Grup"
                list={`${id}-grups`}
                value={e.grup}
                disabled={disabled}
                onChange={(ev) => canvia(i, { grup: ev.target.value })}
                className={`${controlCls} h-[34px]`}
              />
              <select aria-label={`Tipus de l'esmena ${i + 1}`} value={e.tipus} disabled={disabled} onChange={(ev) => canvia(i, { tipus: ev.target.value as TipusEsmena })} className={`${controlCls} h-[34px]`}>
                {TIPUS_ESMENA.map((t) => (
                  <option key={t} value={t}>
                    {TIPUS_ESMENA_LABEL[t]}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                aria-label={`Punt d'acord afectat per l'esmena ${i + 1}`}
                placeholder="Punt"
                value={e.punt ?? ""}
                disabled={disabled}
                onChange={(ev) => canvia(i, { punt: ev.target.value === "" ? null : Math.max(1, Number(ev.target.value)) })}
                className={`${controlCls} h-[34px] tabular-nums`}
              />
              <select
                aria-label={`L'esmena ${i + 1} es va acceptar?`}
                value={e.acceptada == null ? "" : e.acceptada ? "si" : "no"}
                disabled={disabled}
                onChange={(ev) => canvia(i, { acceptada: ev.target.value === "" ? null : ev.target.value === "si" })}
                className={`${controlCls} h-[34px]`}
              >
                <option value="">Acceptada? (no consta)</option>
                <option value="si">Acceptada</option>
                <option value="no">No acceptada</option>
              </select>
              {!disabled && (
                <IconButton label={`Elimina l'esmena ${i + 1}`} tone="danger" size={32} onClick={() => onChange(valor.filter((_, k) => k !== i))} className="justify-self-end">
                  <Trash2 size={14} />
                </IconButton>
              )}
            </div>
            <textarea
              aria-label={`Text de l'esmena ${i + 1}`}
              placeholder="Text de l'esmena"
              rows={2}
              value={e.text}
              disabled={disabled}
              onChange={(ev) => canvia(i, { text: ev.target.value })}
              className={`${textareaCls} resize-y`}
            />
          </li>
        ))}
      </ul>
      <datalist id={`${id}-grups`}>
        {grups.map((g) => (
          <option key={g.id} value={nomGrup(g)} />
        ))}
      </datalist>
      {!disabled && (
        <ActionButton size="sm" variant="ghost" className="mt-6" onClick={() => onChange([...valor, { grup: "", tipus: "MODIFICACIO", punt: null, text: "", acceptada: null }])}>
          <Plus size={12} aria-hidden /> Afegeix una esmena
        </ActionButton>
      )}
    </fieldset>
  );
}

// ─── Posicions dels grups ────────────────────────────────────────────────────

export function PosicionsEditor({
  valor,
  onChange,
  grups,
  disabled,
}: {
  valor: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  grups: GrupOpcio[];
  disabled?: boolean;
}) {
  const id = useId();
  const entrades = Object.entries(valor);
  const reconstrueix = (e: Array<[string, string]>) => onChange(Object.fromEntries(e));
  const pendents = grups.filter((g) => !(nomGrup(g) in valor) && g.actiu !== false);
  return (
    <fieldset className="min-w-0">
      <legend className={labelCls}>Posició de cada grup</legend>
      {entrades.length === 0 && <p className="text-[12px] text-text-tertiary mb-6">Argument principal de cada grup durant el debat.</p>}
      <ul className="space-y-6">
        {entrades.map(([grup, text], i) => (
          <li key={i} className="grid gap-6 sm:grid-cols-[160px_minmax(0,1fr)_auto] items-start">
            <input
              aria-label={`Grup ${i + 1}`}
              list={`${id}-grups`}
              value={grup}
              disabled={disabled}
              onChange={(e) => reconstrueix(entrades.map(([g, t], k) => (k === i ? [e.target.value, t] : [g, t])))}
              className={`${controlCls} h-[34px]`}
            />
            <textarea
              aria-label={`Posició de ${grup || `el grup ${i + 1}`}`}
              rows={2}
              value={text}
              disabled={disabled}
              onChange={(e) => reconstrueix(entrades.map(([g, t], k) => (k === i ? [g, e.target.value] : [g, t])))}
              className={`${textareaCls} resize-y`}
            />
            {!disabled && (
              <IconButton label={`Treu la posició de ${grup || "aquest grup"}`} tone="danger" size={32} onClick={() => reconstrueix(entrades.filter((_, k) => k !== i))}>
                <Trash2 size={14} />
              </IconButton>
            )}
          </li>
        ))}
      </ul>
      <datalist id={`${id}-grups`}>
        {grups.map((g) => (
          <option key={g.id} value={nomGrup(g)} />
        ))}
      </datalist>
      {!disabled && (
        <div className="flex flex-wrap gap-6 mt-6">
          <ActionButton
            size="sm"
            variant="ghost"
            onClick={() => {
              const nom = pendents[0] ? nomGrup(pendents[0]) : `Grup ${entrades.length + 1}`;
              reconstrueix([...entrades, [nom, ""]]);
            }}
          >
            <Plus size={12} aria-hidden /> Afegeix una posició
          </ActionButton>
        </div>
      )}
    </fieldset>
  );
}

// ─── Zona de fitxers ─────────────────────────────────────────────────────────

export function ZonaFitxers({
  onFitxers,
  multiple = false,
  ajuda = "PDF, DOCX, TXT o MD · màxim 25 MB",
  compacte = false,
  disabled,
}: {
  onFitxers: (f: File[]) => void;
  multiple?: boolean;
  ajuda?: string;
  compacte?: boolean;
  disabled?: boolean;
}) {
  const [sobre, setSobre] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        if (disabled) return;
        const f = Array.from(e.dataTransfer.files);
        onFitxers(multiple ? f : f.slice(0, 1));
      }}
      className={`rounded-card border-2 border-dashed text-center transition-colors motion-reduce:transition-none ${compacte ? "px-12 py-12" : "px-16 py-20"} ${
        sobre ? "border-brand bg-brand-light" : "border-border bg-background/60"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <Upload size={compacte ? 16 : 20} className={`mx-auto ${sobre ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
      <p className="mt-6 text-[13px] text-text-primary">
        <span className="hidden sm:inline">Arrossega-hi {multiple ? "els fitxers" : "el fitxer"} o </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => ref.current?.click()}
          className="inline-flex items-center min-h-[32px] font-semibold text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
        >
          <span className="sm:hidden">{multiple ? "Tria fitxers" : "Tria un fitxer"}</span>
          <span className="hidden sm:inline">{multiple ? "tria'ls" : "tria'l"}</span>
        </button>
      </p>
      <p className="mt-2 text-[11px] text-text-tertiary">{ajuda}</p>
      <input
        ref={ref}
        type="file"
        multiple={multiple}
        accept={EXTENSIONS_CONEIXEMENT.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFitxers(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}
