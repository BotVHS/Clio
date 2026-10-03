"use client";

/**
 * Seccions d'estratègia de l'informe: argumentari, compromisos relacionats,
 * promeses incomplertes, aliances de vot, aprofitament de la transversal,
 * comunicació i riscos.
 */

import { AlertTriangle, Ban, Handshake, Layers, Megaphone, MessagesSquare, ShieldAlert, Users2, Clapperboard, Hash } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  APLICACIO_TRANSVERSAL_LABEL,
  CANAL_COMUNICACIO_LABEL,
  COLOR_ESTAT_COMPROMIS,
  COLOR_TIPUS_ALIANCA,
  COLOR_TIPUS_TRANSVERSAL,
  ESTAT_COMPROMIS_LABEL,
  MOMENT_COMUNICACIO,
  MOMENT_COMUNICACIO_LABEL,
  TIPUS_ALIANCA_LABEL,
  TIPUS_RISC_LABEL,
  TIPUS_TRANSVERSAL_LABEL,
  US_PROMESA_LABEL,
  ordenarRiscos,
  type AliancaVot,
  type AprofitamentTransversal,
  type Argumentari,
  type ComunicacioPreparacio,
  type CompromisRelacionat,
  type PromesaIncomplerta,
  type Risc,
} from "@/lib/municipi-preparacio";
import { AvisIncomplerts } from "../CompromisosPanel";
import { BarraConfianca, Bloc, Fonts, GrupMarca, Vinyetes, Xip, dataCurta, useRefs } from "../ui";
import { ACCENT_GRAVETAT, AccioXip, BotoCopiar, DadesClau, GravetatXip, PuntRef, Targeta, TextCopiable } from "./comu";

// ─── Argumentari ─────────────────────────────────────────────────────────────

export function SeccioArgumentari({ items }: { items: Argumentari[] }) {
  const refs = useRefs();
  return (
    <Seccio id="informe-argumentari" titol="Argumentari" icon={<MessagesSquare size={14} />} n={items.length} subtitol="Missatges clau i rèpliques per tema">
      <div className="space-y-10">
        {items.map((a, i) => (
          <Targeta key={i}>
            <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-tertiary">{a.tema}</p>
            <div className="mt-6 flex items-start gap-8">
              <p className="flex-1 text-[15px] font-semibold text-text-primary leading-snug">«{a.missatgeClau}»</p>
              <BotoCopiar text={a.missatgeClau} compacte label="Copia el missatge" />
            </div>
            {a.frases.length > 0 && (
              <Bloc titol="Frases citables" className="mt-10">
                <ul className="space-y-4">
                  {a.frases.map((f, j) => (
                    <li key={j} className="flex items-start gap-6 text-[13px] text-text-primary leading-relaxed">
                      <span className="flex-1">{f}</span>
                      <BotoCopiar text={f} compacte label="Copia la frase" />
                    </li>
                  ))}
                </ul>
              </Bloc>
            )}
            <div className="mt-10">
              <DadesClau items={a.dades} titol="Dades" />
            </div>
            {a.repliques.length > 0 && (
              <Bloc titol="Rèpliques previstes" className="mt-10">
                <ul className="space-y-8">
                  {a.repliques.map((r, j) => {
                    const grup = r.grupId ? refs.grups.get(r.grupId) ?? null : null;
                    return (
                      <li key={j} className="rounded-small border border-border overflow-hidden">
                        <div className="px-10 py-6 bg-background/70 border-b border-border">
                          {grup && <GrupMarca grup={grup} className="!text-[11px] mb-2" />}
                          <p className="text-[12px] text-text-secondary italic leading-relaxed">«{r.argumentPrevist}»</p>
                        </div>
                        <div className="px-10 py-6 flex items-start gap-6">
                          <p className="flex-1 text-[13px] text-text-primary leading-relaxed">{r.resposta}</p>
                          <BotoCopiar text={r.resposta} compacte label="Copia la rèplica" />
                        </div>
                        <Fonts fonts={r.fonts} className="px-10 pb-6" />
                      </li>
                    );
                  })}
                </ul>
              </Bloc>
            )}
            {a.evitar.length > 0 && (
              <div className="mt-10 rounded-small border border-rose-200 bg-rose-50/50 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-4 flex items-center gap-5">
                  <Ban size={11} aria-hidden /> Evitar
                </p>
                <Vinyetes items={a.evitar} className="!text-[12px]" />
              </div>
            )}
            <Fonts fonts={a.fonts} className="mt-8" />
          </Targeta>
        ))}
      </div>
    </Seccio>
  );
}

