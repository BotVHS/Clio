"use client";

/**
 * Com s'obté una anàlisi IA: la fa una IA externa (p. ex. Claude) connectada
 * al servidor MCP de Clio, i arriba en quarantena fins que algú la revisa.
 * S'usa als estats buits de la quarantena, de l'anàlisi transversal i del
 * visor del ple.
 */

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { copiaText } from "../ui";

export type FaseGuia = "PLE" | "MULTI" | "SEGUIMENT" | "TRANSCRIPCIO";

function instruccio(fase: FaseGuia, slug: string, pleId?: string | null): string {
  if (fase === "MULTI") {
    return `Amb les eines MCP de Clio, actualitza la transversal vigent del municipi «${slug}» amb els plens nous i verifica els compromisos pendents: crida obtenir_analisis amb nomesNous: true (et dona la transversal vigent, els plens pendents, els compromisos per verificar i els indicadors que calcula Clio), segueix la guia «transversal» d'obtenir_municipi (actualització incremental, claus estables, verificació de fets sense veredicte FALS sense font, menys text i més dades) i envia-la amb enviar_analisi (fase MULTI, versio 2).`;
  }
  if (fase === "TRANSCRIPCIO") {
    return `Amb les eines MCP de Clio, obté ${pleId ? `el ple ${pleId}` : "l'últim ple transcrit"} del municipi «${slug}» amb obtenir_ple i perSegments: true. Revisa la transcripció segment a segment (#N): noms propis mal escrits, frases mal reconegudes, torns atribuïts a qui no toca, segments on parlen dues persones i veus (SPEAKER_xx) sense identificar. Envia les correccions amb enviar_analisi (fase TRANSCRIPCIO), cadascuna amb un motiu breu.`;
  }
  if (fase === "SEGUIMENT") {
    return `Amb les eines MCP de Clio, revisa els compromisos pendents del municipi «${slug}» contra els plens posteriors (obtenir_ple) i envia les verificacions amb enviar_analisi (fase SEGUIMENT).`;
  }
  return `Amb les eines MCP de Clio, obté ${pleId ? `el ple ${pleId}` : "l'últim ple transcrit"} del municipi «${slug}» amb obtenir_ple, analitza'l (fase PLE: punts, votacions per grup, posicions, acords, preguntes, compromisos, to del debat...) i envia el resultat amb enviar_analisi.`;
}

export function McpGuia({
  fase = "PLE",
  pleId,
  compacte = false,
  titol,
  enllacQuarantena = false,
}: {
  fase?: FaseGuia;
  pleId?: string | null;
  compacte?: boolean;
  titol?: string;
  /** Mostra l'enllaç a la pàgina «Anàlisi IA» */
  enllacQuarantena?: boolean;
}) {
  const { slug, basePath } = useMunicipi();
  const [copiat, setCopiat] = useState(false);

  async function copia() {
    if (await copiaText(instruccio(fase, slug, pleId))) {
      setCopiat(true);
      window.setTimeout(() => setCopiat(false), 2500);
    }
  }

  const codi = (t: string) => <code className="font-mono text-[11px] px-4 py-[1px] rounded bg-slate-100 text-text-primary">{t}</code>;
  const passos = fase === "TRANSCRIPCIO" ? [
    <>Connecta Claude (o un altre assistent compatible) al servidor MCP de Clio.</>,
    <>
      Demana-li que llegeixi el ple amb {codi("obtenir_ple")} i {codi("perSegments: true")}: així veu cada segment numerat (#N), el moment del vídeo i qui parla.
    </>,
    <>
      L&apos;assistent proposa correccions (noms, text, atribucions, torns dividits, veus identificades) i les envia amb {codi("enviar_analisi")} a la fase {codi("TRANSCRIPCIO")}.
      Arriben aquí en quarantena: en acceptar-les, la transcripció original s&apos;arxiva.
    </>,
    <>Amb la transcripció corregida, demana l&apos;anàlisi del ple (fase PLE) perquè surti d&apos;un text net.</>,
  ] : [
    <>Connecta Claude (o un altre assistent compatible) al servidor MCP de Clio.</>,
    fase === "MULTI" ? (
      <>
        Demana-li que cridi {codi("obtenir_analisis")} amb {codi("nomesNous: true")}: rep la transversal vigent, els plens que encara no hi són, els compromisos per
        verificar i els indicadors que calcula Clio. L&apos;assistent només afegeix el que és nou i verifica els compromisos.
      </>
    ) : (
      <>
        Demana-li que llegeixi el ple amb l&apos;eina {codi("obtenir_ple")}: composició del consistori, ordre del dia i transcripció amb els torns atribuïts.
      </>
    ),
    <>
      L&apos;assistent fa l&apos;anàlisi i l&apos;envia amb <code className="font-mono text-[11px] px-4 py-[1px] rounded bg-slate-100 text-text-primary">enviar_analisi</code>. Arriba aquí en
      quarantena: no s&apos;aplica res fins que algú amb permís la revisa i l&apos;accepta.
      {fase === "MULTI" && <> En acceptar-la, els compromisos verificats s&apos;actualitzen a la pestanya Compromisos.</>}
    </>,
  ];

  return (
    <div className={`text-left ${compacte ? "space-y-8" : "space-y-12 max-w-[560px] mx-auto"}`}>
      {titol && (
        <p className={`flex items-center gap-6 font-semibold text-text-primary ${compacte ? "text-[13px]" : "text-[14px]"}`}>
          <Sparkles size={compacte ? 13 : 15} className="text-brand" aria-hidden /> {titol}
        </p>
      )}
      <ol className="space-y-8">
        {passos.map((p, i) => (
          <li key={i} className="flex items-start gap-8 text-[12px] text-text-secondary leading-relaxed">
            <span className="mt-[1px] w-[18px] h-[18px] shrink-0 inline-flex items-center justify-center rounded-full bg-brand-light text-brand text-[10px] font-bold tabular-nums">{i + 1}</span>
            <span className="min-w-0">{p}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-6">
        <button
          type="button"
          onClick={copia}
          className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50"
        >
          {copiat ? <Check size={13} className="text-emerald-600" aria-hidden /> : <Copy size={13} aria-hidden />}
          {copiat ? "Instrucció copiada" : "Copia una instrucció d'exemple"}
        </button>
        <span role="status" aria-live="polite" className="sr-only">
          {copiat ? "Instrucció copiada al porta-retalls" : ""}
        </span>
        {enllacQuarantena && (
          <Link href={`${basePath}/plens/ia`} className="inline-flex items-center h-[32px] px-10 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light">
            Obre l&apos;Anàlisi IA
          </Link>
        )}
      </div>
    </div>
  );
}
