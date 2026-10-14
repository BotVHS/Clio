"use client";

/** Combobox per triar un àmbit de l'Atles (cerca sense accents a /api/atles/ambits). */

import { useEffect, useId, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import { ATLES_API, type AtlesAmbitLlista, type AtlesAmbitResum, type AtlesAmbitTipus } from "@/lib/atles-contracte";
import { ambParams, atlesFetch } from "./api";
import { CLASSE_CAMP } from "./ui";
import { TIPUS_AMBIT } from "./format";

export function SelectorAmbit({
  valor,
  onTria,
  tipus,
  etiqueta = "Àmbit",
  placeholder = "Cerca una comarca, vegueria o municipi…",
  compacte,
}: {
  valor: { id: string; nom: string } | null;
  onTria: (a: AtlesAmbitResum | null) => void;
  tipus?: AtlesAmbitTipus[];
  etiqueta?: string;
  placeholder?: string;
  compacte?: boolean;
}) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<AtlesAmbitResum[]>([]);
  const [obert, setObert] = useState(false);
  const [actiu, setActiu] = useState(-1);
  const id = useId();
  const tipusText = tipus?.join(",");

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setRes([]);
      return;
    }
    const t = setTimeout(() => {
      atlesFetch<AtlesAmbitLlista>(ambParams(ATLES_API.ambits, { q: text, tipus: tipusText, limit: 10 }))
        .then((r) => {
          setRes(r.ambits);
          setObert(true);
          setActiu(-1);
        })
        .catch(() => setRes([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, tipusText]);

  if (valor) {
    return (
      <div className={compacte ? "" : "flex flex-col gap-4"}>
        {!compacte && <span className="text-[12px] font-semibold text-text-primary">{etiqueta}</span>}
        <span className="inline-flex items-center gap-6 min-h-[36px] max-w-full rounded-pill border border-brand/30 bg-brand-light pl-10 pr-4 text-[12px] font-semibold text-brand">
          <MapPin size={12} aria-hidden="true" />
          <span className="truncate">{valor.nom}</span>
          <button type="button" onClick={() => onTria(null)} aria-label={`Treu el filtre d'àmbit ${valor.nom}`} className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-full hover:bg-white/70">
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className={compacte ? "sr-only" : "text-[12px] font-semibold text-text-primary"}>
        {etiqueta}
      </label>
      <div className={`relative ${compacte ? "" : "mt-4"}`}>
        <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
        <input
          id={id}
          role="combobox"
          aria-expanded={obert && res.length > 0}
          aria-controls={`${id}-llista`}
          aria-autocomplete="list"
          aria-activedescendant={actiu >= 0 ? `${id}-${actiu}` : undefined}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onBlur={() => setTimeout(() => setObert(false), 150)}
          onFocus={() => res.length && setObert(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiu((a) => Math.min(res.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiu((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && actiu >= 0) {
              e.preventDefault();
              onTria(res[actiu]);
              setQ("");
              setObert(false);
            } else if (e.key === "Escape") setObert(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`${CLASSE_CAMP} pl-32`}
        />
      </div>
      {obert && res.length > 0 && (
        <ul id={`${id}-llista`} role="listbox" className="absolute z-30 mt-4 w-full max-h-[280px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-md">
          {res.map((a, i) => (
            <li
              key={a.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === actiu}
              onMouseDown={(e) => {
                e.preventDefault();
                onTria(a);
                setQ("");
                setObert(false);
              }}
              className={`cursor-pointer px-10 py-8 text-[13px] ${i === actiu ? "bg-brand-light" : "hover:bg-background"} ${a.fora ? "opacity-60" : ""}`}
            >
              <span className="font-medium text-text-primary">{a.nom}</span>
              <span className="ml-6 text-[11px] text-text-tertiary">{TIPUS_AMBIT[a.tipus]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
