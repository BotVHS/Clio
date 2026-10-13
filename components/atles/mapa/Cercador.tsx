"use client";

/**
 * Cercador del mapa (combobox accessible). Cerca sense accents ni articles
 * (lib/atles-noms.ts → normalitza) per nom de municipi, comarca, vegueria, districte o
 * barri de Barcelona, codi INE i nom del cap de llista (si l'usuari el pot veure).
 * Drecera: «/» enfoca el cercador.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { normalitza } from "@/lib/atles-noms";
import type { AtlesFilaTaula } from "@/lib/atles-contracte";
import { nomVegueria, type GeoBarcelona, type IndexGeo } from "../comu/geometria";

export interface ResultatCerca {
  id: string;
  nom: string;
  sub: string;
  tipus: "Municipi" | "Comarca" | "Vegueria" | "Districte" | "Barri" | "Cap de llista";
}

interface Entrada extends ResultatCerca {
  clau: string;
  pes: number;
}

export function construeixEntrades(index: IndexGeo, bcn: GeoBarcelona | null, taula: ReadonlyArray<AtlesFilaTaula> | null): Entrada[] {
  const out: Entrada[] = [];
  for (const m of index.geo.municipis)
    out.push({ id: `M${m.ine}`, nom: m.nom, sub: `${index.comarca.get(m.comarca)?.nom ?? ""} · INE ${m.ine}`, tipus: "Municipi", clau: normalitza(m.nom), pes: m.pob ?? 0 });
  for (const c of index.geo.comarques) out.push({ id: `D${c.codi}`, nom: c.nom, sub: `${c.nMunicipis} municipis · capital: ${c.capital}`, tipus: "Comarca", clau: normalitza(c.nom), pes: 2e7 });
  for (const v of index.geo.vegueries) out.push({ id: `V${v.codi}`, nom: nomVegueria(v.nom), sub: `${v.nMunicipis} municipis`, tipus: "Vegueria", clau: normalitza(nomVegueria(v.nom)), pes: 3e7 });
  if (bcn) {
    for (const d of bcn.districtes) out.push({ id: `M${bcn.municipi}-D${d.codi}`, nom: d.nom, sub: `Districte de Barcelona`, tipus: "Districte", clau: normalitza(d.nom), pes: 1e5 });
    for (const b of bcn.barris)
      out.push({ id: `M${bcn.municipi}-B${b.codi}`, nom: b.nom, sub: `Barri · ${bcn.districtes.find((d) => d.codi === b.districte)?.nom ?? "Barcelona"}`, tipus: "Barri", clau: normalitza(b.nom), pes: 1e4 });
  }
  for (const f of taula ?? []) {
    const nom = f.capDeLlista?.nom;
    if (!nom) continue;
    out.push({ id: f.ambitId, nom, sub: `Cap de llista · ${f.nom}${f.capConfirmat ? "" : " (per confirmar)"}`, tipus: "Cap de llista", clau: normalitza(nom), pes: 1 });
  }
  return out;
}

export function cerca(entrades: ReadonlyArray<Entrada>, text: string, limit = 12): ResultatCerca[] {
  const net = text.trim();
  if (!net) return [];
  if (/^\d{5}$/.test(net)) return entrades.filter((e) => e.id === `M${net}`).slice(0, 1);
  const q = normalitza(net);
  if (!q) return [];
  const puntua = (e: Entrada) => {
    if (e.clau === q) return 0;
    if (e.clau.startsWith(q)) return 1;
    if (e.clau.split(" ").some((p) => p.startsWith(q))) return 2;
    if (e.clau.includes(q)) return 3;
    return 9;
  };
  return entrades
    .map((e) => ({ e, p: puntua(e) }))
    .filter((x) => x.p < 9)
    .sort((a, b) => a.p - b.p || b.e.pes - a.e.pes)
    .slice(0, limit)
    .map(({ e }) => ({ id: e.id, nom: e.nom, sub: e.sub, tipus: e.tipus }));
}

export function Cercador({
  index,
  bcn,
  taula,
  carregantTaula,
  onFocus,
  onTria,
}: {
  index: IndexGeo | null;
  bcn: GeoBarcelona | null;
  taula: ReadonlyArray<AtlesFilaTaula> | null;
  carregantTaula: boolean;
  /** Primer focus: per carregar les dades opcionals (barris, caps de llista) */
  onFocus?: () => void;
  onTria: (r: ResultatCerca) => void;
}) {
  const [text, setText] = useState("");
  const [obert, setObert] = useState(false);
  const [actiu, setActiu] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const entrades = useMemo(() => (index ? construeixEntrades(index, bcn, taula) : []), [index, bcn, taula]);
  const resultats = useMemo(() => cerca(entrades, text), [entrades, text]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const tria = (r: ResultatCerca) => {
    onTria(r);
    setText("");
    setObert(false);
    input.current?.blur();
  };

  const mostraLlista = obert && text.trim().length > 0;
  return (
    <div className="relative w-full sm:w-[300px]">
      <label htmlFor={`${id}-i`} className="sr-only">
        Cerca un municipi, una comarca o un cap de llista
      </label>
      <Search size={14} aria-hidden="true" className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
      <input
        ref={input}
        id={`${id}-i`}
        type="search"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        aria-expanded={mostraLlista}
        aria-controls={`${id}-l`}
        aria-autocomplete="list"
        aria-activedescendant={mostraLlista && resultats[actiu] ? `${id}-o${actiu}` : undefined}
        placeholder="Cerca un municipi o una comarca…"
        value={text}
        onFocus={() => {
          setObert(true);
          onFocus?.();
        }}
        onBlur={() => setTimeout(() => setObert(false), 150)}
        onChange={(e) => {
          setText(e.target.value);
          setActiu(0);
          setObert(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiu((a) => Math.min(resultats.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiu((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter" && resultats[actiu]) {
            e.preventDefault();
            tria(resultats[actiu]);
          } else if (e.key === "Escape") {
            if (text) setText("");
            else input.current?.blur();
          }
        }}
        className="w-full h-36 pl-32 pr-32 rounded-small border border-border bg-surface text-[13px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" aria-label="Esborra la cerca" onClick={() => setText("")} className="absolute right-4 top-1/2 -translate-y-1/2 w-28 h-28 flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary">
          <X size={14} aria-hidden="true" />
        </button>
      )}
      {mostraLlista && (
        <ul id={`${id}-l`} role="listbox" aria-label="Resultats de la cerca" className="absolute z-40 mt-4 w-full sm:w-[360px] max-h-[360px] overflow-y-auto rounded-card bg-surface border border-border shadow-card-hover py-4">
          {resultats.length === 0 ? (
            <li className="px-12 py-10 text-[13px] text-text-secondary" role="option" aria-selected={false} aria-disabled>
              Cap resultat per «{text.trim()}».
            </li>
          ) : (
            resultats.map((r, i) => (
              <li
                key={`${r.tipus}-${r.id}-${r.nom}`}
                id={`${id}-o${i}`}
                role="option"
                aria-selected={i === actiu}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => tria(r)}
                onMouseEnter={() => setActiu(i)}
                className={`px-12 py-6 cursor-pointer flex items-baseline gap-8 ${i === actiu ? "bg-brand-light" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-text-primary truncate">{r.nom}</span>
                  <span className="block text-[11px] text-text-secondary truncate">{r.sub}</span>
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary shrink-0">{r.tipus}</span>
              </li>
            ))
          )}
          {carregantTaula && (
            <li className="px-12 py-6 text-[11px] text-text-tertiary flex items-center gap-6" aria-hidden="true">
              <Loader2 size={12} className="animate-spin motion-reduce:animate-none" /> Carregant els caps de llista…
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
