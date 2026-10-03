"use client";

/**
 * Seccions d'acció de l'informe: fiscalització, preguntes, precs, sol·licituds
 * d'informació, mocions que podem presentar i contradiccions del govern.
 * Tots els textos que s'han de registrar o llegir es poden copiar.
 */

import { FileSearch, FilePlus2, HandHelping, MessageCircleQuestion, ScanSearch, Split } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  ACCIO_RECOMANADA_LABEL,
  COLOR_TIPUS_FISCALITZACIO,
  TIPUS_CONTRADICCIO_LABEL,
  TIPUS_FISCALITZACIO_LABEL,
  TIPUS_PREGUNTA_LABEL,
  fmtEuros,
  ordenarFiscalitzacio,
  ordenarPerPrioritat,
  type ContradiccioGovern,
  type Fiscalitzacio,
  type MocioProposta,
  type Prec,
  type Pregunta,
  type SollicitudInformacio,
} from "@/lib/municipi-preparacio";
import { BarraConfianca, Bloc, Desplegable, Fonts, GrupMarca, Vinyetes, Xip, dataCurta, nomRegidor, percent, useRefs } from "../ui";
import { ACCENT_GRAVETAT, AccioXip, BotoCopiar, Encaix, GravetatXip, PrioritatXip, PuntRef, Targeta, TextCopiable, textLlista } from "./comu";

// ─── Fiscalització ───────────────────────────────────────────────────────────

export function SeccioFiscalitzacio({ items }: { items: Fiscalitzacio[] }) {
  const ordenats = ordenarFiscalitzacio(items);
  const total = items.reduce((s, f) => s + (f.importTotal ?? f.imports.reduce((t, i) => t + i.euros, 0)), 0);
  return (
    <Seccio
      id="informe-fiscalitzacio"
      titol="Fiscalització"
      icon={<ScanSearch size={14} />}
      n={items.length}
      subtitol={total > 0 ? `Ordenades per gravetat i import · ${fmtEuros(total)} afectats` : "Ordenades per gravetat i import"}
    >
      <div className="space-y-10">
        {ordenats.map((f, i) => (
          <FiscalitzacioTargeta key={i} f={f} />
        ))}
      </div>
    </Seccio>
  );
}

