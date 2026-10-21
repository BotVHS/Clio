"use client";

/**
 * Secció «Comissió informativa» de l'informe: estratègia de la sessió, un
 * dictamen per assumpte (vot a la comissió i previst al Ple, informes de
 * l'expedient, preguntes d'aclariment, esmenes i vot particular), seguiment de
 * la gestió, peticions prèvies, què passa al Ple i la checklist del regidor.
 */

import { ArrowRight, ClipboardList, FileSearch, HelpCircle, ListChecks, Send, Users } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  COLOR_ESTAT_INFORME_EXPEDIENT,
  COLOR_POSICIO_DICTAMEN,
  ESTAT_INFORME_EXPEDIENT_LABEL,
  MOMENT_COMISSIO,
  MOMENT_COMISSIO_LABEL,
  POSICIO_DICTAMEN_LABEL,
  ordenarPerPrioritat,
  type ComissioPreparacio,
  type DictamenComissio,
} from "@/lib/municipi-preparacio";
import { Bloc, Fonts, Vinyetes, Xip, dataCurta } from "../ui";
import { BotoCopiar, Esmenes, PrevisioVots, PrioritatXip, Targeta, TextCopiable, VotXip, textLlista } from "./comu";
import { useMarques } from "./SeccionsSeguiment";

