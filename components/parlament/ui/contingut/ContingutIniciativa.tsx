"use client";

/**
 * Bloc «Contingut» d'una iniciativa: què es pregunta / proposa / sol·licita i,
 * si n'hi ha, la resposta del Govern. Amb el text del BOPC quan el servidor
 * l'envia (`textos`) i, si no, amb el tema del títol i l'enllaç a la
 * publicació de la resposta (tràmits).
 */

import { useMemo, useState } from "react";
import { ExternalLink, Reply } from "lucide-react";
import { BlocsContingut, BotoTextComplet, ContingutDrawer, type FontContingut } from "./Contingut";
import { blocsIniciativa, etiquetaTipus, textBloc, type TextFont } from "./cos";

export interface TramitResposta {
  descripcio: string;
  data: string | null;
  publicacio: string | null;
  documentUrl: string | null;
}

/** Tràmit de publicació de la resposta del Govern (si n'hi ha). */
export function tramitResposta(tramits: TramitResposta[] | null | undefined): TramitResposta | null {
  const l = (tramits ?? []).filter((t) => /resposta/i.test(t.descripcio) && (t.documentUrl || t.publicacio));
  return l.find((t) => /publicaci/i.test(t.descripcio)) ?? l.at(-1) ?? null;
}

const dataLlarga = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" }) : null;

export function ContingutIniciativa({
  numTram,
  tipologia,
  titol,
  textos,
  tramits,
  linies = 4,
  ambDrawer = true,
  retallat = true,
}: {
  numTram: string;
  tipologia: string | null;
  titol: string;
  textos?: TextFont[] | null;
  tramits?: TramitResposta[] | null;
  linies?: number;
  ambDrawer?: boolean;
  /** false: tot el text, sense «Llegir més» (panells laterals) */
  retallat?: boolean;
}) {
  const [obert, setObert] = useState(false);
  const blocs = useMemo(() => blocsIniciativa({ numTram, tipologia, titol, textos }), [numTram, tipologia, titol, textos]);
  const teResposta = blocs.some((b) => b.tipus === "resposta");
  const resposta = teResposta ? null : tramitResposta(tramits);
  const fonts: FontContingut[] = blocs.flatMap((b) => (b.font ? [b.font] : []));
  const algunText = blocs.some((b) => !b.derivat);

  const avisResposta = resposta && (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-4 rounded-small border border-emerald-100 bg-emerald-50/50 px-12 py-10">
      <Reply size={14} className="text-emerald-700 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-[12.5px] text-emerald-900">
        <span className="font-semibold">El Govern ha respost</span>
        {resposta.publicacio && <> · {resposta.publicacio}</>}
        {dataLlarga(resposta.data) && <span className="text-emerald-800"> · {dataLlarga(resposta.data)}</span>}
      </p>
      {resposta.documentUrl && (
        <a
          href={resposta.documentUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-4 min-h-[32px] px-8 rounded-small text-[12px] font-semibold text-emerald-800 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
        >
          Llegeix la resposta <ExternalLink size={12} aria-hidden />
        </a>
      )}
    </div>
  );

  return (
    <div className="space-y-14">
      <BlocsContingut blocs={blocs} linies={linies} retallat={retallat} gran={!retallat} />
      {avisResposta}
      {ambDrawer && algunText && (
        <div className="flex justify-end -mr-6">
          <BotoTextComplet onClick={() => setObert(true)} label="Obre el text complet" />
        </div>
      )}
      {ambDrawer && (
        <ContingutDrawer
          open={obert}
          onClose={() => setObert(false)}
          eyebrow={`${numTram}${etiquetaTipus(tipologia ?? numTram) ? ` · ${etiquetaTipus(tipologia ?? numTram)}` : ""}`}
          titol={titol}
          textCopia={blocs.map((b) => `${b.etiqueta.toUpperCase()}\n${textBloc(b)}`).join("\n\n")}
          fonts={fonts}
        >
          <BlocsContingut blocs={blocs} retallat={false} gran />
          {avisResposta && <div className="mt-16">{avisResposta}</div>}
        </ContingutDrawer>
      )}
    </div>
  );
}
