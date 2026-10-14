"use client";

/**
 * Llista dels municipis (o barris) d'un àmbit agregat amb el seu estat, rànquings i
 * minimapa. Mòbil: targetes; escriptori: taula ordenable. GET /ambits/[id]/fills.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Search, Trophy } from "lucide-react";
import { ATLES_API, type AtlesFillsResposta, type AtlesFilaTaula, type AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { normalitza } from "@/lib/atles-noms";
import { useAtlesDades } from "./base/api";
import { BarraProgres, Carregant, CLASSE_CAMP, EstatBadge, EstatBuit, EstatError, Panell, Pill } from "./base/ui";
import { comptador, nombre, PRIORITAT } from "./base/format";
import { MiniMapa } from "@/components/atles/comu/MiniMapa";

export function useFills(id: string | null) {
  return useAtlesDades<AtlesFillsResposta>(id ? ATLES_API.fills(id) : null);
}

/**
 * Àmbit on centrar el MiniMapa comú (components/atles/comu): els agregats es mostren
 * sencers; un municipi, dins la seva comarca i ressaltat. Null si no té geometria.
 */
export function minimapaDe(f: AtlesFitxaAmbit): { ambitId: string; ressalta?: string[] } | null {
  const a = f.ambit;
  if (a.tipus === "CATALUNYA") return { ambitId: "CAT" };
  if (a.tipus === "VEGUERIA" || a.tipus === "DEMARCACIO") return { ambitId: a.id };
  if (a.tipus === "MUNICIPI" && a.municipiIne) {
    if (a.municipiIne === "08019") return { ambitId: "M08019" };
    // El municipi dins la seva comarca: els veïns acolorits per estat i ell ressaltat
    const comarca = f.territori ? `D${f.territori.demarcacio.codi}` : null;
    return comarca && comarca !== "DBCN" ? { ambitId: comarca, ressalta: [a.id] } : { ambitId: a.id, ressalta: [a.id] };
  }
  if (a.tipus === "DISTRICTE" || a.tipus === "BARRI") return { ambitId: a.id, ressalta: [a.id] };
  return null;
}

type Ordre = "nom" | "estat" | "poblacio" | "llista" | "joves" | "alertes";

const valorOrdre: Record<Ordre, (f: AtlesFilaTaula) => number | string> = {
  nom: (f) => normalitza(f.nom),
  estat: (f) => f.estat?.ordre ?? -1,
  poblacio: (f) => f.poblacio ?? 0,
  llista: (f) => f.pctLlista,
  joves: (f) => (typeof f.militantsJoves === "number" ? f.militantsJoves : -1),
  alertes: (f) => f.alertes * 10 + f.alertaMax,
};

