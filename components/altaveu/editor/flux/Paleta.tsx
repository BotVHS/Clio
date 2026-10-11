"use client";

/**
 * Altaveu v3 (F9, P6) — PALETA D'ORDRES (Ctrl+K): totes les ordres del
 * registre (ORDRES) amb `paleta !== false` i disponibles ara, amb cerca
 * aproximada (sense accents), la drecera (personalitzada o per defecte) i
 * navegació amb fletxes. Intro executa i tanca.
 */

import { useMemo, useState } from "react";
import { normalitza } from "@/lib/altaveu/biblioteca/cerca";
import { useEditor } from "../EditorContext";
import { useOperacions } from "../operacions";
import { ORDRES, textDrecera, type OrdreReg } from "../registre";
import { FOCUS } from "../ui";
import { usePreferencies } from "./preferencies";

/** Puntuació aproximada: totes les lletres de la consulta en ordre (bonus a l'inici de paraula i consecutives) */
export function puntuaOrdre(text: string, q: string): number {
  const t = normalitza(text);
  const c = normalitza(q).replace(/ /g, "");
  if (!c) return 1;
  if (t.includes(normalitza(q))) return 100 - t.indexOf(normalitza(q));
  let i = 0;
  let punts = 0;
  let anterior = -2;
  for (const ch of c) {
    const j = t.indexOf(ch, i);
    if (j < 0) return 0;
    punts += j === anterior + 1 ? 3 : j === 0 || t[j - 1] === " " ? 2 : 1;
    anterior = j;
    i = j + 1;
  }
  return punts;
}

export function DialegPaleta({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const ops = useOperacions();
  const prefs = usePreferencies();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const ctx = { c, ops };
  const disponibles = useMemo(() => ORDRES.filter((o) => o.paleta !== false && o.id !== "p6.paleta" && (!o.edita || c.editable) && (!o.disponible || o.disponible(ctx))), [c, ops]); // eslint-disable-line react-hooks/exhaustive-deps
  const llista = useMemo(
    () =>
      disponibles
        .map((o) => ({ o, p: Math.max(puntuaOrdre(o.nom, q), puntuaOrdre(`${o.grup} ${o.nom}`, q) - 1) }))
        .filter((x) => x.p > 0)
        .sort((a, b) => b.p - a.p || a.o.nom.localeCompare(b.o.nom, "ca"))
        .slice(0, 60)
        .map((x) => x.o),
    [disponibles, q],
  );
  const drecera = (o: OrdreReg) => {
    const ds = prefs.dreceres[o.id] ?? (o.drecera == null ? [] : Array.isArray(o.drecera) ? o.drecera : [o.drecera]);
    return ds.length ? ds.map(textDrecera).join(" · ") : null;
  };
  const executa = (o: OrdreReg | undefined) => {
    if (!o) return;
    onTanca();
    // Després de tancar (alguna ordre obre un altre diàleg)
    window.setTimeout(() => o.executa({ c, ops }), 0);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Paleta d'ordres" className="fixed inset-0 z-[85] flex items-start justify-center pt-[12vh] bg-black/40" onPointerDown={(e) => e.target === e.currentTarget && onTanca()}>
      <div className="w-[520px] max-w-[calc(100vw-32px)] rounded-[6px] bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)] overflow-hidden">
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="paleta-llista"
          aria-activedescendant={llista[i] ? `paleta-${llista[i].id}` : undefined}
          aria-label="Cerca una ordre"
          value={q}
          placeholder="Escriu una ordre (p. ex. «divideix», «exporta», «marcador»)…"
          onChange={(ev) => {
            setQ(ev.target.value);
            setI(0);
          }}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Escape") onTanca();
            else if (ev.key === "ArrowDown") {
              ev.preventDefault();
              setI((x) => Math.min(llista.length - 1, x + 1));
            } else if (ev.key === "ArrowUp") {
              ev.preventDefault();
              setI((x) => Math.max(0, x - 1));
            } else if (ev.key === "Enter") {
              ev.preventDefault();
              executa(llista[i]);
            }
          }}
          className="w-full h-40 px-12 bg-studio-0 border-b border-studio-line text-[13px] text-studio-text outline-none placeholder:text-studio-text-3"
        />
        <ul id="paleta-llista" role="listbox" aria-label="Ordres" className="max-h-[50vh] overflow-y-auto py-4">
          {llista.map((o, k) => (
            <li key={o.id} id={`paleta-${o.id}`} role="option" aria-selected={k === i}>
              <button
                type="button"
                tabIndex={-1}
                onPointerMove={() => setI(k)}
                onClick={() => executa(o)}
                className={`w-full h-28 px-12 flex items-center gap-8 text-left text-[12px] ${k === i ? "bg-studio-4 text-studio-text" : "text-studio-text-2"} ${FOCUS}`}
              >
                <span className="w-[88px] shrink-0 text-[10px] text-studio-text-3 truncate">{o.grup}</span>
                <span className="flex-1 truncate">{o.nom}</span>
                {drecera(o) && <kbd className="font-mono text-[10px] text-studio-text-3">{drecera(o)}</kbd>}
              </button>
            </li>
          ))}
          {!llista.length && <li className="px-12 py-8 text-[12px] text-studio-text-3">Cap ordre coincideix.</li>}
        </ul>
      </div>
    </div>
  );
}