function FiscalitzacioTargeta({ f }: { f: Fiscalitzacio }) {
  const accent = ACCENT_GRAVETAT[f.gravetat] ?? ACCENT_GRAVETAT[1];
  const total = f.importTotal ?? (f.imports.length ? f.imports.reduce((s, i) => s + i.euros, 0) : null);
  return (
    <Targeta accent={accent}>
      <div className="flex flex-wrap items-center gap-6">
        <GravetatXip gravetat={f.gravetat} />
        <Xip color={COLOR_TIPUS_FISCALITZACIO[f.tipus]} size="xs">
          {TIPUS_FISCALITZACIO_LABEL[f.tipus]}
        </Xip>
        <span className="ml-auto">
          <BarraConfianca valor={f.confianca} />
        </span>
      </div>
      <div className="mt-8 flex flex-col sm:flex-row sm:items-start gap-8">
        <h4 className="flex-1 text-[14px] font-semibold text-text-primary leading-snug">{f.titol}</h4>
        {total != null && total > 0 && <p className="text-[18px] font-bold text-text-primary tabular-nums leading-tight shrink-0">{fmtEuros(total)}</p>}
      </div>
      <p className="mt-6 text-[13px] text-text-primary leading-relaxed">{f.descripcio}</p>

      {f.evidencia && (
        <blockquote className="mt-8 border-l-2 border-slate-300 pl-10 text-[12px] italic text-text-secondary leading-relaxed">«{f.evidencia}»</blockquote>
      )}

      {(f.imports.length > 0 || f.beneficiaris.length > 0) && (
        <div className="mt-10 grid gap-10 sm:grid-cols-2">
          {f.imports.length > 0 && (
            <Bloc titol="Imports">
              <table className="w-full text-[12px]">
                <tbody className="divide-y divide-border">
                  {f.imports.map((x, i) => (
                    <tr key={i}>
                      <td className="py-3 pr-8 text-text-secondary">{x.concepte ?? "—"}</td>
                      <td className="py-3 text-right font-semibold tabular-nums text-text-primary whitespace-nowrap">{fmtEuros(x.euros)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Bloc>
          )}
          {f.beneficiaris.length > 0 && (
            <Bloc titol="Beneficiaris">
              <ul className="divide-y divide-border text-[12px]">
                {f.beneficiaris.map((b, i) => (
                  <li key={i} className="py-3 flex items-baseline gap-8">
                    <span className="flex-1 min-w-0 text-text-primary">
                      {b.nom}
                      {b.nif && <span className="text-text-tertiary"> · {b.nif}</span>}
                    </span>
                    {b.euros != null && <span className="font-semibold tabular-nums whitespace-nowrap">{fmtEuros(b.euros)}</span>}
                  </li>
                ))}
              </ul>
            </Bloc>
          )}
        </div>
      )}

      <div className="mt-10 flex flex-wrap items-center gap-6">
        <span className="text-[11px] text-text-secondary">Acció recomanada:</span>
        <AccioXip accio={f.accioRecomanada} />
        {f.accionsAlternatives.length > 0 && (
          <span className="text-[11px] text-text-tertiary">o bé {f.accionsAlternatives.map((a) => ACCIO_RECOMANADA_LABEL[a].toLowerCase()).join(", ")}</span>
        )}
        {f.terminiSuggerit && <span className="text-[11px] text-text-secondary">· Termini: {dataCurta(f.terminiSuggerit)}</span>}
      </div>
      {f.propostaText && <TextCopiable className="mt-8" titol="Text proposat" text={f.propostaText} />}
      {f.encaixAmbPrioritatsPartit && (
        <div className="mt-10">
          <Encaix e={f.encaixAmbPrioritatsPartit} />
        </div>
      )}
      <Fonts fonts={f.fonts} className="mt-10" />
    </Targeta>
  );
}

// ─── Preguntes i precs ───────────────────────────────────────────────────────

function Destinatari({ d }: { d: Pregunta["destinatari"] }) {
  const refs = useRefs();
  if (!d) return null;
  const nom = nomRegidor(refs, d.regidorId, d.nom);
  if (!nom && !d.area) return null;
  return (
    <span className="text-[11px] text-text-secondary">
      A: <span className="font-semibold text-text-primary">{nom ?? d.area}</span>
      {nom && d.area ? ` (${d.area})` : ""}
    </span>
  );
}

export function SeccioPreguntes({ items }: { items: Pregunta[] }) {
  const ordenades = ordenarPerPrioritat(items);
  return (
    <Seccio
      id="informe-preguntes"
      titol="Preguntes"
      icon={<MessageCircleQuestion size={14} />}
      n={items.length}
      subtitol="Per al torn de precs i preguntes"
      dreta={<BotoCopiar text={textLlista(ordenades.map((p) => p.text))} label="Copia-les totes" />}
    >
      <ol className="space-y-10">
        {ordenades.map((p, i) => (
          <li key={i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-8">
                <span className="text-[12px] font-bold text-text-tertiary tabular-nums">{i + 1}.</span>
                <PrioritatXip prioritat={p.prioritat} />
                <Xip color={p.tipus === "ESCRITA" ? "violet" : "sky"} size="xs">
                  {TIPUS_PREGUNTA_LABEL[p.tipus]}
                </Xip>
                <Destinatari d={p.destinatari} />
                <PuntRef numero={p.puntNumero} />
                {p.tema && <span className="text-[11px] text-text-tertiary">{p.tema}</span>}
              </div>
              <TextCopiable text={p.text} label="Copia la pregunta" />
              <dl className="mt-8 space-y-4 text-[12px] leading-relaxed">
                {p.objectiu && <Fila t="Objectiu" v={p.objectiu} />}
                {p.respostaEsperada && <Fila t="Resposta previsible" v={p.respostaEsperada} />}
                {p.repregunta && <Fila t="Repregunta" v={p.repregunta} />}
              </dl>
              <Fonts fonts={p.fonts} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

function Fila({ t, v }: { t: string; v: string }) {
  return (
    <div className="sm:flex sm:gap-8">
      <dt className="font-semibold text-text-primary sm:w-[150px] sm:shrink-0">{t}</dt>
      <dd className="text-text-secondary">{v}</dd>
    </div>
  );
}

export function SeccioPrecs({ items }: { items: Prec[] }) {
  const ordenats = ordenarPerPrioritat(items);
  return (
    <Seccio
      id="informe-precs"
      titol="Precs"
      icon={<HandHelping size={14} />}
      n={items.length}
      subtitol="Peticions formals al govern"
      dreta={<BotoCopiar text={textLlista(ordenats.map((p) => p.text))} label="Copia'ls tots" />}
    >
      <ol className="space-y-10">
        {ordenats.map((p, i) => (
          <li key={i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-8">
                <span className="text-[12px] font-bold text-text-tertiary tabular-nums">{i + 1}.</span>
                <PrioritatXip prioritat={p.prioritat} />
                <Destinatari d={p.destinatari} />
                {p.tema && <span className="text-[11px] text-text-tertiary">{p.tema}</span>}
              </div>
              <TextCopiable text={p.text} label="Copia el prec" />
              <dl className="mt-8 space-y-4 text-[12px] leading-relaxed">
                {p.objectiu && <Fila t="Objectiu" v={p.objectiu} />}
                {p.justificacio && <Fila t="Justificació" v={p.justificacio} />}
              </dl>
              <Fonts fonts={p.fonts} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

// ─── Sol·licituds d'informació ───────────────────────────────────────────────

export function SeccioSollicituds({ items }: { items: SollicitudInformacio[] }) {
  return (
    <Seccio id="informe-sollicitudsInformacio" titol="Sol·licituds d'informació" icon={<FileSearch size={14} />} n={items.length} subtitol="Escrits d'accés a expedients, llestos per registrar">
      <div className="space-y-10">
        {ordenarPerPrioritat(items).map((s, i) => (
          <Targeta key={i}>
            <div className="flex flex-wrap items-center gap-6">
              <PrioritatXip prioritat={s.prioritat} />
              {s.destinatari && <span className="text-[11px] text-text-secondary">A: {s.destinatari}</span>}
              {s.terminiResposta && <span className="text-[11px] text-text-secondary">· Termini: {s.terminiResposta}</span>}
            </div>
            <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{s.titol}</h4>
            {s.perQue && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{s.perQue}</p>}
            {(s.expedients.length > 0 || s.documentsDemanats.length > 0) && (
              <div className="mt-8 grid gap-10 sm:grid-cols-2">
                {s.expedients.length > 0 && (
                  <Bloc titol="Expedients">
                    <Vinyetes items={s.expedients} className="!text-[12px]" />
                  </Bloc>
                )}
                {s.documentsDemanats.length > 0 && (
                  <Bloc titol="Documents demanats">
                    <Vinyetes items={s.documentsDemanats} className="!text-[12px]" />
                  </Bloc>
                )}
              </div>
            )}
            <TextCopiable className="mt-10" titol="Escrit" text={s.textSollicitud} label="Copia l'escrit" preformatat />
            {s.baseLegal && <p className="mt-6 text-[11px] text-text-tertiary">Base legal: {s.baseLegal}</p>}
            <Fonts fonts={s.fonts} className="mt-8" />
          </Targeta>
        ))}
      </div>
    </Seccio>
  );
}

// ─── Mocions pròpies ─────────────────────────────────────────────────────────

function textMocio(m: MocioProposta): string {
  return [
    m.titol.toUpperCase(),
    m.exposicioMotius ? `EXPOSICIÓ DE MOTIUS\n\n${m.exposicioMotius}` : null,
    m.acords.length ? `ACORDS\n\n${m.acords.map((a, i) => `${i + 1}. ${a}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function SeccioMocionsPropostes({ items }: { items: MocioProposta[] }) {
  const refs = useRefs();
  return (
    <Seccio id="informe-mocionsPropostes" titol="Mocions que podem presentar" icon={<FilePlus2 size={14} />} n={items.length}>
      <div className="space-y-10">
        {ordenarPerPrioritat(items).map((m, i) => (
          <Targeta key={i}>
            <div className="flex flex-wrap items-center gap-6">
              <PrioritatXip prioritat={m.prioritat} />
              {m.momentRecomanat && <span className="text-[11px] text-text-secondary">Quan: {m.momentRecomanat}</span>}
              <BotoCopiar text={textMocio(m)} label="Copia la moció" className="ml-auto" />
            </div>
            <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{m.titol}</h4>
            {m.oportunitat && (
              <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">
                <span className="font-semibold text-text-primary">Per què ara:</span> {m.oportunitat}
              </p>
            )}
            {m.acords.length > 0 && (
              <Bloc titol="Acords" className="mt-10">
                <ol className="list-decimal pl-20 space-y-3 text-[13px] text-text-primary leading-relaxed">
                  {m.acords.map((a, j) => (
                    <li key={j}>{a}</li>
                  ))}
                </ol>
              </Bloc>
            )}
            {m.exposicioMotius && (
              <Desplegable titol="Exposició de motius" className="mt-10">
                <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{m.exposicioMotius}</p>
              </Desplegable>
            )}
            {m.suportsPossibles.length > 0 && (
              <Bloc titol="Suports possibles" className="mt-10">
                <ul className="space-y-4">
                  {m.suportsPossibles.map((s, j) => (
                    <li key={j} className="flex flex-wrap items-center gap-8 text-[12px]">
                      <GrupMarca grup={s.grupId ? refs.grups.get(s.grupId) : null} nom={s.nom} />
                      {s.probabilitat != null && <span className="text-text-secondary tabular-nums">{percent(s.probabilitat)}</span>}
                      {s.motiu && <span className="basis-full sm:basis-auto text-text-secondary">{s.motiu}</span>}
                    </li>
                  ))}
                </ul>
              </Bloc>
            )}
            {m.rendibilitatComunicativa && <p className="mt-8 text-[12px] text-text-secondary"><span className="font-semibold text-text-primary">Rendiment comunicatiu:</span> {m.rendibilitatComunicativa}</p>}
            {m.encaix && (
              <div className="mt-10">
                <Encaix e={m.encaix} />
              </div>
            )}
            <Fonts fonts={m.fonts} className="mt-8" />
          </Targeta>
        ))}
      </div>
    </Seccio>
  );
}

// ─── Contradiccions del govern ───────────────────────────────────────────────

export function SeccioContradiccions({ items }: { items: ContradiccioGovern[] }) {
  const refs = useRefs();
  const ordenades = [...items].sort((a, b) => b.gravetat - a.gravetat || (b.confianca ?? 0) - (a.confianca ?? 0));
  return (
    <Seccio id="informe-contradiccionsGovern" titol="Contradiccions del govern" icon={<Split size={14} />} n={items.length} subtitol="El que va dir davant del que ha fet">
      <div className="space-y-10">
        {ordenades.map((c, i) => {
          const responsable = nomRegidor(refs, c.responsableId);
          return (
            <Targeta key={i} accent={ACCENT_GRAVETAT[c.gravetat] ?? ACCENT_GRAVETAT[1]}>
              <div className="flex flex-wrap items-center gap-6">
                <GravetatXip gravetat={c.gravetat} />
                <Xip color="orange" size="xs">
                  {TIPUS_CONTRADICCIO_LABEL[c.tipus]}
                </Xip>
                {responsable && <span className="text-[11px] text-text-secondary">Responsable: {responsable}</span>}
                <span className="ml-auto">
                  <BarraConfianca valor={c.confianca} />
                </span>
              </div>
              <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{c.titol}</h4>
              <div className="mt-8 grid gap-8 sm:grid-cols-2">
                <div className="rounded-small border border-border bg-background/60 px-10 py-8">
                  <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-3">Va dir</p>
                  <p className="text-[12px] text-text-primary leading-relaxed">{c.dit.text}</p>
                  <Fonts fonts={c.dit.fonts} className="mt-6" />
                </div>
                <div className="rounded-small border border-orange-200 bg-orange-50/50 px-10 py-8">
                  <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-orange-800 mb-3">Ha fet</p>
                  <p className="text-[12px] text-text-primary leading-relaxed">{c.fet.text}</p>
                  <Fonts fonts={c.fet.fonts} className="mt-6" />
                </div>
              </div>
              {c.explicacio && <p className="mt-8 text-[12px] text-text-secondary leading-relaxed">{c.explicacio}</p>}
              {c.usRecomanat && (
                <p className="mt-6 flex items-center gap-6 text-[11px] text-text-secondary">
                  Ús recomanat: <AccioXip accio={c.usRecomanat} />
                </p>
              )}
            </Targeta>
          );
        })}
      </div>
    </Seccio>
  );
}
