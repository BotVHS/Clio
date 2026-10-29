"use client";

/**
 * Selector de l'ABAST d'una clau MCP o d'un accés OAuth: plantilles, nivell per
 * àmbit (Cap / Lectura / Escriptura), municipis i la llista d'eines que veurà la
 * IA. Només deixa triar fins al nivell que l'usuari té a Clio (l'abast restringeix,
 * mai amplia). Contracte: lib/mcp-permisos.ts i GET /api/me/mcp-cataleg.
 */

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Eye, Pencil, Ban, AlertTriangle, MapPin, Check } from "lucide-react";
import type { PermisosMcp, NivellAmbit } from "@/lib/mcp-permisos";
import type { AmbitMcp } from "@/lib/mcp-cataleg";

export interface EinaCatalegUi {
  nom: string;
  titol: string;
  descripcio: string;
  acces: "LECTURA" | "ESCRIPTURA";
  destructiva: boolean;
  disponible: boolean;
}

export interface AmbitCatalegUi {
  id: AmbitMcp;
  label: string;
  descripcio: string;
  municipal: boolean;
  escriptura: boolean;
  nivellMaxim: NivellAmbit | null;
  eines: EinaCatalegUi[];
}

export interface CatalegMcpUi {
  ambits: AmbitCatalegUi[];
  municipis: Array<{ slug: string; nom: string }>;
  plantilles: Array<{ id: string; label: string; descripcio: string; permisos: PermisosMcp }>;
  totalEines: number;
}

type Opcio = "CAP" | NivellAmbit;

const OPCIONS: Array<{ id: Opcio; label: string; icon: typeof Eye }> = [
  { id: "CAP", label: "Cap", icon: Ban },
  { id: "LECTURA", label: "Lectura", icon: Eye },
  { id: "ESCRIPTURA", label: "Escriptura", icon: Pencil },
];

/** Retalla uns permisos al que l'usuari pot donar (plantilles, abast antic). */
export function ajustarAlCataleg(p: PermisosMcp, c: CatalegMcpUi): PermisosMcp {
  const ambits: PermisosMcp["ambits"] = {};
  for (const a of c.ambits) {
    const v = p.ambits[a.id];
    if (!v || !a.nivellMaxim) continue;
    ambits[a.id] = v === "ESCRIPTURA" && a.nivellMaxim === "ESCRIPTURA" ? "ESCRIPTURA" : "LECTURA";
  }
  const slugs = new Set(c.municipis.map((m) => m.slug));
  return { ambits, municipis: p.municipis ? p.municipis.filter((s) => slugs.has(s)) : null };
}

/** Eines que veurà la IA amb aquest abast (aproximació de la UI; el servidor és qui mana). */
export function einesVisibles(p: PermisosMcp, c: CatalegMcpUi): number {
  let n = 0;
  for (const a of c.ambits) {
    const v = p.ambits[a.id];
    if (!v) continue;
    n += a.eines.filter((e) => e.disponible && (v === "ESCRIPTURA" || e.acces === "LECTURA")).length;
  }
  return n;
}

export function validarSeleccio(p: PermisosMcp): string | null {
  if (!Object.keys(p.ambits).length) return "Tria com a mínim un àmbit amb accés.";
  if (p.municipis && !p.municipis.length) return "Tria com a mínim un municipi, o «Tots els meus municipis».";
  return null;
}

