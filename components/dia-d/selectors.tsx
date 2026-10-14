"use client";

/**
 * Selectors amb cerca (combobox ARIA 1.2): municipi (diccionari local), persona i mesa (API).
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { DIAD_RUTES, type Mesa, type Pagina, type PersonaMinima, type RolPersona } from "@/lib/diad-contracte";
import { normalitzaText } from "@/lib/diad-core";
import { ambParams, diadFetch } from "./api";
import { useDiaD } from "./DiaDContext";
import { E } from "./etiquetes";
import { classeControl } from "./ui";

interface Opcio {
  valor: string;
  text: string;
  sub?: string;
}

function Combobox({
  id,
  etiqueta,
  valorText,
  opcions,
  cerca,
  setCerca,
  onTria,
  onNeteja,
  placeholder,
  carregant,
  buit,
  describedBy,
  autoFocus,
}: {
  id?: string;
  etiqueta: string;
  valorText: string | null;
  opcions: Opcio[];
  cerca: string;
  setCerca: (s: string) => void;
  onTria: (o: Opcio) => void;
  onNeteja?: () => void;
  placeholder?: string;
  carregant?: boolean;
  buit?: string;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const autoId = useId();
  const cid = id ?? autoId;
  const listId = `${cid}-llista`;
  const [obert, setObert] = useState(false);
  const [actiu, setActiu] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setActiu(0), [opcions.length, cerca]);
  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setObert(false);
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  if (valorText !== null) {
    return (
      <div className="flex items-center gap-6">
        <div id={cid} className={`${classeControl} flex items-center bg-background`} aria-label={etiqueta}>
          <span className="truncate">{valorText}</span>
        </div>
        {onNeteja && (
          <button type="button" onClick={onNeteja} aria-label={`Canvia: ${etiqueta}`} className="inline-flex items-center justify-center w-[36px] h-[36px] rounded-small border border-border bg-surface text-text-secondary hover:text-text-primary shrink-0">
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  const tria = (o: Opcio) => {
    onTria(o);
    setObert(false);
  };

  return (
    <div ref={ref} className="relative">
      <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
      <input
        id={cid}
        role="combobox"
        aria-expanded={obert}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={obert && opcions[actiu] ? `${listId}-${actiu}` : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        autoFocus={autoFocus}
        data-autofocus={autoFocus ? true : undefined}
        value={cerca}
        placeholder={placeholder}
        onChange={(e) => {
          setCerca(e.target.value);
          setObert(true);
        }}
        onFocus={() => setObert(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setObert(true);
            setActiu((a) => Math.min(a + 1, opcions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiu((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && obert && opcions[actiu]) {
            e.preventDefault();
            tria(opcions[actiu]);
          } else if (e.key === "Escape" && obert) {
            e.stopPropagation();
            setObert(false);
          }
        }}
        className={`${classeControl} pl-28`}
      />
      {obert && (cerca.trim() || opcions.length > 0) && (
        <ul id={listId} role="listbox" aria-label={etiqueta} className="absolute z-[320] mt-4 w-full max-h-[260px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-md py-4">
          {carregant && <li className="px-10 py-8 text-[12px] text-text-secondary">Cercant…</li>}
          {!carregant && opcions.length === 0 && <li className="px-10 py-8 text-[12px] text-text-secondary">{buit ?? "Cap resultat"}</li>}
          {opcions.map((o, i) => (
            <li
              key={o.valor}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === actiu}
              onMouseDown={(e) => {
                e.preventDefault();
                tria(o);
              }}
              onMouseEnter={() => setActiu(i)}
              className={`px-10 py-6 cursor-pointer ${i === actiu ? "bg-brand-light" : ""}`}
            >
              <span className="block text-[13px] text-text-primary">{o.text}</span>
              {o.sub && <span className="block text-[11px] text-text-secondary">{o.sub}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Municipi de Catalunya (cerca local pel nom o pel codi INE). */
export function SelectorMunicipi({ valor, onChange, etiqueta = "Municipi", id, describedBy }: { valor: string | null; onChange: (ine: string | null) => void; etiqueta?: string; id?: string; describedBy?: string }) {
  const { territori, nomMunicipi, nomComarca } = useDiaD();
  const [cerca, setCerca] = useState("");
  const index = useMemo(() => territori.municipis.map((m) => ({ m, n: normalitzaText(m[1]) })), [territori]);
  const opcions = useMemo(() => {
    const q = normalitzaText(cerca.trim());
    if (!q) return [];
    const out: Opcio[] = [];
    for (const { m, n } of index) {
      if (m[0].startsWith(cerca.trim()) || n.includes(q)) out.push({ valor: m[0], text: m[1], sub: `${nomComarca(m[2])} · INE ${m[0]}` });
      if (out.length >= 12) break;
    }
    return out.sort((a, b) => (normalitzaText(a.text).startsWith(q) ? 0 : 1) - (normalitzaText(b.text).startsWith(q) ? 0 : 1));
  }, [cerca, index, nomComarca]);
  return (
    <Combobox
      id={id}
      describedBy={describedBy}
      etiqueta={etiqueta}
      valorText={valor ? `${nomMunicipi(valor)} (${valor})` : null}
      opcions={opcions}
      cerca={cerca}
      setCerca={setCerca}
      onTria={(o) => {
        onChange(o.valor);
        setCerca("");
      }}
      onNeteja={() => onChange(null)}
      placeholder="Escriu el nom o el codi INE"
      buit="Cap municipi coincideix"
    />
  );
}

