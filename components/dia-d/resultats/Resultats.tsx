"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, Info, Landmark, Target, Upload } from "lucide-react";
import { DIAD_RUTES, type ResultatAgregat, type ResultatCircumscripcio, type ResultatsResposta } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, descarregaFitxer, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { toDiferenciaPp } from "../etiquetes";
import { fmtNum, fmtPct, fmtPp, pct, plural, tempsRelatiu } from "../format";
import { SelectorMunicipi } from "../selectors";
import { Avis, BarraProgres, CapcaleraPagina, EsqueletLlista, EstatBuit, EstatError, Panell, SensePermis, StatusPill } from "../ui";

export function Resultats() {
  const { eleccioId, can } = useDiaD();
  const { success, error } = useToast();
  const [municipi, setMunicipi] = useState<string | null>(null);
  const [exportant, setExportant] = useState(false);
  const q = useQuery({
    queryKey: claus(eleccioId).resultats({ municipiIne: municipi }),
    queryFn: () => diadFetch<ResultatsResposta>(ambParams(DIAD_RUTES.resultats(eleccioId), { municipiIne: municipi })),
    refetchInterval: 30_000,
    enabled: can("diad.actes"),
  });
  const [circ, setCirc] = useState<string | null>(null);
  if (!can("diad.actes")) return <SensePermis text="Cal el permís «Actes i recomptes»." />;

  const exporta = async () => {
    setExportant(true);
    try {
      await descarregaFitxer(DIAD_RUTES.exportar(eleccioId, "resultats"), "resultats.xlsx");
      success("Resultats descarregats");
    } catch (err) {
      error(missatgeError(err));
    } finally {
      setExportant(false);
    }
  };

  const r = q.data;
  const circs = r?.circumscripcions ?? [];
  const actual = circs.find((c) => c.ref === circ) ?? circs[0] ?? null;
  const propia = r?.total.propi.candidatures.find((c) => c.propia);

  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol="Resultats i comparativa de fonts"
        icona={BarChart3}
        descripcio="Recompte propi (acta validada > lectura de l'acta > recompte paral·lel de l'interventor) comparat amb els resultats provisionals i oficials, amb el repartiment d'escons."
        accions={
          <>
            {can("diad.import", "EDIT") && (
              <Link href={`/dia-d/${eleccioId}/importacio`} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary hover:bg-background shadow-card">
                <Upload size={14} aria-hidden="true" /> Importa provisionals o oficials
              </Link>
            )}
            {can("diad.exportar") && (
              <Button variant="secondary" onClick={exporta} loading={exportant}>
                <Download size={14} aria-hidden="true" /> Exporta (XLSX)
              </Button>
            )}
          </>
        }
      />

      <div className="max-w-[360px]">
        <p id="f-res-mun" className="text-[12px] font-semibold text-text-primary mb-4">
          Municipi
        </p>
        <SelectorMunicipi valor={municipi} onChange={(v) => (setMunicipi(v), setCirc(null))} describedBy="f-res-mun" etiqueta="Filtra per municipi" />
      </div>

      {q.isLoading ? (
        <EsqueletLlista files={5} alcada="h-[80px]" etiqueta="Calculant resultats…" />
      ) : q.isError || !r ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Avis to={r.difusioPermesa ? "neutre" : "avis"} icona={Info}>
            {r.avis} {!r.difusioPermesa && <strong>No es pot difondre cap resultat ni projecció abans del tancament.</strong>}
          </Avis>

          <div className="grid gap-12 md:grid-cols-3">
            <div className="bg-surface border border-border rounded-card shadow-card p-14 md:col-span-2">
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Cobertura de la mostra</p>
              <p className="mt-4 text-[13px] text-text-primary">
                <strong className="tabular-nums">{fmtNum(r.coberturaMostra.ambRecomptePropi)}</strong> de <strong className="tabular-nums">{fmtNum(r.coberturaMostra.meses)}</strong> meses amb recompte propi
              </p>
              <BarraProgres className="mt-8" valor={r.coberturaMostra.percentatge} etiqueta="Meses amb recompte propi" to={r.coberturaMostra.percentatge >= 60 ? "ok" : "avis"} textValor={fmtPct(r.coberturaMostra.percentatge)} />
              <p className="mt-6 text-[12px] text-text-secondary">
                {r.coberturaMostra.percentatge < 60 ? "Mostra encara poc representativa: interpreta-ho amb prudència." : "Mostra àmplia."} Actualitzat {tempsRelatiu(r.generatAt)}.
              </p>
            </div>
            <div className="bg-surface border border-border rounded-card shadow-card p-14">
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary flex items-center gap-4">
                <Target size={12} aria-hidden="true" /> Projecció (mostra PVT)
              </p>
              {r.projeccio ? (
                <>
                  <p className="mt-4 text-[28px] font-bold tabular-nums text-text-primary">{fmtPct(r.projeccio.quota * 100)}</p>
                  <p className="text-[12px] text-text-secondary">
                    {propia?.sigles ?? "Pròpia"} · interval del 95 %: {fmtPct(r.projeccio.ic95[0] * 100)}–{fmtPct(r.projeccio.ic95[1] * 100)} · {plural(r.projeccio.n, "mesa", "meses")}
                  </p>
                  {!r.projeccio.fiable && <p className="mt-2 text-[12px] text-amber-800">Mostra petita (menys de 30 meses): l&apos;interval és només orientatiu.</p>}
                </>
              ) : (
                <p className="mt-6 text-[12px] text-text-secondary">Encara no hi ha prou meses de la mostra amb recompte.</p>
              )}
            </div>
          </div>

          <Panell titol={municipi ? "Total del municipi" : "Total"} icona={BarChart3} padding="p-0">
            <TaulaFonts propi={r.total.propi} provisional={r.total.provisional} oficial={r.total.oficial} />
          </Panell>

          {circs.length > 0 && (
            <Panell titol="Circumscripcions i escons" icona={Landmark} padding="p-0">
              {circs.length > 1 && (
                <div className="px-16 py-10 border-b border-border">
                  <label htmlFor="sel-circ" className="block text-[12px] font-semibold text-text-primary">
                    Circumscripció
                  </label>
                  <select id="sel-circ" value={actual?.ref ?? ""} onChange={(e) => setCirc(e.target.value)} className="mt-4 block w-full sm:w-[360px] h-[36px] px-10 rounded-small border border-border bg-surface text-[13px]">
                    {circs.map((c) => (
                      <option key={c.ref} value={c.ref}>
                        {c.etiqueta}
                        {c.simulacio ? ` · ${c.simulacio.escons} escons` : ""}
                        {c.mesesAmbDiscrepancia.length ? ` · ${plural(c.mesesAmbDiscrepancia.length, "mesa amb discrepància", "meses amb discrepància")}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {actual && <Circumscripcio c={actual} />}
            </Panell>
          )}
          {circs.length === 0 && r.total.propi.candidatures.length === 0 && (
            <div className="bg-surface border border-border rounded-card shadow-card">
              <EstatBuit icona={BarChart3} titol="Encara no hi ha resultats" text="Apareixeran quan arribin els recomptes de les meses o s'importin els resultats provisionals." />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TaulaFonts({ propi, provisional, oficial }: { propi: ResultatAgregat; provisional: ResultatAgregat | null; oficial: ResultatAgregat | null }) {
  if (!propi.candidatures.length && !provisional) return <p className="p-16 text-[13px] text-text-secondary">Sense dades.</p>;
  const ids = Array.from(new Set([...propi.candidatures, ...(provisional?.candidatures ?? []), ...(oficial?.candidatures ?? [])].map((c) => c.candidaturaId)));
  const tots = [...propi.candidatures, ...(provisional?.candidatures ?? []), ...(oficial?.candidatures ?? [])];
  const info = (id: string) => tots.find((c) => c.candidaturaId === id) as (typeof tots)[number];
  const max = Math.max(1, ...ids.map((id) => Math.max(propi.candidatures.find((c) => c.candidaturaId === id)?.percentatge ?? 0, provisional?.candidatures.find((c) => c.candidaturaId === id)?.percentatge ?? 0)));
  const mesesDiferents = !!provisional && provisional.meses !== propi.meses;
  return (
    <>
    {/* Mòbil: una targeta per candidatura */}
    <ul className="sm:hidden divide-y divide-border" aria-label="Comparació per candidatura">
      {ids.map((id) => {
        const c = info(id);
        const p = propi.candidatures.find((x) => x.candidaturaId === id);
        const pv = provisional?.candidatures.find((x) => x.candidaturaId === id);
        const of = oficial?.candidatures.find((x) => x.candidaturaId === id);
        const dif = p && pv ? p.percentatge - pv.percentatge : null;
        const to = dif !== null ? toDiferenciaPp(dif) : "neutre";
        return (
          <li key={id} className={`px-14 py-10 ${c.propia ? "bg-brand-light/50" : ""}`}>
            <div className="flex items-baseline justify-between gap-8">
              <p className="text-[14px] font-semibold text-text-primary">
                {c.sigles}
                {c.propia && <span className="sr-only"> (pròpia)</span>}
              </p>
              <p className="text-[16px] font-bold tabular-nums text-text-primary">{p ? fmtPct(p.percentatge) : "—"}</p>
            </div>
            <span className="mt-6 block space-y-2" aria-hidden="true">
              <span className="block h-[6px] rounded-pill bg-brand" style={{ width: `${((p?.percentatge ?? 0) / max) * 100}%` }} />
              <span className="block h-[6px] rounded-pill bg-text-secondary" style={{ width: `${((pv?.percentatge ?? 0) / max) * 100}%` }} />
            </span>
            <dl className="mt-6 grid grid-cols-3 gap-6 text-[12px] tabular-nums">
              <div>
                <dt className="text-text-secondary">Provisional</dt>
                <dd className="text-text-primary">{pv ? fmtPct(pv.percentatge) : "—"}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Diferència</dt>
                <dd className={`font-semibold ${to === "ok" ? "text-emerald-800" : to === "avis" ? "text-amber-800" : to === "error" ? "text-red-700" : "text-text-secondary"}`}>{dif !== null ? fmtPp(dif) : "—"}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Oficial</dt>
                <dd className="text-text-primary">{of ? fmtPct(of.percentatge) : "—"}</dd>
              </div>
            </dl>
          </li>
        );
      })}
      <li className="px-14 py-10 bg-background text-[12px] text-text-secondary tabular-nums">
        Participació {fmtPct(pct(propi.votants, propi.electors))} (propi, {plural(propi.meses, "mesa", "meses")})
        {provisional ? ` · ${fmtPct(pct(provisional.votants, provisional.electors))} (provisional, ${plural(provisional.meses, "mesa", "meses")})` : ""}
        {mesesDiferents ? ". Fonts amb meses diferents: compara percentatges, no vots." : ""}
      </li>
    </ul>
    <div className="hidden sm:block overflow-x-auto">
      <table className="w-full text-[13px] min-w-[560px]">
        <caption className="sr-only">Comparació del recompte propi amb els resultats provisionals i oficials</caption>
        <thead>
          <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary bg-background">
            <th scope="col" className="px-16 py-8 font-semibold">Candidatura</th>
            <th scope="col" className="px-8 py-8 font-semibold w-[28%]">Propi vs provisional</th>
            <th scope="col" className="px-8 py-8 font-semibold text-right">Propi</th>
            <th scope="col" className="px-8 py-8 font-semibold text-right">Provisional</th>
            <th scope="col" className="px-8 py-8 font-semibold text-right">Diferència</th>
            <th scope="col" className="px-16 py-8 font-semibold text-right">Oficial</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const c = info(id);
            const p = propi.candidatures.find((x) => x.candidaturaId === id);
            const pv = provisional?.candidatures.find((x) => x.candidaturaId === id);
            const of = oficial?.candidatures.find((x) => x.candidaturaId === id);
            const dif = p && pv ? p.percentatge - pv.percentatge : null;
            const to = dif !== null ? toDiferenciaPp(dif) : "neutre";
            return (
              <tr key={id} className={`border-t border-border ${c.propia ? "bg-brand-light/50" : ""}`}>
                <th scope="row" className="px-16 py-8 text-left font-semibold text-text-primary">
                  {c.sigles}
                  {c.propia && <span className="sr-only"> (pròpia)</span>}
                </th>
                <td className="px-8 py-8">
                  <span className="block space-y-2" aria-hidden="true">
                    <span className="block h-[8px] rounded-pill bg-brand" style={{ width: `${((p?.percentatge ?? 0) / max) * 100}%` }} />
                    <span className="block h-[8px] rounded-pill bg-text-secondary" style={{ width: `${((pv?.percentatge ?? 0) / max) * 100}%` }} />
                  </span>
                </td>
                <td className="px-8 py-8 text-right tabular-nums">
                  {p ? fmtPct(p.percentatge) : "—"}
                  <span className="block text-[11px] text-text-secondary">{p ? fmtNum(p.vots) : ""}</span>
                </td>
                <td className="px-8 py-8 text-right tabular-nums">
                  {pv ? fmtPct(pv.percentatge) : "—"}
                  <span className="block text-[11px] text-text-secondary">{pv ? fmtNum(pv.vots) : ""}</span>
                </td>
                <td className={`px-8 py-8 text-right tabular-nums font-semibold ${to === "ok" ? "text-emerald-800" : to === "avis" ? "text-amber-800" : to === "error" ? "text-red-700" : "text-text-secondary"}`}>
                  {dif !== null ? fmtPp(dif) : "—"}
                  {p && pv && provisional && provisional.meses === propi.meses && (
                    <span className="block text-[11px] font-normal text-text-secondary">{p.vots - pv.vots > 0 ? "+" : ""}{fmtNum(p.vots - pv.vots)} vots</span>
                  )}
                </td>
                <td className="px-16 py-8 text-right tabular-nums">
                  {of ? fmtPct(of.percentatge) : "—"}
                  <span className="block text-[11px] text-text-secondary">{of ? fmtNum(of.vots) : ""}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border bg-background text-[12px] tabular-nums">
            <th scope="row" className="px-16 py-8 text-left font-semibold">Participació</th>
            <td className="px-8 py-8 text-text-secondary">
              <span className="inline-flex items-center gap-4"><span className="w-[10px] h-[4px] bg-brand rounded-pill" aria-hidden="true" /> propi</span>{" "}
              <span className="inline-flex items-center gap-4 ml-8"><span className="w-[10px] h-[4px] bg-text-secondary rounded-pill" aria-hidden="true" /> provisional</span>
            </td>
            <td className="px-8 py-8 text-right">{fmtPct(pct(propi.votants, propi.electors))}</td>
            <td className="px-8 py-8 text-right">{provisional ? fmtPct(pct(provisional.votants, provisional.electors)) : "—"}</td>
            <td className="px-8 py-8" />
            <td className="px-16 py-8 text-right">{oficial ? fmtPct(pct(oficial.votants, oficial.electors)) : "—"}</td>
          </tr>
          <tr className="border-t border-border bg-background text-[12px] tabular-nums text-text-secondary">
            <th scope="row" className="px-16 py-8 text-left font-semibold text-text-primary">Meses comptades</th>
            <td className="px-8 py-8">
              {mesesDiferents ? "Fonts amb meses diferents: compara percentatges, no vots." : null}
            </td>
            <td className="px-8 py-8 text-right">{fmtNum(propi.meses)}</td>
            <td className="px-8 py-8 text-right">{provisional ? fmtNum(provisional.meses) : "—"}</td>
            <td className="px-8 py-8" />
            <td className="px-16 py-8 text-right">{oficial ? fmtNum(oficial.meses) : "—"}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    </>
  );
}

function Circumscripcio({ c }: { c: ResultatCircumscripcio }) {
  const s = c.simulacio;
  return (
    <div className="space-y-0">
      <TaulaFonts propi={c.propi} provisional={c.provisional} oficial={c.oficial} />
      {c.mesesAmbDiscrepancia.length > 0 && (
        <div className="px-16 py-10 border-t border-border">
          <StatusPill to="avis">{plural(c.mesesAmbDiscrepancia.length, "mesa amb discrepància", "meses amb discrepància")}</StatusPill>
          <p className="mt-4 text-[12px] text-text-secondary">Revisa-les a la cua d&apos;actes abans de l&apos;escrutini general (reclamació en el termini d&apos;un dia, art. 108 LOREG).</p>
        </div>
      )}
      {s && (
        <div className="px-16 py-14 border-t border-border space-y-10">
          <p className="text-[13px] text-text-primary">
            <strong>{plural(s.escons, "escó", "escons")}</strong> en joc · llindar del {fmtPct(s.llindarPct, 0)} ({fmtNum(s.llindarVots)} vots) · repartiment D&apos;Hondt amb el recompte propi
          </p>
          {s.ultimEsco && (
            <p className="text-[12px] text-text-secondary">
              Últim escó: <strong className="text-text-primary">{s.ultimEsco}</strong>
              {s.seguentEsco ? <> · el següent seria per a <strong className="text-text-primary">{s.seguentEsco}</strong></> : null}
              {s.margeUltimEsco !== null ? <> · marge de <strong className="text-text-primary tabular-nums">{fmtNum(s.margeUltimEsco)}</strong> vots</> : null}
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[480px]">
              <caption className="sr-only">Repartiment d&apos;escons i marges</caption>
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary">
                  <th scope="col" className="py-6 font-semibold">Candidatura</th>
                  <th scope="col" className="py-6 font-semibold text-right">Escons</th>
                  <th scope="col" className="py-6 font-semibold text-right">Vots per guanyar-ne un</th>
                  <th scope="col" className="py-6 font-semibold text-right">Marge abans de perdre&apos;n un</th>
                  <th scope="col" className="py-6 font-semibold text-right">Fins al llindar</th>
                </tr>
              </thead>
              <tbody>
                {s.repartiment.map((x) => (
                  <tr key={x.candidaturaId} className="border-t border-border tabular-nums">
                    <th scope="row" className="py-6 text-left font-semibold">{x.sigles}</th>
                    <td className="py-6 text-right font-bold">{x.escons}</td>
                    <td className="py-6 text-right">{x.perGuanyar !== null ? fmtNum(x.perGuanyar) : "—"}</td>
                    <td className={`py-6 text-right ${x.perPerdre !== null && x.perPerdre < 50 ? "text-red-700 font-semibold" : ""}`}>{x.perPerdre !== null ? fmtNum(x.perPerdre) : "—"}</td>
                    <td className="py-6 text-right">{x.perLlindar !== null ? fmtNum(x.perLlindar) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-text-secondary">Els marges petits indiquen on cal reforçar la revisió de les actes i l&apos;escrutini general. Mai s&apos;han de fer públics com a acusació d&apos;irregularitat.</p>
        </div>
      )}
    </div>
  );
}
