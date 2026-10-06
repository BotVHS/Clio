"use client";

import { useState } from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useRankings, type RankingFila } from "@/lib/institucions-hooks";
import { euro } from "@/components/institucions/format";
import { EmptyState, InstitucioLogo, SectionCard, Skeleton, controlCls } from "@/components/institucions/ui";

function Posicio({ n }: { n: number }) {
  const cls = n === 1 ? "bg-amber-100 text-amber-800 ring-amber-300" : n === 2 ? "bg-slate-100 text-slate-700 ring-slate-300" : n === 3 ? "bg-orange-50 text-orange-800 ring-orange-200" : "text-text-tertiary ring-transparent";
  return <span className={`inline-flex items-center justify-center w-[22px] h-[22px] rounded-full text-[11px] font-bold tabular-nums ring-1 shrink-0 ${cls}`}>{n}</span>;
}

function Taula({ titol, descripcio, files, tipusCerca }: { titol: string; descripcio: string; files: RankingFila[]; tipusCerca: string }) {
  const max = Math.max(...files.map((f) => f.import), 1);
  return (
    <SectionCard title={titol} description={descripcio} padded={false}>
      {files.length === 0 ? (
        <p className="px-16 sm:px-20 py-14 text-[12px] text-text-secondary">Sense dades per a aquest període.</p>
      ) : (
        <ol className="divide-y divide-border" aria-label={titol}>
          {files.map((f, i) => (
            <li key={`${f.nom}-${i}`} className="px-16 sm:px-20 py-9 text-[12.5px]">
              <div className="flex items-center gap-10 min-w-0">
                <Posicio n={i + 1} />
                <Link href={`/institucions/cerca?entitat=${encodeURIComponent(f.nom ?? "")}&tipus=${tipusCerca}&ordre=import`} className="flex-1 min-w-0 truncate font-medium text-text-primary hover:text-brand" title={f.nom ?? undefined}>{f.nom}</Link>
                <span className="text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">{f.n.toLocaleString("ca-ES")}</span>
                <span className="w-[84px] text-right font-semibold text-text-primary tabular-nums whitespace-nowrap">{euro(f.import, true)}</span>
              </div>
              <div className="ml-[32px] mt-5 h-[5px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                <div className="h-full rounded-full bg-brand transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(1, (f.import / max) * 100)}%`, opacity: 1 - Math.min(i, 9) * 0.05 }} />
              </div>
              {f.institucions && f.institucions.length > 1 && <p className="ml-[32px] text-[11px] text-text-tertiary mt-4">A {f.institucions.length} institucions: {f.institucions.join(", ")}</p>}
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

export default function InstitucionsRankingsPage() {
  const [desDe, setDesDe] = useState(`${new Date().getFullYear() - 3}-01-01`);
  const [privats, setPrivats] = useState(true);
  const { data: r, isLoading } = useRankings(`desDe=${desDe}&privats=${privats ? 1 : 0}`);
  return (
    <PaginaInstitucions
      ample
      titol="Rànquings"
      descripcio="Qui rep més contractes i subvencions, qui acumula contractes menors o adjudicacions amb una sola oferta, i les retribucions més altes i els increments — sumant totes les institucions sincronitzades."
      accions={
        <div className="flex flex-wrap items-center gap-12 text-[12px] text-text-secondary">
          <label className="inline-flex items-center gap-6">Des de <input type="date" value={desDe} onChange={(e) => setDesDe(e.target.value)} className={`${controlCls} !h-[32px] !w-auto`} /></label>
          <label className="inline-flex items-center gap-6 cursor-pointer"><input type="checkbox" className="w-[15px] h-[15px] accent-[#0f4c81]" checked={privats} onChange={(e) => setPrivats(e.target.checked)} /> Només beneficiaris privats</label>
        </div>
      }
    >
      {isLoading ? (
        <div className="grid lg:grid-cols-2 gap-12" aria-busy="true" aria-label="Carregant els rànquings">
          {Array.from({ length: 4 }, (_, k) => <Skeleton key={k} className="h-[300px] !rounded-card" />)}
        </div>
      ) : !r ? (
        <EmptyState icon={<Trophy size={18} />} title="No s'han pogut calcular els rànquings" text="Comprova que hi hagi institucions sincronitzades a Configuració." />
      ) : (
        <div className="grid lg:grid-cols-2 gap-12">
          <Taula titol="Top adjudicataris" descripcio="Import adjudicat (PSCP + contractes menors)" files={r.adjudicataris} tipusCerca="licitacio" />
          <Taula titol="Top beneficiaris de subvencions" descripcio="Import concedit (RAISC)" files={r.beneficiaris} tipusCerca="subvencio" />
          <Taula titol="Més contractes menors" descripcio="Ordenat per nombre de contractes menors" files={r.menors} tipusCerca="licitacio" />
          <Taula titol="Adjudicacions amb una sola oferta" descripcio="Import adjudicat sense competència efectiva" files={r.unaOferta} tipusCerca="licitacio" />
          <SectionCard title="Retribucions més altes" description="Darrer any publicat de cada institució." padded={false}>
            <ol className="divide-y divide-border">
              {r.retribucions.map((x, i) => (
                <li key={x.id} className="flex items-center gap-10 px-16 sm:px-20 py-9 text-[12.5px] min-w-0">
                  <Posicio n={i + 1} />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate font-medium text-text-primary">{x.nom}</span>
                    <span className="block truncate text-[11px] text-text-tertiary">{x.carrec ?? "—"}</span>
                  </span>
                  <Link href={`/institucions/diputacions/${x.institucio?.slug}/retribucions`} className="hidden sm:inline-flex items-center gap-5 text-[11px] text-text-secondary hover:text-brand max-w-[160px] truncate">
                    {x.institucio?.nom && <InstitucioLogo nom={x.institucio.nom} size={16} />}
                    <span className="truncate">{x.institucio?.nom}</span>
                  </Link>
                  <span className="w-[84px] text-right font-semibold tabular-nums whitespace-nowrap">{euro(x.importAnualBrut)}</span>
                </li>
              ))}
            </ol>
          </SectionCard>
          <SectionCard title="Increments de retribució" description="Calen almenys dos anys sincronitzats per detectar-los." padded={false}>
            {r.increments.length === 0 ? (
              <p className="px-16 sm:px-20 py-14 text-[12px] text-text-secondary">Encara no n&apos;hi ha.</p>
            ) : (
              <ul className="divide-y divide-border">
                {r.increments.map((x) => (
                  <li key={x.id}>
                    <Link href={`/institucions/alertes?id=${x.id}`} className="flex items-center gap-10 px-16 sm:px-20 py-9 text-[12.5px] hover:bg-background/60">
                      <span className="flex-1 min-w-0 truncate text-text-primary">{x.titol}</span>
                      <span className="hidden sm:inline text-[11px] text-text-tertiary truncate max-w-[160px]">{x.institucio?.nom}</span>
                      <span className="inline-flex items-center h-[20px] px-6 rounded-[5px] bg-red-50 text-red-700 text-[11px] font-semibold tabular-nums whitespace-nowrap">+{euro(x.import)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      )}
    </PaginaInstitucions>
  );
}
