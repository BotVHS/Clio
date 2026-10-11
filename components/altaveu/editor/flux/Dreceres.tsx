"use client";

/**
 * Altaveu v3 (F4, P6) — DRECERES PERSONALITZABLES i ESPAIS DE TREBALL.
 *   - Totes les ordres del registre, agrupades i filtrables; cada una amb les
 *     seves dreceres (personalitzades o per defecte). «Canvia» captura la
 *     combinació següent; avisa dels conflictes; «Per defecte» la restableix.
 *     Es desen a VideoPreferencies.dades.dreceres (ordreId → dreceres).
 *   - Espais de treball: mides dels panells (esquerre, inspector, línia de
 *     temps) amb nom; es poden desar, activar i eliminar.
 */

import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { normalitza } from "@/lib/altaveu/biblioteca/cerca";
import { ORDRES, comboDe, normalitzaDrecera, textDrecera, type OrdreReg } from "../registre";
import { BotoIcona, BotoPrimari, BotoText, FOCUS, Pestanyes } from "../ui";
import { Dialeg } from "./Dialeg";
import { desaPreferencies, midesActives, usePreferencies, type EspaiTreball } from "./preferencies";

const defecte = (o: OrdreReg): string[] => (o.drecera == null ? [] : Array.isArray(o.drecera) ? o.drecera.map(normalitzaDrecera) : [normalitzaDrecera(o.drecera)]);

/** Conflictes: drecera → ordres que la tenen (amb les personalitzades aplicades) */
export function conflictesDreceres(personalitzades: Record<string, string[]>): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const o of ORDRES) for (const d of personalitzades[o.id] ?? defecte(o)) m.set(normalitzaDrecera(d), [...(m.get(normalitzaDrecera(d)) ?? []), o.id]);
  return new Map(Array.from(m.entries()).filter(([, ids]) => ids.length > 1));
}

