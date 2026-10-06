"use client";

/**
 * Vista prèvia del contingut d'una iniciativa des del radar: què es pregunta
 * o es proposa i la resposta del Govern, en un panell lateral, sense perdre
 * la posició ni els filtres del llistat. Comparteix la memòria cau amb la
 * fitxa (mateixa clau de consulta), de manera que obrir-la després és immediat.
 */

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { tramASlug } from "@/lib/parlament-siap-core";
import type { IniciativaDetallDTO } from "@/lib/parlament-iniciatives-server";
import { ErrorState, SkeletonText } from "../ui";
import { TipologiaBadge } from "../ui/viz";
import { ContingutDrawer, ContingutIniciativa, blocsIniciativa, etiquetaTipus, textBloc, type TextFont } from "../ui/contingut";
import { EstatBadge } from "./IniciativesApp";

export interface IniciativaPreviaRef {
  numTram: string;
  titol: string;
  tipologia: string | null;
}

export function IniciativaPrevia({
  ini,
  apiBase,
  hrefFitxa,
  onClose,
}: {
  ini: IniciativaPreviaRef | null;
  apiBase: string;
  hrefFitxa: string | null;
  onClose: () => void;
}) {
  const slug = ini ? tramASlug(ini.numTram) : "";
  const q = useQuery({
    queryKey: ["parlament-iniciativa", apiBase, slug],
    enabled: !!ini,
    staleTime: 60_000,
    queryFn: async (): Promise<IniciativaDetallDTO> => {
      const r = await fetch(`${apiBase}/iniciatives/${slug}`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
  });
  const d = q.data as (IniciativaDetallDTO & { textos?: TextFont[] | null }) | undefined;
  const tip = d?.tipologia ?? ini?.tipologia ?? null;
  const blocs = d ? blocsIniciativa({ numTram: d.numTram, tipologia: d.tipologia, titol: d.titol, textos: d.textos }) : [];

  return (
    <ContingutDrawer
      open={!!ini}
      onClose={onClose}
      eyebrow={ini ? `${ini.numTram}${etiquetaTipus(tip ?? ini.numTram) ? ` · ${etiquetaTipus(tip ?? ini.numTram)}` : ""}` : undefined}
      titol={d?.titol ?? ini?.titol ?? ""}
      meta={
        <>
          <TipologiaBadge valor={tip ?? ini?.numTram} />
          {d && <EstatBadge estat={d.estat} />}
          {d?.proponents && <span className="text-[12px] text-text-secondary">{d.proponents}</span>}
        </>
      }
      textCopia={blocs.length ? blocs.map((b) => `${b.etiqueta.toUpperCase()}\n${textBloc(b)}`).join("\n\n") : undefined}
      fonts={blocs.flatMap((b) => (b.font ? [b.font] : []))}
      accions={
        hrefFitxa ? (
          <Link
            href={hrefFitxa}
            className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[12.5px] font-semibold hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1"
          >
            Obre la fitxa <ArrowRight size={13} aria-hidden />
          </Link>
        ) : undefined
      }
    >
      <div aria-live="polite" aria-busy={q.isLoading || undefined}>
        {q.isError ? (
          <ErrorState title="No s'ha pogut carregar el contingut" message={(q.error as Error).message} onRetry={() => q.refetch()} />
        ) : !d ? (
          <div className="space-y-12">
            <SkeletonText lines={1} className="max-w-[160px]" />
            <SkeletonText lines={4} />
          </div>
        ) : (
          <ContingutIniciativa numTram={d.numTram} tipologia={d.tipologia} titol={d.titol} textos={d.textos} tramits={d.tramits} ambDrawer={false} retallat={false} />
        )}
      </div>
    </ContingutDrawer>
  );
}