export function TerritoriFills({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const { dades, error, carregant, recarrega } = useFills(fitxa.ambit.id);
  const [q, setQ] = useState("");
  const [estat, setEstat] = useState("");
  const [ordre, setOrdre] = useState<{ per: Ordre; desc: boolean }>({ per: "estat", desc: true });
  const unitat = fitxa.ambit.tipus === "DISTRICTE" || fitxa.ambit.id === "M08019" || fitxa.ambit.codi === "BCN" ? "barris" : "municipis";

  const files = useMemo(() => {
    const nq = normalitza(q);
    const f = (dades?.files ?? []).filter((x) => !x.fora && (!nq || normalitza(x.nom).includes(nq)) && (!estat || x.estat?.clau === estat));
    const v = valorOrdre[ordre.per];
    return [...f].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y, "ca") : (x as number) - (y as number);
      return (ordre.desc ? -c : c) || a.nom.localeCompare(b.nom, "ca");
    });
  }, [dades, q, estat, ordre]);

  const estats = useMemo(() => {
    const m = new Map<string, { nom: string; ordre: number; n: number }>();
    for (const f of dades?.files ?? []) if (f.estat) m.set(f.estat.clau, { nom: f.estat.nom, ordre: f.estat.ordre, n: (m.get(f.estat.clau)?.n ?? 0) + 1 });
    return [...m.entries()].sort((a, b) => b[1].ordre - a[1].ordre);
  }, [dades]);

  const zona = minimapaDe(fitxa);

  if (carregant && !dades) return <Carregant text={`Carregant els ${unitat}…`} files={8} />;
  if (error && !dades) return <EstatError error={error} onReintenta={recarrega} titol={`No s'han pogut carregar els ${unitat}`} />;
  if (!dades?.files.length) return <EstatBuit titol={`Aquest àmbit no té ${unitat} associats`} />;

  const capçalera = (per: Ordre, text: string, alinea = "text-left") => {
    const actiu = ordre.per === per;
    return (
      <th scope="col" aria-sort={actiu ? (ordre.desc ? "descending" : "ascending") : "none"} className={`px-10 py-8 font-semibold ${alinea}`}>
        <button type="button" onClick={() => setOrdre({ per, desc: actiu ? !ordre.desc : per !== "nom" })} className="inline-flex items-center gap-4 hover:text-text-primary min-h-[28px]">
          {text}
          {actiu && (ordre.desc ? <ArrowDown size={11} aria-hidden="true" /> : <ArrowUp size={11} aria-hidden="true" />)}
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
        {zona && (
          <Panell titol="Minimapa per estat d'implantació" className="lg:col-span-1">
            <MiniMapa ambitId={zona.ambitId} ressalta={zona.ressalta} capa="estat" enllacMapa className="h-[240px]" etiqueta={`Mapa dels ${unitat} de ${fitxa.ambit.nom} acolorits per estat d'implantació`} />
            <ul className="mt-10 flex flex-wrap gap-x-10 gap-y-4 text-[11px] text-text-secondary">
              {estats.map(([clau, e]) => {
                const color = dades.files.find((f) => f.estat?.clau === clau)?.estat?.color;
                return (
                  <li key={clau} className="inline-flex items-center gap-4">
                    <span className="inline-block h-[10px] w-[10px] rounded-[2px] border border-black/10" style={{ backgroundColor: color }} aria-hidden="true" />
                    {e.nom} ({e.n})
                  </li>
                );
              })}
            </ul>
          </Panell>
        )}
        <div className={zona ? "lg:col-span-2" : "lg:col-span-3"}>
          <Ranquings files={dades.files} unitat={unitat} />
        </div>
      </div>

      <Panell titol={`${unitat === "barris" ? "Barris" : "Municipis"} (${files.length} de ${dades.files.filter((f) => !f.fora).length})`} padding="p-0">
        <div className="flex flex-col sm:flex-row gap-8 p-12 border-b border-border">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cerca ${unitat === "barris" ? "un barri" : "un municipi"}…`} aria-label="Cerca per nom" className={`${CLASSE_CAMP} pl-32`} />
          </div>
          <select value={estat} onChange={(e) => setEstat(e.target.value)} aria-label="Filtra per estat" className={`${CLASSE_CAMP} sm:w-[240px]`}>
            <option value="">Tots els estats</option>
            {estats.map(([clau, e]) => (
              <option key={clau} value={clau}>
                {e.nom} ({e.n})
              </option>
            ))}
          </select>
        </div>
        {files.length === 0 ? (
          <div className="p-16">
            <EstatBuit compacte titol="Cap resultat amb aquests filtres" accio={<button type="button" className="text-[12px] font-semibold text-brand hover:underline" onClick={() => { setQ(""); setEstat(""); }}>Neteja els filtres</button>} />
          </div>
        ) : (
          <>
            {/* Mòbil: targetes */}
            <ul className="md:hidden divide-y divide-border">
              {files.map((f) => (
                <li key={f.ambitId}>
                  <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="block px-12 py-10 hover:bg-background">
                    <div className="flex items-center justify-between gap-8">
                      <span className="text-[13px] font-semibold text-text-primary truncate">{f.nom}</span>
                      {f.estat && <EstatBadge petit nom={f.estat.nom} color={f.estat.color} />}
                    </div>
                    <p className="mt-4 text-[11px] text-text-secondary">
                      {f.poblacio ? `${nombre(f.poblacio)} hab.` : ""}
                      {f.capDeLlista ? ` · Cap: ${f.capDeLlista.nom ?? "designat"}${f.capConfirmat ? " ✓" : ""}` : " · Sense cap de llista"}
                      {f.regidors ? ` · ${f.regidors} reg.` : ""}
                      {f.alertes ? ` · ${f.alertes} alertes` : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            {/* Escriptori: taula */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                  <tr>
                    {capçalera("nom", "Nom")}
                    {capçalera("estat", "Estat")}
                    {capçalera("poblacio", "Població", "text-right")}
                    <th scope="col" className="px-10 py-8 text-left font-semibold">Cap de llista</th>
                    {capçalera("llista", "Llista")}
                    <th scope="col" className="px-10 py-8 text-left font-semibold">Òrgan</th>
                    <th scope="col" className="px-10 py-8 text-right font-semibold">Regidors</th>
                    {capçalera("joves", "Joves", "text-right")}
                    {capçalera("alertes", "Alertes", "text-right")}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {files.map((f) => (
                    <tr key={f.ambitId} className="hover:bg-background">
                      <th scope="row" className="px-10 py-8 text-left font-medium">
                        <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="text-text-primary hover:text-brand hover:underline">
                          {f.nom}
                        </Link>
                        {f.prioritat && <span className="ml-6 text-[10px] font-semibold text-text-tertiary uppercase">{PRIORITAT[f.prioritat]}</span>}
                      </th>
                      <td className="px-10 py-8">{f.estat ? <EstatBadge petit nom={f.estat.nom} color={f.estat.color} /> : "—"}</td>
                      <td className="px-10 py-8 text-right tabular-nums text-text-secondary">{nombre(f.poblacio)}</td>
                      <td className="px-10 py-8 text-text-secondary">{f.capDeLlista ? `${f.capDeLlista.nom ?? "Designat"}${f.capConfirmat ? " ✓" : ""}` : "—"}</td>
                      <td className="px-10 py-8 min-w-[110px]">
                        {f.candidatura ? (
                          <div className="flex items-center gap-6">
                            <BarraProgres valor={f.titulars} max={f.ple} etiqueta={`Llista de ${f.nom}`} textValor={`${f.titulars} de ${f.ple} titulars`} alcada="h-[6px]" />
                            <span className="text-[11px] tabular-nums text-text-tertiary whitespace-nowrap">
                              {f.titulars}/{f.ple}
                            </span>
                          </div>
                        ) : (
                          <span className="text-text-tertiary">—</span>
                        )}
                      </td>
                      <td className="px-10 py-8 text-text-secondary">{f.organ ? (f.organ.vacants.length ? <Pill to="avis">{f.organ.vacants.length} vacants</Pill> : <Pill to="ok">{f.organ.pctObligatoris} %</Pill>) : "—"}</td>
                      <td className="px-10 py-8 text-right tabular-nums">{f.regidors || "—"}</td>
                      <td className="px-10 py-8 text-right tabular-nums text-text-secondary">{comptador(f.militantsJoves)}</td>
                      <td className="px-10 py-8 text-right tabular-nums">{f.alertes ? <span className={f.alertaMax === 3 ? "text-red-700 font-semibold" : "text-amber-800"}>{f.alertes}</span> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panell>
    </div>
  );
}

/** Rànquings: més avançats, forats (prioritaris/grans sense cap de llista), militància i alertes. */
export function Ranquings({ files, unitat, compacte }: { files: ReadonlyArray<AtlesFilaTaula>; unitat: string; compacte?: boolean }) {
  const vis = files.filter((f) => !f.fora);
  const n = compacte ? 5 : 8;
  const avancats = [...vis].filter((f) => f.estat?.presencia).sort((a, b) => (b.estat?.ordre ?? 0) - (a.estat?.ordre ?? 0) || (b.poblacio ?? 0) - (a.poblacio ?? 0)).slice(0, n);
  const forats = [...vis]
    .filter((f) => !f.capDeLlista && (f.prioritat === "ALTA" || (f.poblacio ?? 0) > 10000))
    .sort((a, b) => Number(b.prioritat === "ALTA") - Number(a.prioritat === "ALTA") || (b.poblacio ?? 0) - (a.poblacio ?? 0))
    .slice(0, n);
  const oportunitat = [...vis].filter((f) => !f.estat?.presencia).sort((a, b) => b.radar - a.radar).slice(0, n);
  const alertes = [...vis].filter((f) => f.alertes > 0).sort((a, b) => b.alertaMax - a.alertaMax || b.alertes - a.alertes).slice(0, n);

  const llistes: Array<{ titol: string; buit: string; files: AtlesFilaTaula[]; valor: (f: AtlesFilaTaula) => string }> = [
    { titol: "Més avançats", buit: `Encara no hi ha ${unitat} amb presència.`, files: avancats, valor: (f) => f.estat?.nom ?? "" },
    { titol: "Forats: grans o prioritaris sense cap de llista", buit: "Cap forat: tots els prioritaris tenen cap de llista.", files: forats, valor: (f) => (f.poblacio ? `${nombre(f.poblacio)} hab.` : "") },
    { titol: "Oportunitat (radar) sense presència", buit: "No hi ha dades d'oportunitat.", files: oportunitat, valor: (f) => `${f.radar}/100` },
    { titol: "Més alertes", buit: "Cap alerta oberta.", files: alertes, valor: (f) => `${f.alertes}` },
  ];

  return (
    <Panell titol="Rànquings" icona={Trophy}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-16">
        {(compacte ? llistes.slice(0, 2) : llistes).map((l) => (
          <div key={l.titol} className="min-w-0">
            <h4 className="text-[12px] font-semibold text-text-primary">{l.titol}</h4>
            {l.files.length === 0 ? (
              <p className="mt-6 text-[12px] text-text-tertiary">{l.buit}</p>
            ) : (
              <ol className="mt-6 space-y-2">
                {l.files.map((f, i) => (
                  <li key={f.ambitId} className="flex items-center gap-8 text-[12px] min-h-[28px]">
                    <span className="w-[16px] text-right tabular-nums text-text-tertiary">{i + 1}</span>
                    <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="flex-1 truncate font-medium text-text-primary hover:text-brand hover:underline">
                      {f.nom}
                    </Link>
                    <span className="shrink-0 tabular-nums text-text-secondary">{l.valor(f)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </Panell>
  );
}