export function SeccioComissio({ c, informeId }: { c: ComissioPreparacio; informeId: string }) {
  return (
    <Seccio
      id="informe-comissio"
      titol={c.organ || "Comissió informativa"}
      icon={<Users size={14} />}
      n={c.dictamens.length || undefined}
      subtitol="Dictàmens, expedients i preguntes per als nostres membres de la comissió"
    >
      <div className="space-y-16">
        {(c.estrategia || c.composicio || c.funcioIMarc) && (
          <div className="grid gap-10 md:grid-cols-2">
            {c.estrategia && (
              <Bloc titol="Estratègia per a la sessió" className="md:col-span-2">
                <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{c.estrategia}</p>
              </Bloc>
            )}
            {c.composicio && (
              <Bloc titol="Composició i aritmètica">
                <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line">{c.composicio}</p>
              </Bloc>
            )}
            {c.funcioIMarc && (
              <Bloc titol="Què pot fer la comissió">
                <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line">{c.funcioIMarc}</p>
              </Bloc>
            )}
          </div>
        )}

        {c.dictamens.length > 0 && <ResumDictamens dictamens={c.dictamens} />}

        {c.dictamens.length > 0 && (
          <div className="space-y-10">
            {c.dictamens.map((d, i) => (
              <Dictamen key={i} d={d} index={i} />
            ))}
          </div>
        )}

        {c.peticionsPrevies.length > 0 && (
          <Bloc titol="Peticions abans de la sessió">
            <ul className="space-y-8">
              {ordenarPerPrioritat(c.peticionsPrevies).map((x, i) => (
                <li key={i} className="flex gap-8">
                  <Send size={13} className="text-text-tertiary shrink-0 mt-[3px]" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-[13px] text-text-primary leading-snug">{x.peticio}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                      <PrioritatXip prioritat={x.prioritat} />
                      {x.aQui && <span>A: {x.aQui}</span>}
                      {x.abansDe && <span>· Abans de: {dataCurta(x.abansDe)}</span>}
                      {x.baseLegal && <span className="text-text-tertiary">· {x.baseLegal}</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {c.seguimentGestio.length > 0 && (
          <Bloc
            titol="Seguiment de la gestió"
            dreta={<BotoCopiar compacte text={textLlista(c.seguimentGestio.map((x) => `${x.pregunta}${x.adrecadaA ? ` (${x.adrecadaA})` : ""}`))} label="Copia les preguntes" />}
          >
            <ol className="space-y-10">
              {ordenarPerPrioritat(c.seguimentGestio).map((x, i) => (
                <li key={i} className="min-w-0">
                  <p className="flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                    <span className="font-semibold text-text-primary">{x.tema}</span>
                    <PrioritatXip prioritat={x.prioritat} />
                    {x.adrecadaA && <span>· A: {x.adrecadaA}</span>}
                  </p>
                  <p className="mt-2 text-[13px] text-text-primary leading-relaxed">«{x.pregunta}»</p>
                  {x.objectiu && <p className="mt-2 text-[12px] text-text-secondary">Objectiu: {x.objectiu}</p>}
                  <Fonts fonts={x.fonts} className="mt-4" />
                </li>
              ))}
            </ol>
          </Bloc>
        )}

        {c.assumptesSenseDictamen.length > 0 && (
          <Bloc titol="Assumptes que poden anar al Ple sense dictamen">
            <Vinyetes items={c.assumptesSenseDictamen} className="!text-[12px]" />
          </Bloc>
        )}

        {c.passaAlPle.length > 0 && (
          <Bloc titol="Què cal preparar per al Ple">
            <ul className="space-y-8">
              {c.passaAlPle.map((x, i) => (
                <li key={i} className="flex gap-8">
                  <ArrowRight size={13} className="text-brand shrink-0 mt-[3px]" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-text-primary">
                      {x.puntNumero ? `Punt ${x.puntNumero} · ` : ""}
                      {x.titol}
                    </p>
                    <p className="text-[12px] text-text-secondary leading-relaxed">{x.accio}</p>
                    {x.quan && <p className="text-[11px] text-text-tertiary">Quan: {dataCurta(x.quan)}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {c.checklist.length > 0 && <Checklist items={c.checklist} informeId={informeId} />}
      </div>
    </Seccio>
  );
}

function ResumDictamens({ dictamens }: { dictamens: DictamenComissio[] }) {
  return (
    <div className="overflow-x-auto -mx-14 sm:mx-0">
      <table className="w-full min-w-[520px] text-[12px]">
        <caption className="sr-only">Resum dels vots recomanats a cada dictamen</caption>
        <thead>
          <tr className="text-left text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary border-b border-border">
            <th scope="col" className="py-6 px-8 w-[48px]">
              Punt
            </th>
            <th scope="col" className="py-6 px-8">
              Assumpte
            </th>
            <th scope="col" className="py-6 px-8">
              A la comissió
            </th>
            <th scope="col" className="py-6 px-8">
              Al Ple
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {dictamens.map((d, i) => (
            <tr key={i}>
              <td className="py-6 px-8 font-bold tabular-nums text-text-tertiary">{d.puntNumero ?? "—"}</td>
              <td className="py-6 px-8">
                <a href={`#dictamen-${i}`} className="text-text-primary hover:text-brand hover:underline">
                  {d.titol}
                </a>
              </td>
              <td className="py-6 px-8">
                <PosicioXip posicio={d.posicio} />
              </td>
              <td className="py-6 px-8">
                <VotXip vot={d.votPrevistAlPle} mida="sm" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PosicioXip({ posicio }: { posicio: DictamenComissio["posicio"] }) {
  return (
    <Xip color={COLOR_POSICIO_DICTAMEN[posicio]} size="xs">
      {POSICIO_DICTAMEN_LABEL[posicio]}
    </Xip>
  );
}

function Dictamen({ d, index }: { d: DictamenComissio; index: number }) {
  return (
    <Targeta id={`dictamen-${index}`}>
      <div className="flex flex-wrap items-center gap-6">
        {d.puntNumero && <span className="text-[11px] font-bold text-text-tertiary">Punt {d.puntNumero}</span>}
        <PrioritatXip prioritat={d.prioritat} />
        {d.materia && <span className="text-[11px] text-text-secondary">{d.materia}</span>}
        {d.expedient && <span className="text-[11px] text-text-tertiary">· Exp. {d.expedient}</span>}
      </div>
      <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{d.titol}</h4>
      {d.resum && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{d.resum}</p>}

      <div className="mt-10 flex flex-wrap items-center gap-x-16 gap-y-6">
        <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
          A la comissió: <PosicioXip posicio={d.posicio} />
        </span>
        <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
          Previst al Ple: <VotXip vot={d.votPrevistAlPle} mida="sm" />
        </span>
      </div>
      {d.justificacio && <p className="mt-6 text-[13px] text-text-primary leading-relaxed">{d.justificacio}</p>}
      {d.condicionsCanvi && <p className="mt-4 text-[12px] text-text-secondary">Què ho faria canviar: {d.condicionsCanvi}</p>}

      {d.informesExpedient.length > 0 && (
        <Bloc titol="Informes de l'expedient" className="mt-10">
          <ul className="space-y-6">
            {d.informesExpedient.map((x, j) => (
              <li key={j} className="flex flex-wrap items-start gap-x-8 gap-y-2">
                <Xip color={COLOR_ESTAT_INFORME_EXPEDIENT[x.estat]} size="xs">
                  {ESTAT_INFORME_EXPEDIENT_LABEL[x.estat]}
                </Xip>
                <span className="text-[12px] font-medium text-text-primary">{x.informe}</span>
                {x.observacions && <span className="basis-full text-[12px] text-text-secondary leading-relaxed">{x.observacions}</span>}
                <Fonts fonts={x.fonts} className="basis-full" />
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {(d.documentacioARevisar.length > 0 || d.mancances.length > 0) && (
        <div className="mt-10 grid gap-10 sm:grid-cols-2">
          {d.documentacioARevisar.length > 0 && (
            <Bloc titol="Què revisar de l'expedient">
              <Vinyetes items={d.documentacioARevisar} className="!text-[12px]" />
            </Bloc>
          )}
          {d.mancances.length > 0 && (
            <Bloc titol="Mancances detectades">
              <Vinyetes items={d.mancances} className="!text-[12px]" />
            </Bloc>
          )}
        </div>
      )}

      {d.preguntesAclariment.length > 0 && (
        <Bloc
          titol="Preguntes a la comissió"
          className="mt-10"
          dreta={<BotoCopiar compacte text={textLlista(d.preguntesAclariment.map((q) => q.pregunta))} label="Copia les preguntes" />}
        >
          <ul className="space-y-8">
            {d.preguntesAclariment.map((q, j) => (
              <li key={j} className="flex gap-8">
                <HelpCircle size={13} className="text-text-tertiary shrink-0 mt-[3px]" aria-hidden />
                <div className="min-w-0">
                  <p className="text-[13px] text-text-primary leading-relaxed">«{q.pregunta}»</p>
                  <p className="text-[11px] text-text-secondary">
                    {[q.adrecadaA && `A: ${q.adrecadaA}`, q.objectiu && `Objectiu: ${q.objectiu}`].filter(Boolean).join(" · ")}
                  </p>
                  {q.siResposta && <p className="text-[11px] text-text-tertiary">Segons la resposta: {q.siResposta}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {d.esmenes.length > 0 && (
        <div className="mt-10">
          <Esmenes items={d.esmenes} />
        </div>
      )}
      {d.votParticular && <TextCopiable className="mt-10" titol="Vot particular" text={d.votParticular} label="Copia el vot particular" preformatat />}
      {d.queConstiEnActa && <TextCopiable className="mt-10" titol="Que consti en acta" text={d.queConstiEnActa} label="Copia el text" />}
      {d.previsioVotsAltresGrups.length > 0 && (
        <div className="mt-10">
          <PrevisioVots items={d.previsioVotsAltresGrups} />
        </div>
      )}
      <Fonts fonts={d.fonts} className="mt-8" />
    </Targeta>
  );
}

function Checklist({ items, informeId }: { items: ComissioPreparacio["checklist"]; informeId: string }) {
  const [marques, commuta] = useMarques(`clio-preparacio-comissio-${informeId}`, items.map((t) => t.fet));
  const fetes = items.filter((_, i) => marques[i]).length;
  return (
    <Bloc
      titol="Checklist del regidor"
      dreta={
        <span className="text-[11px] font-semibold text-text-secondary tabular-nums" aria-live="polite">
          {fetes} de {items.length}
        </span>
      }
    >
      <div className="space-y-10">
        {MOMENT_COMISSIO.map((moment) => {
          const delMoment = items.map((t, i) => ({ t, i })).filter(({ t }) => t.moment === moment);
          if (!delMoment.length) return null;
          return (
            <div key={moment}>
              <p className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary mb-4">
                {moment === "ABANS" ? <FileSearch size={11} aria-hidden /> : moment === "DURANT" ? <ClipboardList size={11} aria-hidden /> : <ListChecks size={11} aria-hidden />}
                {MOMENT_COMISSIO_LABEL[moment]}
              </p>
              <ul className="space-y-2">
                {delMoment.map(({ t, i }) => (
                  <li key={i}>
                    <label className="flex items-start gap-10 rounded-small px-8 py-6 min-h-[40px] cursor-pointer hover:bg-background">
                      <input type="checkbox" checked={!!marques[i]} onChange={() => commuta(i)} className="mt-2 w-[18px] h-[18px] accent-[#059669] shrink-0" />
                      <span className="min-w-0">
                        <span className={`block text-[13px] leading-snug ${marques[i] ? "line-through text-text-tertiary" : "text-text-primary"}`}>{t.accio}</span>
                        {t.responsable && <span className="block text-[11px] text-text-secondary">{t.responsable}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-8 text-[11px] text-text-tertiary">Les marques es desen només en aquest navegador.</p>
    </Bloc>
  );
}