// ─── Compromisos ─────────────────────────────────────────────────────────────

export function SeccioCompromisosRelacionats({ items }: { items: CompromisRelacionat[] }) {
  const refs = useRefs();
  return (
    <Seccio id="informe-compromisosRelacionats" titol="Compromisos relacionats" icon={<Handshake size={14} />} n={items.length}>
      <ul className="space-y-8">
        {items.map((c, i) => {
          const reg = refs.compromisos.get(c.compromisId);
          const estat = c.estat;
          const grup = c.autorGrupId ? refs.grups.get(c.autorGrupId) ?? null : null;
          return (
            <li key={i}>
              <Targeta>
                <div className="flex flex-wrap items-center gap-6">
                  <span className="text-[12px] font-bold text-text-secondary">{c.numero ?? (reg ? `Compromís #${reg.numero}` : "Compromís")}</span>
                  {estat && (
                    <Xip color={COLOR_ESTAT_COMPROMIS[estat]} size="xs">
                      {ESTAT_COMPROMIS_LABEL[estat]}
                    </Xip>
                  )}
                  {grup && <GrupMarca grup={grup} className="!text-[11px]" />}
                  {c.dataPrevista && <span className="text-[11px] text-text-secondary">Previst: {dataCurta(c.dataPrevista)}</span>}
                  <AccioXip accio={c.accio} />
                </div>
                {(c.text ?? reg?.text) && <p className="mt-6 text-[13px] text-text-primary leading-relaxed">{c.text ?? reg?.text}</p>}
                {c.relacio && (
                  <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">
                    <span className="font-semibold text-text-primary">Relació amb aquest ple:</span> {c.relacio}
                  </p>
                )}
                <Fonts fonts={[{ tipus: "COMPROMIS", id: c.compromisId }, ...c.fonts]} className="mt-8" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

export function SeccioPromeses({ items }: { items: PromesaIncomplerta[] }) {
  return (
    <Seccio id="informe-promesesIncomplertes" titol="Promeses incomplertes" icon={<AlertTriangle size={14} />} n={items.length} to="default">
      <AvisIncomplerts className="mb-12" />
      <ul className="space-y-10">
        {items.map((p, i) => (
          <li key={i}>
            <Targeta accent={p.estat === "INCOMPLERT" ? "#e11d48" : "#f59e0b"}>
              <div className="flex flex-wrap items-center gap-6">
                <span className="text-[12px] font-bold text-text-secondary">{p.numero ?? "Compromís"}</span>
                <Xip color={COLOR_ESTAT_COMPROMIS[p.estat]} size="xs">
                  {ESTAT_COMPROMIS_LABEL[p.estat]}
                </Xip>
                {p.requereixRevisio && (
                  <Xip color="amber" size="xs" icon={<AlertTriangle size={10} aria-hidden />}>
                    Cal revisar-ho abans d&apos;usar-ho
                  </Xip>
                )}
                <span className="ml-auto">
                  <BarraConfianca valor={p.confianca} />
                </span>
              </div>
              <p className="mt-6 text-[13px] text-text-primary leading-relaxed">{p.text}</p>
              <p className="mt-3 text-[11px] text-text-secondary">
                {p.autor && <>Ho va prometre: {p.autor}</>}
                {p.autor && p.dataPrevista && " · "}
                {p.dataPrevista && <>Data prevista: {dataCurta(p.dataPrevista)}</>}
              </p>
              {p.evidencia && (
                <div className="mt-8 rounded-small border border-border bg-background/60 px-10 py-8">
                  <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-3">Evidència de l&apos;incompliment</p>
                  <p className="text-[12px] text-text-primary leading-relaxed">{p.evidencia}</p>
                </div>
              )}
              {p.comAprofitarHo.length > 0 && (
                <Bloc titol="Com aprofitar-ho" className="mt-10">
                  <ul className="space-y-6">
                    {p.comAprofitarHo.map((u, j) => (
                      <li key={j}>
                        <TextCopiable titol={US_PROMESA_LABEL[u.us]} text={u.proposta} />
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              <Fonts fonts={[{ tipus: "COMPROMIS", id: p.compromisId }, ...p.fonts]} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── Aliances ────────────────────────────────────────────────────────────────

export function SeccioAliances({ items }: { items: AliancaVot[] }) {
  const refs = useRefs();
  return (
    <Seccio id="informe-aliancesVot" titol="Aliances de vot" icon={<Users2 size={14} />} n={items.length}>
      <ul className="grid gap-10 md:grid-cols-2">
        {items.map((a, i) => {
          const grup = a.grupId ? refs.grups.get(a.grupId) ?? null : null;
          return (
            <li key={i}>
              <Targeta accent={grup?.color ?? "#cbd5e1"} className="h-full">
                <div className="flex flex-wrap items-center gap-6">
                  <GrupMarca grup={grup} nom={a.nom} />
                  <Xip color={COLOR_TIPUS_ALIANCA[a.tipus]} size="xs">
                    {TIPUS_ALIANCA_LABEL[a.tipus]}
                  </Xip>
                </div>
                {a.punts.length > 0 && (
                  <div className="mt-6 flex flex-wrap items-center gap-4">
                    <span className="text-[11px] text-text-secondary">Coincidim als punts</span>
                    {a.punts.map((n) => (
                      <PuntRef key={n} numero={n} />
                    ))}
                  </div>
                )}
                {a.descripcio && <p className="mt-6 text-[12px] text-text-primary leading-relaxed">{a.descripcio}</p>}
                {a.comAprofitarHo && (
                  <p className="mt-4 text-[12px] text-text-secondary">
                    <span className="font-semibold text-text-primary">Com aprofitar-ho:</span> {a.comAprofitarHo}
                  </p>
                )}
                {a.risc && (
                  <p className="mt-4 text-[12px] text-rose-800">
                    <span className="font-semibold">Cost polític:</span> {a.risc}
                  </p>
                )}
                <Fonts fonts={a.fonts} className="mt-6" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── Transversal ─────────────────────────────────────────────────────────────

export function SeccioTransversal({ items }: { items: AprofitamentTransversal[] }) {
  const aRevisar = items.filter((t) => t.caldriaRevalidar || !t.vigent).length;
  return (
    <Seccio
      id="informe-aprofitamentTransversal"
      titol="Aprofitament de la transversal"
      icon={<Layers size={14} />}
      n={items.length}
      subtitol={aRevisar ? `${aRevisar} ${aRevisar === 1 ? "element cal revalidar-lo" : "elements cal revalidar-los"} abans d'usar-los` : "Elements de l'anàlisi transversal útils per a aquest ple"}
    >
      <ul className="space-y-10">
        {items.map((t, i) => (
          <li key={i}>
            <Targeta className={!t.vigent ? "opacity-80" : ""}>
              <div className="flex flex-wrap items-center gap-6">
                <Xip color={COLOR_TIPUS_TRANSVERSAL[t.tipus]} size="xs">
                  {TIPUS_TRANSVERSAL_LABEL[t.tipus]}
                </Xip>
                {t.aplicacio && <span className="text-[11px] text-text-secondary">→ {APLICACIO_TRANSVERSAL_LABEL[t.aplicacio]}</span>}
                <PuntRef numero={t.puntNumero} />
                {!t.vigent && (
                  <Xip color="rose" size="xs">
                    Ja no vigent
                  </Xip>
                )}
                {t.caldriaRevalidar && (
                  <Xip color="amber" size="xs" icon={<AlertTriangle size={10} aria-hidden />}>
                    Cal revalidar
                  </Xip>
                )}
                <span className="ml-auto">
                  <BarraConfianca valor={t.confianca} />
                </span>
              </div>
              <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{t.titol}</h4>
              {t.descripcio && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{t.descripcio}</p>}
              <div className="mt-8 rounded-small border-l-[3px] border-indigo-400 bg-indigo-50/50 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-indigo-800 mb-3">Com aplicar-ho en aquest ple</p>
                <p className="text-[13px] text-text-primary leading-relaxed">{t.comAplicarHo}</p>
              </div>
              {(t.motiuRevalidacio || t.dataTall) && (
                <p className="mt-6 text-[11px] text-amber-900">
                  {t.motiuRevalidacio}
                  {t.motiuRevalidacio && t.dataTall ? " · " : ""}
                  {t.dataTall && <>Dades fins al {dataCurta(t.dataTall)}</>}
                </p>
              )}
              <Fonts fonts={t.fonts} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── Comunicació ─────────────────────────────────────────────────────────────

export function SeccioComunicacio({ c }: { c: ComunicacioPreparacio }) {
  const perMoment = MOMENT_COMUNICACIO.map((m) => ({ m, items: c.publicacions.filter((p) => p.moment === m) })).filter((x) => x.items.length);
  const nota = c.notaPremsa;
  const textNota = nota ? [nota.titular, nota.subtitol, nota.cos, ...nota.cites.map((q) => `«${q}»`)].filter(Boolean).join("\n\n") : "";
  return (
    <Seccio id="informe-comunicacio" titol="Comunicació" icon={<Megaphone size={14} />} n={c.publicacions.length}>
      <div className="space-y-14">
        {c.missatgeCentral && (
          <div className="rounded-small bg-slate-800 text-white px-14 py-12 flex items-start gap-8">
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-white/60 mb-3">Missatge central</p>
              <p className="text-[16px] font-semibold leading-snug">{c.missatgeCentral}</p>
            </div>
            <BotoCopiar text={c.missatgeCentral} compacte label="Copia el missatge" className="!bg-white/10 !border-white/20 !text-white" />
          </div>
        )}
        {perMoment.map(({ m, items }) => (
          <Bloc key={m} titol={MOMENT_COMUNICACIO_LABEL[m]}>
            <ul className="grid gap-8 md:grid-cols-2">
              {items.map((p, i) => {
                const llarg = p.canal === "X" && p.text.length > 280;
                return (
                  <li key={i} className="rounded-small border border-border bg-surface flex flex-col">
                    <div className="flex items-center gap-6 px-10 py-6 border-b border-border">
                      <span className="text-[12px] font-semibold text-text-primary">{CANAL_COMUNICACIO_LABEL[p.canal]}</span>
                      <PuntRef numero={p.puntNumero} />
                      <span className={`ml-auto text-[10px] tabular-nums ${llarg ? "text-rose-700 font-bold" : "text-text-tertiary"}`} title={llarg ? "Supera els 280 caràcters d'X" : undefined}>
                        {p.text.length}
                        {p.canal === "X" ? "/280" : ""}
                      </span>
                      <BotoCopiar text={p.text} compacte label="Copia la publicació" />
                    </div>
                    <p className="px-10 py-8 text-[13px] text-text-primary leading-relaxed whitespace-pre-line flex-1">{p.text}</p>
                    {p.suggerimentVisual && (
                      <p className="px-10 pb-8 text-[11px] text-text-secondary flex gap-4">
                        <Clapperboard size={11} className="shrink-0 mt-2" aria-hidden /> {p.suggerimentVisual}
                      </p>
                    )}
                    <Fonts fonts={p.fonts} className="px-10 pb-8" />
                  </li>
                );
              })}
            </ul>
          </Bloc>
        ))}
        {c.titularsPremsa.length > 0 && (
          <Bloc titol="Titulars per a la premsa">
            <ul className="space-y-4">
              {c.titularsPremsa.map((t, i) => (
                <li key={i} className="flex items-start gap-6 text-[13px] font-semibold text-text-primary leading-snug">
                  <span className="flex-1">{t}</span>
                  <BotoCopiar text={t} compacte label="Copia el titular" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {nota && (
          <Bloc titol="Nota de premsa" dreta={<BotoCopiar text={textNota} label="Copia la nota" />}>
            <article className="rounded-small border border-border px-14 py-12">
              <h4 className="text-[16px] font-bold text-text-primary leading-snug">{nota.titular}</h4>
              {nota.subtitol && <p className="mt-4 text-[13px] text-text-secondary leading-snug">{nota.subtitol}</p>}
              {nota.cos && <p className="mt-10 text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{nota.cos}</p>}
              {nota.cites.map((q, i) => (
                <blockquote key={i} className="mt-8 border-l-2 border-brand pl-10 text-[13px] italic text-text-primary">
                  «{q}»
                </blockquote>
              ))}
            </article>
          </Bloc>
        )}
        {c.momentsRetallar.length > 0 && (
          <Bloc titol="Moments per retallar en vídeo">
            <ul className="space-y-6">
              {c.momentsRetallar.map((m, i) => (
                <li key={i} className="flex gap-8 text-[12px] leading-relaxed">
                  <Clapperboard size={13} className="text-text-tertiary shrink-0 mt-2" aria-hidden />
                  <span className="min-w-0">
                    <span className="text-text-primary">{m.descripcio}</span> <PuntRef numero={m.puntNumero} />
                    {m.perque && <span className="block text-text-secondary">{m.perque}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {c.hashtags.length > 0 && (
          <div className="flex flex-wrap items-center gap-6">
            <Hash size={13} className="text-text-tertiary" aria-hidden />
            {c.hashtags.map((h) => (
              <span key={h} className="text-[12px] font-semibold text-brand">
                {h.startsWith("#") ? h : `#${h}`}
              </span>
            ))}
            <BotoCopiar text={c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")} label="Copia" />
          </div>
        )}
      </div>
    </Seccio>
  );
}

// ─── Riscos ──────────────────────────────────────────────────────────────────

export function SeccioRiscos({ items }: { items: Risc[] }) {
  return (
    <Seccio id="informe-riscos" titol="Riscos i vulnerabilitats" icon={<ShieldAlert size={14} />} n={items.length} subtitol="Ordenats per gravetat i probabilitat">
      <ul className="space-y-10">
        {ordenarRiscos(items).map((r, i) => (
          <li key={i}>
            <Targeta accent={ACCENT_GRAVETAT[r.gravetat] ?? ACCENT_GRAVETAT[1]}>
              <div className="flex flex-wrap items-center gap-6">
                <GravetatXip gravetat={r.gravetat} />
                <Xip color="slate" size="xs">
                  {TIPUS_RISC_LABEL[r.tipus]}
                </Xip>
                <PuntRef numero={r.puntNumero} />
                <span className="ml-auto">
                  <BarraConfianca valor={r.probabilitat} label="Probabilitat" />
                </span>
              </div>
              <h4 className="mt-6 text-[14px] font-semibold text-text-primary leading-snug">{r.titol}</h4>
              {r.descripcio && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{r.descripcio}</p>}
              {r.comNeutralitzar && (
                <p className="mt-6 text-[12px] text-text-primary leading-relaxed">
                  <span className="font-semibold">Com neutralitzar-ho:</span> {r.comNeutralitzar}
                </p>
              )}
              {r.respostaPreparada && <TextCopiable className="mt-8" titol="Resposta preparada" text={r.respostaPreparada} label="Copia la resposta" />}
              <Fonts fonts={r.fonts} className="mt-8" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}
