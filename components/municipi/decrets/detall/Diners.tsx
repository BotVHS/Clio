"use client";

/**
 * Diners del decret: import total, desglossament (barres) i beneficiaris amb
 * el pes de cadascun, NIF copiable i altres decrets amb el mateix beneficiari.
 */

import Link from "next/link";
import { Building2, ChevronRight, Landmark, User, Users, Wallet } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { fmtEuros, type AnalisiDecretIA, type BeneficiariIA } from "@/lib/municipi-decrets-ia";
import { useMunicipiDecret } from "@/lib/hooks";
import { eurosCurts, formatDia } from "../ui";
import { BotoCopia, ETIQUETA_CLS, SECCIONS, Seccio } from "./comu";
import { TIPUS_BENEFICIARI_LABEL } from "./Resum";

const ICONA_BENEFICIARI: Record<string, React.ElementType> = {
  EMPRESA: Building2,
  ENTITAT: Users,
  PERSONA_FISICA: User,
  ADMINISTRACIO: Landmark,
};

function Barra({ pct, cls = "bg-slate-600" }: { pct: number; cls?: string }) {
  return (
    <span className="block h-[6px] mt-4 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
      <span className={`block h-full rounded-full ${cls}`} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
    </span>
  );
}

export function DinersDecret({ a, decretId }: { a: AnalisiDecretIA; decretId: string }) {
  const imports = [...a.imports].sort((x, y) => y.euros - x.euros);
  const maxImport = imports.reduce((m, x) => Math.max(m, x.euros), 0) || 1;
  const base = a.importTotal ?? imports.reduce((s, x) => s + x.euros, 0);
  const beneficiaris = [...a.beneficiaris].sort((x, y) => (y.euros ?? 0) - (x.euros ?? 0));
  const principal = beneficiaris.find((b) => b.tipus !== "PERSONA_FISICA");

  return (
    <Seccio id={SECCIONS.diners} titol="Diners i beneficiaris" icon={<Wallet size={14} />}>
      <div className="space-y-16">
        <div className="flex flex-wrap items-end gap-x-16 gap-y-4">
          <div>
            <p className={ETIQUETA_CLS}>Import total</p>
            <p className="text-[26px] font-bold tabular-nums leading-tight text-text-primary">{a.importTotal != null ? fmtEuros(a.importTotal, 2) : "—"}</p>
          </div>
          {a.contracteMenor && <p className="text-[12px] text-text-secondary pb-4">Contracte menor: límit de 15.000 € (serveis) o 40.000 € (obres) sense IVA.</p>}
        </div>

        {imports.length > 0 && (
          <div>
            <p className={`${ETIQUETA_CLS} mb-8`}>Desglossament</p>
            <ul className="space-y-10">
              {imports.map((x, i) => (
                <li key={i}>
                  <div className="flex items-baseline gap-8 text-[13px]">
                    <span className="flex-1 min-w-0 text-text-secondary break-words">{x.concepte}</span>
                    <span className="tabular-nums font-semibold text-text-primary whitespace-nowrap">{fmtEuros(x.euros, 2)}</span>
                  </div>
                  <div className="flex items-center gap-8">
                    <span className="flex-1">
                      <Barra pct={(x.euros / maxImport) * 100} />
                    </span>
                    <span className="text-[11px] text-text-tertiary whitespace-nowrap w-[84px] text-right">
                      {x.ivaInclos === true ? "IVA inclòs" : x.ivaInclos === false ? "Sense IVA" : "IVA no consta"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {beneficiaris.length > 0 && (
          <div>
            <p className={`${ETIQUETA_CLS} mb-8`}>Beneficiaris</p>
            <ul className="divide-y divide-border border-y border-border">
              {beneficiaris.map((b, i) => (
                <FilaBeneficiari key={i} b={b} base={base} />
              ))}
            </ul>
          </div>
        )}

        {principal && <AltresDecrets nom={principal.nom} decretId={decretId} varis={beneficiaris.filter((b) => b.tipus !== "PERSONA_FISICA").length > 1} />}
      </div>
    </Seccio>
  );
}

function FilaBeneficiari({ b, base }: { b: BeneficiariIA; base: number }) {
  const Icon = ICONA_BENEFICIARI[b.tipus] ?? Building2;
  const pct = b.euros != null && base > 0 ? (b.euros / base) * 100 : null;
  return (
    <li className="flex items-start gap-10 py-10">
      <span className="w-[30px] h-[30px] rounded-small bg-background border border-border text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
        <Icon size={14} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-8">
          <p className="flex-1 min-w-0 text-[13px] font-semibold text-text-primary break-words">{b.nom}</p>
          {b.euros != null && <span className="text-[13px] tabular-nums font-semibold whitespace-nowrap">{fmtEuros(b.euros, 2)}</span>}
        </div>
        <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary mt-1">
          <span>{TIPUS_BENEFICIARI_LABEL[b.tipus]}</span>
          {b.nif && (
            <span className="inline-flex items-center gap-2">
              NIF <span className="font-mono text-text-secondary">{b.nif}</span>
              <BotoCopia text={b.nif} label={`Copia el NIF ${b.nif}`} size={24} />
            </span>
          )}
          {pct != null && pct < 99.5 && <span className="tabular-nums">{Math.round(pct)}% del total</span>}
        </p>
        {pct != null && pct < 99.5 && <Barra pct={pct} cls="bg-brand" />}
      </div>
    </li>
  );
}

/**
 * Altres decrets del municipi amb algun beneficiari en comú (mateix NIF o, si
 * no n'hi ha, mateix nom normalitzat): `mateixBeneficiari` de la fitxa
 * (GET /decrets/{id}), que ja és a la memòria cau de la pàgina.
 */
function AltresDecrets({ nom, decretId, varis }: { nom: string; decretId: string; varis: boolean }) {
  const { slug, basePath } = useMunicipi();
  const { data, isLoading, isError } = useMunicipiDecret(slug, decretId);
  const tots = data?.mateixBeneficiari ?? [];
  const altres = tots.slice(0, 5);
  const total = tots.length;
  const menors = tots.filter((d) => d.contracteMenor).length;
  const suma = tots.reduce((s, d) => s + (d.importTotal ?? 0), 0);
  const titol = varis ? "Altres decrets amb aquests beneficiaris" : `Altres decrets amb «${nom}»`;

  return (
    <div>
      <p className={`${ETIQUETA_CLS} mb-8`}>{titol}</p>
      {isLoading ? (
        <div className="space-y-6" aria-busy="true" aria-label="Carregant decrets relacionats">
          {[0, 1].map((i) => <div key={i} className="h-[36px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" />)}
        </div>
      ) : isError ? (
        <p className="text-[12px] text-text-tertiary">No s&apos;han pogut carregar.</p>
      ) : altres.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Cap altre decret analitzat no té aquest beneficiari (mateix NIF o nom).</p>
      ) : (
        <>
          <p className="text-[12px] text-text-secondary mb-6">
            {total >= 20 ? "Almenys 20" : total} {total === 1 ? "decret més" : "decrets més"}
            {menors > 0 && <> · {menors} {menors === 1 ? "contracte menor" : "contractes menors"}</>}
            {suma > 0 && <> · {eurosCurts(suma)} en total</>}. Útil per detectar adjudicataris recurrents o fraccionament.
          </p>
          <ul className="divide-y divide-border rounded-small border border-border overflow-hidden">
            {altres.map((d) => (
              <li key={d.id}>
                <Link href={`${basePath}/decrets/${d.id}`} className="group flex items-center gap-10 px-10 py-8 min-h-[40px] hover:bg-background transition-colors">
                  <span className="text-[11px] tabular-nums text-text-tertiary w-[78px] shrink-0">{formatDia(d.data)}</span>
                  <span className="flex-1 min-w-0 truncate text-[12px] text-text-primary group-hover:text-brand">{d.titol}</span>
                  {d.contracteMenor && <span className="hidden sm:inline text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-border text-text-secondary whitespace-nowrap">Menor</span>}
                  {d.importTotal != null && <span className="text-[12px] tabular-nums font-medium whitespace-nowrap">{eurosCurts(d.importTotal)}</span>}
                  <ChevronRight size={13} className="text-text-tertiary shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