export function SelectorPermisosMcp({
  cataleg,
  value,
  onChange,
  compacte = false,
}: {
  cataleg: CatalegMcpUi;
  value: PermisosMcp;
  onChange: (p: PermisosMcp) => void;
  /** Sense descripcions llargues (pantalla de consentiment) */
  compacte?: boolean;
}) {
  const [obert, setObert] = useState<AmbitMcp | null>(null);
  const plantillaActiva = useMemo(() => {
    const clau = (p: PermisosMcp) => JSON.stringify({ a: Object.entries(p.ambits).sort(), m: p.municipis });
    const actual = clau(value);
    return cataleg.plantilles.find((t) => clau(ajustarAlCataleg(t.permisos, cataleg)) === actual)?.id ?? null;
  }, [value, cataleg]);

  const algunMunicipal = cataleg.ambits.some((a) => a.municipal && value.ambits[a.id]);
  const nEines = einesVisibles(value, cataleg);
  const nEscriptura = cataleg.ambits.filter((a) => value.ambits[a.id] === "ESCRIPTURA").length;

  function setNivell(id: AmbitMcp, o: Opcio) {
    const ambits = { ...value.ambits };
    if (o === "CAP") delete ambits[id];
    else ambits[id] = o;
    onChange({ ...value, ambits });
  }

  function setTotsMunicipis(tots: boolean) {
    onChange({ ...value, municipis: tots ? null : cataleg.municipis.map((m) => m.slug) });
  }

  function toggleMunicipi(slug: string) {
    const actual = value.municipis ?? [];
    onChange({ ...value, municipis: actual.includes(slug) ? actual.filter((s) => s !== slug) : [...actual, slug] });
  }

  return (
    <div className="space-y-20">
      {/* Plantilles */}
      <fieldset>
        <legend className="text-section-label uppercase text-text-tertiary mb-8">Punt de partida</legend>
        <div className="grid gap-8 sm:grid-cols-3">
          {cataleg.plantilles.map((t) => {
            const actiu = plantillaActiva === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={actiu}
                onClick={() => onChange(ajustarAlCataleg(t.permisos, cataleg))}
                className={`text-left rounded-card border px-12 py-10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  actiu ? "border-brand bg-brand-light" : "border-border bg-surface hover:border-text-tertiary"
                }`}
              >
                <span className="flex items-center gap-6 text-[13px] font-semibold text-text-primary">
                  {actiu && <Check size={13} className="text-brand" aria-hidden />}
                  {t.label}
                </span>
                {!compacte && <span className="block mt-3 text-[11px] text-text-secondary leading-snug">{t.descripcio}</span>}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Àmbits */}
      <fieldset>
        <legend className="text-section-label uppercase text-text-tertiary mb-8">Què pot fer la IA</legend>
        <ul className="border border-border rounded-card divide-y divide-border bg-surface overflow-hidden">
          {cataleg.ambits.map((a) => {
            const v: Opcio = value.ambits[a.id] ?? "CAP";
            const expandit = obert === a.id;
            const lectures = a.eines.filter((e) => e.acces === "LECTURA").length;
            const escriptures = a.eines.length - lectures;
            return (
              <li key={a.id}>
                <div className="flex flex-col sm:flex-row sm:items-center gap-8 px-12 py-10">
                  <button
                    type="button"
                    onClick={() => setObert(expandit ? null : a.id)}
                    aria-expanded={expandit}
                    className="flex items-start gap-6 flex-1 min-w-0 text-left rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                  >
                    {expandit ? <ChevronDown size={14} className="mt-2 shrink-0 text-text-tertiary" aria-hidden /> : <ChevronRight size={14} className="mt-2 shrink-0 text-text-tertiary" aria-hidden />}
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary">
                        {a.label}
                        {a.municipal && <MapPin size={11} className="inline ml-4 -mt-1 text-text-tertiary" aria-label="per municipi" />}
                        {a.id === "reunions" && <span className="ml-6 rounded-[4px] bg-orange-50 px-4 py-px text-[10px] font-semibold uppercase tracking-wide text-orange-700">Sensible</span>}
                      </span>
                      {a.id === "reunions" && !compacte && (
                        <span className="block text-[11px] text-orange-700 leading-snug">Inclou transcripcions, contradiccions i perfils dels interlocutors. Les claus antigues no hi tenen accés si no l'actives.</span>
                      )}
                      {!compacte && <span className="block text-[11px] text-text-secondary leading-snug">{a.descripcio}</span>}
                      <span className="block text-[11px] text-text-tertiary">
                        {lectures} de lectura{escriptures ? ` · ${escriptures} d'escriptura` : ""}
                        {!a.nivellMaxim && " · no hi tens accés a Clio"}
                      </span>
                    </span>
                  </button>
                  <div role="radiogroup" aria-label={`Nivell d'accés a ${a.label}`} className="flex shrink-0 rounded-small border border-border overflow-hidden self-start sm:self-auto">
                    {OPCIONS.map((o) => {
                      const deshabilitat =
                        (o.id === "LECTURA" && !a.nivellMaxim) || (o.id === "ESCRIPTURA" && (!a.escriptura || a.nivellMaxim !== "ESCRIPTURA"));
                      const actiu = v === o.id;
                      const Icona = o.icon;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          role="radio"
                          aria-checked={actiu}
                          disabled={deshabilitat}
                          title={
                            deshabilitat
                              ? o.id === "ESCRIPTURA" && !a.escriptura
                                ? "Aquest àmbit no té eines d'escriptura"
                                : "No tens aquest permís a Clio"
                              : undefined
                          }
                          onClick={() => setNivell(a.id, o.id)}
                          className={`flex items-center gap-4 px-10 min-h-[32px] text-[12px] font-medium border-l first:border-l-0 border-border transition-colors disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 ${
                            actiu
                              ? o.id === "ESCRIPTURA"
                                ? "bg-amber-50 text-amber-800"
                                : o.id === "LECTURA"
                                  ? "bg-brand-light text-brand"
                                  : "bg-background text-text-primary"
                              : "bg-surface text-text-secondary hover:bg-background"
                          }`}
                        >
                          <Icona size={12} aria-hidden />
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {expandit && (
                  <ul className="px-12 pb-10 pl-[32px] space-y-4">
                    {a.eines.map((e) => {
                      const inclosa = e.disponible && (v === "ESCRIPTURA" || (v === "LECTURA" && e.acces === "LECTURA"));
                      return (
                        <li key={e.nom} className={`flex items-start gap-8 text-[12px] ${inclosa ? "text-text-primary" : "text-text-tertiary"}`}>
                          <span
                            className={`mt-[3px] shrink-0 inline-flex items-center rounded-pill px-6 py-[1px] text-[10px] font-semibold ${
                              e.acces === "LECTURA" ? "bg-brand-light text-brand" : e.destructiva ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {e.acces === "LECTURA" ? "Lectura" : e.destructiva ? "Substitueix" : "Escriptura"}
                          </span>
                          <span className="min-w-0">
                            <span className={inclosa ? "font-medium" : "line-through decoration-text-tertiary/50"}>{e.titol}</span>{" "}
                            <code className="text-[10px] text-text-tertiary">{e.nom}</code>
                            {!e.disponible && <span className="text-[10px] text-text-tertiary"> · no tens aquest permís a Clio</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      {/* Municipis */}
      {algunMunicipal && cataleg.municipis.length > 0 && (
        <fieldset>
          <legend className="text-section-label uppercase text-text-tertiary mb-8">Municipis</legend>
          <div className="space-y-8 border border-border rounded-card bg-surface px-12 py-10">
            <label className="flex items-center gap-8 text-[13px] text-text-primary cursor-pointer">
              <input type="radio" name="mcp-municipis" checked={value.municipis === null} onChange={() => setTotsMunicipis(true)} className="accent-brand" />
              Tots els meus municipis{" "}
              <span className="text-[11px] text-text-tertiary">(també els que se m&apos;assignin més endavant)</span>
            </label>
            <label className="flex items-center gap-8 text-[13px] text-text-primary cursor-pointer">
              <input type="radio" name="mcp-municipis" checked={value.municipis !== null} onChange={() => setTotsMunicipis(false)} className="accent-brand" />
              Només aquests:
            </label>
            {value.municipis !== null && (
              <div className="flex flex-wrap gap-6 pl-[24px]">
                {cataleg.municipis.map((m) => {
                  const actiu = value.municipis!.includes(m.slug);
                  return (
                    <button
                      key={m.slug}
                      type="button"
                      aria-pressed={actiu}
                      onClick={() => toggleMunicipi(m.slug)}
                      className={`inline-flex items-center gap-4 rounded-pill border px-10 min-h-[28px] text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                        actiu ? "border-brand bg-brand-light text-brand font-medium" : "border-border text-text-secondary hover:border-text-tertiary"
                      }`}
                    >
                      {actiu && <Check size={11} aria-hidden />}
                      {m.nom}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-text-tertiary">S&apos;aplica als plens, decrets, juntes, preparació, Base de Coneixement, mocions, programa i Altaveu.</p>
          </div>
        </fieldset>
      )}

      {/* Resum */}
      <div role="status" className="flex flex-wrap items-center gap-x-12 gap-y-4 rounded-card bg-background border border-border px-12 py-10 text-[12px] text-text-secondary">
        <span>
          <strong className="text-text-primary">{nEines}</strong> eines visibles per a la IA
        </span>
        <span>
          <strong className="text-text-primary">{nEscriptura}</strong> àmbit{nEscriptura === 1 ? "" : "s"} amb escriptura
        </span>
        <span>{value.municipis === null ? "Tots els municipis" : `${value.municipis.length} municipi${value.municipis.length === 1 ? "" : "s"}`}</span>
        {nEscriptura > 0 && (
          <span className="flex items-center gap-4 text-amber-800">
            <AlertTriangle size={12} aria-hidden /> La IA podrà crear i modificar dades en el teu nom
          </span>
        )}
      </div>
    </div>
  );
}