/** Persona de l'elecció (cerca per nom a l'API; mai mostra DNI ni telèfon en clar). */
export function SelectorPersona({
  valor,
  onChange,
  etiqueta = "Persona",
  id,
  rol,
  autoFocus,
}: {
  valor: { id: string; nom: string } | null;
  onChange: (p: PersonaMinima | null) => void;
  etiqueta?: string;
  id?: string;
  rol?: RolPersona;
  autoFocus?: boolean;
}) {
  const { eleccioId, nomMunicipi } = useDiaD();
  const [cerca, setCerca] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setDeb(cerca.trim()), 250);
    return () => window.clearTimeout(t);
  }, [cerca]);
  const q = useQuery({
    queryKey: ["diad", eleccioId, "persones-cerca", deb, rol ?? ""],
    queryFn: () => diadFetch<Pagina<PersonaMinima>>(ambParams(DIAD_RUTES.persones(eleccioId), { q: deb, rol, limit: 15 })),
    enabled: deb.length >= 2,
    staleTime: 15_000,
  });
  const items = q.data?.items ?? [];
  const opcions: Opcio[] = deb.length >= 2 ? items.map((p) => ({ valor: p.id, text: p.nom, sub: `${E.rol[p.rolPrincipal]}${p.municipiIne ? ` · ${nomMunicipi(p.municipiIne)}` : ""} · ${p.assignacions} assignacions` })) : [];
  return (
    <Combobox
      id={id}
      autoFocus={autoFocus}
      etiqueta={etiqueta}
      valorText={valor ? valor.nom : null}
      opcions={opcions}
      cerca={cerca}
      setCerca={setCerca}
      carregant={q.isFetching}
      onTria={(o) => {
        const p = items.find((x) => x.id === o.valor) ?? null;
        onChange(p);
        setCerca("");
      }}
      onNeteja={() => onChange(null)}
      placeholder="Escriu almenys 2 lletres del nom"
      buit={q.isError ? "No s'ha pogut cercar" : "Cap persona coincideix"}
    />
  );
}

/** Mesa de l'elecció (codi complet, secció o nom del col·legi). */
export function SelectorMesa({ valor, onChange, etiqueta = "Mesa", id, municipiIne }: { valor: { id: string; codi: string } | null; onChange: (m: Mesa | null) => void; etiqueta?: string; id?: string; municipiIne?: string | null }) {
  const { eleccioId, nomMunicipi } = useDiaD();
  const [cerca, setCerca] = useState("");
  const [deb, setDeb] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setDeb(cerca.trim()), 250);
    return () => window.clearTimeout(t);
  }, [cerca]);
  const q = useQuery({
    queryKey: ["diad", eleccioId, "meses-cerca", deb, municipiIne ?? ""],
    queryFn: () => diadFetch<Pagina<Mesa>>(ambParams(DIAD_RUTES.meses(eleccioId), { q: deb, municipiIne, limit: 15 })),
    enabled: deb.length >= 1,
    staleTime: 15_000,
  });
  const items = q.data?.items ?? [];
  const opcions: Opcio[] = deb ? items.map((m) => ({ valor: m.id, text: `Mesa ${m.codi}`, sub: `${nomMunicipi(m.municipiIne)}${m.colegiNom ? ` · ${m.colegiNom}` : ""}` })) : [];
  return (
    <Combobox
      id={id}
      etiqueta={etiqueta}
      valorText={valor ? `Mesa ${valor.codi}` : null}
      opcions={opcions}
      cerca={cerca}
      setCerca={setCerca}
      carregant={q.isFetching}
      onTria={(o) => {
        onChange(items.find((x) => x.id === o.valor) ?? null);
        setCerca("");
      }}
      onNeteja={() => onChange(null)}
      placeholder="Codi (08-019-02-015-B), secció o col·legi"
      buit={q.isError ? "No s'ha pogut cercar" : "Cap mesa coincideix"}
    />
  );
}