function Captura({ onFet, onCancel }: { onFet: (d: string) => void; onCancel: () => void }) {
  useEffect(() => {
    const on = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (["Control", "Shift", "Alt", "Meta"].includes(ev.key)) return;
      if (ev.key === "Escape") return onCancel();
      onFet(comboDe(ev));
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [onFet, onCancel]);
  return <span className="font-mono text-[11px] text-accent animate-pulse motion-reduce:animate-none">Prem la combinació… (Esc cancel·la)</span>;
}

function TaulaDreceres() {
  const prefs = usePreferencies();
  const [q, setQ] = useState("");
  const [capturant, setCapturant] = useState<string | null>(null);
  const conf = useMemo(() => conflictesDreceres(prefs.dreceres), [prefs.dreceres]);
  const grups = useMemo(() => {
    const qn = normalitza(q);
    const m = new Map<string, OrdreReg[]>();
    for (const o of ORDRES) {
      if (qn && !normalitza(`${o.nom} ${o.grup} ${o.id}`).includes(qn)) continue;
      m.set(o.grup, [...(m.get(o.grup) ?? []), o]);
    }
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0], "ca"));
  }, [q]);
  const posa = (id: string, ds: string[] | null) => {
    const nou = { ...prefs.dreceres };
    if (ds === null) delete nou[id];
    else nou[id] = ds;
    desaPreferencies({ dreceres: nou });
  };
  return (
    <div className="p-12 space-y-10">
      <input value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Filtra les ordres…" aria-label="Filtra les ordres" className={`w-full h-28 px-8 rounded-[4px] bg-studio-0 border border-studio-line-strong text-[12px] text-studio-text ${FOCUS}`} />
      {grups.map(([grup, os]) => (
        <section key={grup}>
          <h3 className="text-[11px] font-semibold text-studio-text-2 pb-4">{grup}</h3>
          <ul className="divide-y divide-studio-line">
            {os.map((o) => {
              const ds = prefs.dreceres[o.id] ?? defecte(o);
              const personal = !!prefs.dreceres[o.id];
              return (
                <li key={o.id} className="min-h-28 py-3 flex items-center gap-8 text-[12px]">
                  <span className="flex-1 min-w-0 truncate text-studio-text" title={o.id}>
                    {o.nom}
                  </span>
                  {capturant === o.id ? (
                    <Captura
                      onCancel={() => setCapturant(null)}
                      onFet={(d) => {
                        setCapturant(null);
                        posa(o.id, Array.from(new Set([...ds.filter((x) => x !== d), d])).slice(-4));
                      }}
                    />
                  ) : (
                    <span className="flex flex-wrap gap-4 justify-end">
                      {ds.map((d) => (
                        <button key={d} type="button" title="Treu aquesta drecera" onClick={() => posa(o.id, ds.filter((x) => x !== d))} className={`h-20 px-6 rounded-[3px] font-mono text-[10px] ${conf.has(d) ? "bg-danger/20 text-danger" : "bg-studio-3 text-studio-text-2"} hover:line-through ${FOCUS}`}>
                          {textDrecera(d)}
                          {conf.has(d) && <span className="sr-only"> (en conflicte)</span>}
                        </button>
                      ))}
                      {!ds.length && <span className="text-[11px] text-studio-text-3">—</span>}
                    </span>
                  )}
                  <BotoText onClick={() => setCapturant(o.id)}>Afegeix</BotoText>
                  {personal && <BotoIcona icona={RotateCcw} label={`Restableix ${o.nom}`} onClick={() => posa(o.id, null)} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {conf.size > 0 && <p className="text-[11px] text-danger">Hi ha {conf.size} {conf.size === 1 ? "drecera repetida" : "dreceres repetides"}: només en funcionarà una.</p>}
    </div>
  );
}

function EspaisTreball() {
  const prefs = usePreferencies();
  const [nom, setNom] = useState("");
  const actives = midesActives(prefs);
  const desa = () => {
    const n = nom.trim() || `Espai ${prefs.espais.length + 1}`;
    const id = `e${Date.now().toString(36)}`;
    const espai: EspaiTreball = { id, nom: n.slice(0, 60), panells: { ...actives } };
    desaPreferencies({ espais: [...prefs.espais, espai].slice(-10), espaiActiu: id });
    setNom("");
  };
  return (
    <div className="p-12 space-y-10 text-[12px]">
      <p className="text-studio-text-2">
        Un espai de treball recorda l&apos;amplada dels panells i l&apos;alçada de la línia de temps. Els canvis que facis arrossegant els separadors es desen a l&apos;espai actiu.
      </p>
      <ul className="divide-y divide-studio-line">
        {prefs.espais.map((e) => (
          <li key={e.id} className="h-32 flex items-center gap-8">
            <button type="button" onClick={() => desaPreferencies({ espaiActiu: e.id })} aria-pressed={prefs.espaiActiu === e.id} className={`flex-1 text-left truncate ${prefs.espaiActiu === e.id ? "text-accent" : "text-studio-text"} ${FOCUS}`}>
              {e.nom}
            </button>
            <span className="font-mono text-[10px] text-studio-text-3">
              {Math.round(Number(e.panells.esq ?? 0))} · {Math.round(Number(e.panells.dreta ?? 0))} · {Math.round(Number(e.panells.timeline ?? 0))}
            </span>
            <BotoIcona icona={Trash2} label={`Elimina ${e.nom}`} onClick={() => desaPreferencies({ espais: prefs.espais.filter((x) => x.id !== e.id), espaiActiu: prefs.espaiActiu === e.id ? null : prefs.espaiActiu })} />
          </li>
        ))}
        {!prefs.espais.length && <li className="py-6 text-studio-text-3">Encara no n&apos;hi ha cap.</li>}
      </ul>
      <div className="flex gap-8">
        <input value={nom} onChange={(ev) => setNom(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Nom de l'espai (p. ex. «Subtítols»)" aria-label="Nom de l'espai nou" className={`flex-1 h-28 px-8 rounded-[4px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`} />
        <BotoPrimari onClick={desa}>Desa la disposició actual</BotoPrimari>
      </div>
      <BotoText onClick={() => desaPreferencies({ espaiActiu: null })}>Torna a la disposició per defecte</BotoText>
    </div>
  );
}

export function DialegDreceresEditables({ onTanca, props }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const [p, setP] = useState<"dreceres" | "espais">(props?.pestanya === "espais" ? "espais" : "dreceres");
  return (
    <Dialeg titol="Dreceres i espais de treball" onTanca={onTanca} ample="w-[620px]">
      <Pestanyes label="Seccions" valor={p} opcions={[{ id: "dreceres", nom: "Dreceres" }, { id: "espais", nom: "Espais de treball" }]} onChange={setP} className="px-12 gap-10" />
      {p === "dreceres" ? <TaulaDreceres /> : <EspaisTreball />}
    </Dialeg>
  );
}
