"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useRankings, type RankingFila } from "@/lib/institucions-hooks";
import { euro } from "@/components/institucions/format";

function Taula({ titol, descripcio, files, tipusCerca }: { titol: string; descripcio: string; files: RankingFila[]; tipusCerca: string }) {
  const max = Math.max(...files.map((f) => f.import), 1);
  return (
    <Card>
      <p className="text-[14px] font-bold text-text-primary">{titol}</p>
      <p className="text-[11px] text-text-tertiary mt-2">{descripcio}</p>
      <div className="mt-10 space-y-6">
        {files.length === 0 && <p className="text-[12px] text-text-tertiary">Sense dades.</p>}
        {files.map((f, i) => (
          <div key={`${f.nom}-${i}`} className="text-[12px]">
            <div className="flex items-center gap-8">
              <span className="w-[18px] text-text-tertiary tabular-nums">{i + 1}</span>
              <Link href={`/institucions/cerca?entitat=${encodeURIComponent(f.nom ?? "")}&tipus=${tipusCerca}&ordre=import`} className="flex-1 truncate text-text-primary hover:underline">{f.nom}</Link>
              <span className="text-text-tertiary tabular-nums">{f.n.toLocaleString("ca-ES")}</span>
              <span className="w-[90px] text-right font-semibold tabular-nums">{euro(f.import, true)}</span>
            </div>
            <div className="ml-[26px] mt-2 h-[4px] rounded bg-slate-100">
              <div className="h-full rounded bg-brand" style={{ width: `${(f.import / max) * 100}%` }} />
            </div>
            {f.institucions && f.institucions.length > 1 && <p className="ml-[26px] text-[10px] text-text-tertiary mt-2">A {f.institucions.length} institucions: {f.institucions.join(", ")}</p>}
          </div>
        ))}
      </div>
    </Card>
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
        <div className="flex items-center gap-8 text-[12px]">
          <label>Des de <input type="date" value={desDe} onChange={(e) => setDesDe(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface" /></label>
          <label className="flex items-center gap-4"><input type="checkbox" checked={privats} onChange={(e) => setPrivats(e.target.checked)} /> Només beneficiaris privats</label>
        </div>
      }
    >
      {isLoading || !r ? (
        <Card>Carregant…</Card>
      ) : (
        <div className="grid lg:grid-cols-2 gap-12">
          <Taula titol="Top adjudicataris" descripcio="Import adjudicat (PSCP + contractes menors)" files={r.adjudicataris} tipusCerca="licitacio" />
          <Taula titol="Top beneficiaris de subvencions" descripcio="Import concedit (RAISC)" files={r.beneficiaris} tipusCerca="subvencio" />
          <Taula titol="Més contractes menors" descripcio="Ordenat per nombre de contractes menors" files={r.menors} tipusCerca="licitacio" />
          <Taula titol="Adjudicacions amb una sola oferta" descripcio="Import adjudicat sense competència efectiva" files={r.unaOferta} tipusCerca="licitacio" />
          <Card>
            <p className="text-[14px] font-bold">Retribucions més altes (darrer any de cada institució)</p>
            <div className="mt-10 space-y-4">
              {r.retribucions.map((x, i) => (
                <div key={x.id} className="flex items-center gap-8 text-[12px]">
                  <span className="w-[18px] text-text-tertiary">{i + 1}</span>
                  <span className="flex-1 truncate">{x.nom} <span className="text-text-tertiary">· {x.carrec ?? "—"}</span></span>
                  <Link href={`/institucions/diputacions/${x.institucio?.slug}/retribucions`} className="text-[11px] text-text-tertiary hover:underline">{x.institucio?.nom}</Link>
                  <span className="w-[90px] text-right font-semibold tabular-nums">{euro(x.importAnualBrut)}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <p className="text-[14px] font-bold">Increments de retribució</p>
            <p className="text-[11px] text-text-tertiary mt-2">Calen almenys dos anys sincronitzats per detectar-los.</p>
            <div className="mt-10 space-y-4">
              {r.increments.length === 0 && <p className="text-[12px] text-text-tertiary">Encara no n&apos;hi ha.</p>}
              {r.increments.map((x) => (
                <Link key={x.id} href={`/institucions/alertes?id=${x.id}`} className="flex items-center gap-8 text-[12px] hover:underline">
                  <span className="flex-1 truncate">{x.titol}</span>
                  <span className="text-text-tertiary">{x.institucio?.nom}</span>
                  <span className="font-semibold tabular-nums">+{euro(x.import)}</span>
                </Link>
              ))}
            </div>
          </Card>
        </div>
      )}
    </PaginaInstitucions>
  );
}
