"use client";

/**
 * Escenaris D'Hondt (orientatius): "què passa si arribem al X %". Agregat per a l'abast
 * (POST /escenaris) i simulació en viu d'un municipi amb rivals editables (lib/atles-dhondt,
 * llindar del 5 %, LOREG art. 180).
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calculator, Info, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { escenariMunicipi } from "@/lib/atles-dhondt";
import { ATLES_API, type AtlesAmbitResum, type AtlesEscenariResposta } from "@/lib/atles-contracte";
import { atlesFetch } from "@/components/atles/fitxa/base/api";
import { SelectorAmbit } from "@/components/atles/fitxa/base/SelectorAmbit";
import { CLASSE_CAMP, Carregant, EstatError, Interruptor, Panell, Xifra } from "@/components/atles/fitxa/base/ui";
import { decimal, nombre } from "@/components/atles/fitxa/base/format";

export function EscenarisDhondt({ ambitId }: { ambitId: string | null }) {
  const [pct, setPct] = useState(8);
  const [nPartits, setNPartits] = useState(4);
  const [nomesCand, setNomesCand] = useState(false);
  const [dades, setDades] = useState<AtlesEscenariResposta | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [carregant, setCarregant] = useState(true);
  const [versio, setVersio] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setCarregant(true);
      atlesFetch<AtlesEscenariResposta>(ATLES_API.escenaris, { method: "POST", json: { pct, nPartits, nomesAmbCandidatura: nomesCand, ambitId: ambitId ?? undefined }, signal: ctrl.signal })
        .then((r) => {
          setDades(r);
          setError(null);
        })
        .catch((e) => !ctrl.signal.aborted && setError(e))
        .finally(() => !ctrl.signal.aborted && setCarregant(false));
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [pct, nPartits, nomesCand, ambitId, versio]);

  return (
    <div className="space-y-16">
      <Panell titol="Escenari agregat" icona={Calculator} sub="Regidors previstos amb D'Hondt local si arribem a un percentatge de vot uniforme.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-16">
          <div className="md:col-span-2">
            <label htmlFor="esc-pct" className="flex items-baseline justify-between text-[12px] font-semibold text-text-primary">
              Percentatge de vot
              <span className="text-[22px] font-bold tabular-nums text-brand">{decimal(pct)} %</span>
            </label>
            <input id="esc-pct" type="range" min={0} max={40} step={0.5} value={pct} onChange={(e) => setPct(Number(e.target.value))} className="mt-6 w-full accent-[#0f4c81] h-[32px]" aria-valuetext={`${decimal(pct)} per cent`} />
            <div className="flex justify-between text-[11px] text-text-tertiary">
              <span>0 %</span>
              <span>5 % (llindar)</span>
              <span>20 %</span>
              <span>40 %</span>
            </div>
          </div>
          <div className="space-y-10">
            <label className="block text-[12px] font-semibold text-text-primary" htmlFor="esc-rivals">
              Candidatures rivals
            </label>
            <select id="esc-rivals" value={nPartits} onChange={(e) => setNPartits(Number(e.target.value))} className={CLASSE_CAMP}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} (repartiment igual de la resta del vot)
                </option>
              ))}
            </select>
            <Interruptor actiu={nomesCand} onChange={setNomesCand} etiqueta="Només municipis amb candidatura" descripcio="" />
          </div>
        </div>
        <div className="mt-16" aria-live="polite">
          {error && !dades ? (
            <EstatError compacte error={error} onReintenta={() => setVersio((v) => v + 1)} />
          ) : !dades ? (
            <Carregant files={2} />
          ) : (
            <div className={`grid grid-cols-2 md:grid-cols-4 gap-10 transition-opacity ${carregant ? "opacity-60" : ""}`}>
              <Xifra etiqueta="Regidors previstos" valor={nombre(dades.regidors)} to="marca" />
              <Xifra etiqueta="Municipis amb representació" valor={nombre(dades.ambRepresentacio)} nota={`de ${nombre(dades.municipis)} considerats`} />
              <Xifra etiqueta="Majories absolutes" valor={nombre(dades.majories)} />
              <Xifra etiqueta="Amb candidatura" valor={nombre(dades.ambCandidatura)} />
            </div>
          )}
        </div>
        {dades && (
          <p className="mt-12 flex gap-6 text-[11px] text-text-tertiary">
            <Info size={12} className="shrink-0 mt-[1px]" aria-hidden="true" />
            {dades.nota.replace(/\s*\(paràmetre [^)]*\)/, "")}
          </p>
        )}
      </Panell>

      {dades && dades.detall.length > 0 && (
        <Panell titol="On s'obtindrien regidors" padding="p-0">
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                <tr>
                  <th scope="col" className="px-12 py-8 text-left font-semibold">Municipi</th>
                  <th scope="col" className="px-12 py-8 text-right font-semibold">Ple</th>
                  <th scope="col" className="px-12 py-8 text-right font-semibold">Regidors</th>
                  <th scope="col" className="px-12 py-8 text-right font-semibold">% mínim per a 1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dades.detall.slice(0, 100).map((d) => (
                  <tr key={d.ambitId}>
                    <th scope="row" className="px-12 py-6 text-left font-medium">
                      <Link href={`/atles/ambit/${encodeURIComponent(d.ambitId)}`} className="text-text-primary hover:text-brand hover:underline">
                        {d.nom}
                      </Link>
                    </th>
                    <td className="px-12 py-6 text-right tabular-nums text-text-secondary">{d.ple}</td>
                    <td className="px-12 py-6 text-right tabular-nums font-semibold">{d.regidors === null ? "Llistes obertes" : d.regidors}</td>
                    <td className="px-12 py-6 text-right tabular-nums text-text-secondary">{d.pctMinim1 === null ? "—" : `${decimal(d.pctMinim1)} %`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panell>
      )}

      <SimulacioMunicipi pctInicial={pct} nPartits={nPartits} />
    </div>
  );
}

interface Rival {
  id: string;
  pct: number;
}

/** Simulació en viu d'un municipi amb els rivals que vulguis (càlcul local). */
function SimulacioMunicipi({ pctInicial, nPartits }: { pctInicial: number; nPartits: number }) {
  const [municipi, setMunicipi] = useState<AtlesAmbitResum | null>(null);
  const [propi, setPropi] = useState(pctInicial);
  const [rivals, setRivals] = useState<Rival[]>([]);
  useEffect(() => setPropi(pctInicial), [pctInicial]);
  useEffect(() => {
    if (!municipi) return;
    const resta = Math.max(0, 100 - pctInicial);
    setRivals(Array.from({ length: nPartits }, (_, i) => ({ id: `Rival ${i + 1}`, pct: Math.round((resta / nPartits) * 10) / 10 })));
  }, [municipi, nPartits, pctInicial]);

  const r = useMemo(() => (municipi ? escenariMunicipi(municipi.poblacio, propi, { rivals }) : null), [municipi, propi, rivals]);
  const suma = propi + rivals.reduce((s, x) => s + x.pct, 0);

  return (
    <Panell titol="Simulació d'un municipi" icona={Calculator} sub="Ajusta el teu percentatge i el dels rivals: el repartiment es recalcula a l'instant.">
      <div className="max-w-[420px]">
        <SelectorAmbit valor={municipi ? { id: municipi.id, nom: municipi.nom } : null} onTria={setMunicipi} tipus={["MUNICIPI"]} etiqueta="Municipi" placeholder="Cerca un municipi…" />
      </div>
      {municipi && r && (
        <div className="mt-16 grid grid-cols-1 lg:grid-cols-2 gap-16">
          <div className="space-y-10">
            <FilaPct etiqueta="La nostra candidatura" valor={propi} onChange={setPropi} />
            {rivals.map((x, i) => (
              <div key={i} className="flex items-end gap-6">
                <div className="flex-1">
                  <FilaPct etiqueta={x.id} valor={x.pct} onChange={(v) => setRivals((l) => l.map((y, j) => (j === i ? { ...y, pct: v } : y)))} />
                </div>
                <button type="button" onClick={() => setRivals((l) => l.filter((_, j) => j !== i))} aria-label={`Treu ${x.id}`} className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-red-700 hover:bg-red-50">
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
            <Button variant="dashed" size="sm" onClick={() => setRivals((l) => [...l, { id: `Rival ${l.length + 1}`, pct: 0 }])}>
              <Plus size={12} aria-hidden="true" />
              Afegeix un rival
            </Button>
            <p className={`text-[12px] ${Math.abs(suma - 100) > 0.5 ? "text-amber-800" : "text-text-tertiary"}`}>
              Suma: {decimal(suma)} %{Math.abs(suma - 100) > 0.5 ? " (la diferència s'interpreta com a abstenció dins el vot vàlid)" : ""}
            </p>
          </div>
          <div>
            {r.llistesObertes ? (
              <p className="text-[13px] text-text-secondary">{municipi.nom} té llistes obertes (fins a 250 habitants): no s&apos;aplica D&apos;Hondt.</p>
            ) : (
              <>
                <p className="text-[13px] text-text-secondary">
                  Ple de <strong className="text-text-primary">{r.ple}</strong> regidors · majoria absoluta {Math.floor(r.ple / 2) + 1}
                </p>
                <p className="mt-6 text-[28px] font-bold tabular-nums text-brand">
                  {r.regidors} {r.regidors === 1 ? "regidor" : "regidors"}
                  {r.majoria && <span className="ml-8 align-middle text-[12px] font-semibold text-emerald-700">Majoria absoluta</span>}
                </p>
                <div className="mt-10 flex h-[20px] w-full overflow-hidden rounded-pill border border-border" role="img" aria-label={Object.entries(r.repartiment ?? {}).map(([k, v]) => `${k === "AC" ? "Nostra" : k}: ${v}`).join("; ")}>
                  {Object.entries(r.repartiment ?? {})
                    .filter(([, v]) => v > 0)
                    .map(([k, v], i) => (
                      <div key={k} title={`${k === "AC" ? "La nostra candidatura" : k}: ${v}`} className={k === "AC" ? "bg-brand" : ["bg-slate-400", "bg-slate-300", "bg-slate-500", "bg-slate-200", "bg-slate-600"][i % 5]} style={{ width: `${(v / r.ple) * 100}%` }} />
                    ))}
                </div>
                <ul className="mt-8 space-y-2 text-[12px]">
                  {Object.entries(r.repartiment ?? {}).map(([k, v]) => (
                    <li key={k} className="flex justify-between">
                      <span className={k === "AC" ? "font-semibold text-text-primary" : "text-text-secondary"}>{k === "AC" ? "La nostra candidatura" : k}</span>
                      <span className="tabular-nums">{v}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </Panell>
  );
}

function FilaPct({ etiqueta, valor, onChange }: { etiqueta: string; valor: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between text-[12px] text-text-primary">
        <span className="font-medium">{etiqueta}</span>
        <span className="tabular-nums">{decimal(valor)} %</span>
      </span>
      <input type="range" min={0} max={100} step={0.5} value={valor} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#0f4c81] h-[28px]" />
    </label>
  );
}
