"use client";

/**
 * Seccions principals de l'informe: resum executiu, context polític, punts de
 * l'ordre del dia i mocions dels altres grups.
 */

import Link from "next/link";
import { AlertTriangle, FileText, Flame, Gauge, History, Landmark, ListOrdered, Target, Vote } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  CLASSES_COLOR,
  COLOR_RECOMANACIO_VOT,
  COLOR_SEMAFOR,
  EIX_PRIORITAT_LABEL,
  RECOMANACIO_VOT,
  RECOMANACIO_VOT_LABEL,
  SEMAFOR_LABEL,
  TIPUS_PUNT_ORDRE_LABEL,
  type ComptadorsInforme,
  type ContextPreparacio,
  type MocioAnalisi,
  type PuntPreparacio,
  type ResumExecutiu,
} from "@/lib/municipi-preparacio";
import { BarraConfianca, Bloc, Desplegable, Fonts, GrupMarca, Nivell, Vinyetes, Xip, dataCurta, useRefs } from "../ui";
import {
  AccioXip,
  ArgumentsDosBandes,
  BotoCopiar,
  DadesClau,
  Encaix,
  Esmenes,
  Intervencio,
  PosicionamentPartit,
  PrevisioVots,
  PrioritatXip,
  PuntRef,
  Targeta,
  TextCopiable,
  VotSeparat,
  VotXip,
  textLlista,
} from "./comu";

// ─── Resum executiu ──────────────────────────────────────────────────────────

export function SeccioResum({ r, comptadors }: { r: ResumExecutiu; comptadors: ComptadorsInforme }) {
  const sem = r.semafor;
  const c = sem ? CLASSES_COLOR[COLOR_SEMAFOR[sem.global]] : null;
  const totalVots = RECOMANACIO_VOT.reduce((s, v) => s + comptadors.vots[v], 0);
  const indicadors = [
    { label: "Fiscalització greu", n: comptadors.fiscalitzacioGreu, alerta: true },
    { label: "Riscos alts", n: comptadors.riscosAlts, alerta: true },
    { label: "Posicions inferides", n: comptadors.posicionsInferides, alerta: true },
    { label: "Esmenes", n: comptadors.esmenes },
    { label: "Tasques pendents", n: comptadors.agendaPendent },
  ].filter((x) => x.n > 0);

  return (
    <section id="informe-resumExecutiu" aria-labelledby="informe-resumExecutiu-titol" className="scroll-mt-[120px] rounded-card border border-border bg-surface shadow-card-md overflow-hidden">
      <div className="px-16 sm:px-20 pt-16 pb-14">
        <div className="flex flex-wrap items-center gap-8">
          <h3 id="informe-resumExecutiu-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary mr-auto">
            Resum executiu
          </h3>
          {sem && c && (
            <span className={`inline-flex items-center gap-6 px-10 py-[4px] rounded-pill border text-[12px] font-bold ${c.chip}`}>
              <span className={`w-[10px] h-[10px] rounded-full ${c.dot}`} aria-hidden />
              Semàfor: {SEMAFOR_LABEL[sem.global]}
            </span>
          )}
        </div>
        <p className="mt-10 text-[18px] sm:text-[20px] font-bold text-text-primary leading-snug">{r.titular}</p>
        {sem && (sem.oportunitat || sem.risc || sem.explicacio) && (
          <div className="mt-10 flex flex-wrap items-center gap-x-16 gap-y-6">
            <Nivell valor={sem.oportunitat} label="Oportunitat" to="emerald" />
            <Nivell valor={sem.risc} label="Risc" to="rose" />
            {sem.explicacio && <p className="basis-full text-[12px] text-text-secondary leading-relaxed">{sem.explicacio}</p>}
          </div>
        )}
      </div>

      {totalVots > 0 && (
        <div className="px-16 sm:px-20 py-12 border-t border-border bg-background/50">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Vots recomanats</p>
          <div className="flex h-[10px] rounded-full overflow-hidden bg-slate-100" role="img" aria-label={RECOMANACIO_VOT.filter((v) => comptadors.vots[v]).map((v) => `${comptadors.vots[v]} ${RECOMANACIO_VOT_LABEL[v].toLowerCase()}`).join(", ")}>
            {RECOMANACIO_VOT.filter((v) => comptadors.vots[v]).map((v) => (
              <span key={v} className={CLASSES_COLOR[COLOR_RECOMANACIO_VOT[v]].dot} style={{ width: `${(comptadors.vots[v] / totalVots) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-12 gap-y-4 text-[12px]" aria-hidden>
            {RECOMANACIO_VOT.filter((v) => comptadors.vots[v]).map((v) => (
              <li key={v} className="inline-flex items-center gap-5 text-text-secondary">
                <span className={`w-[8px] h-[8px] rounded-full ${CLASSES_COLOR[COLOR_RECOMANACIO_VOT[v]].dot}`} />
                <span className="font-bold text-text-primary tabular-nums">{comptadors.vots[v]}</span> {RECOMANACIO_VOT_LABEL[v].toLowerCase()}
              </li>
            ))}
          </ul>
          {r.votsResum && <p className="mt-6 text-[12px] text-text-secondary">{r.votsResum}</p>}
        </div>
      )}

      <div className="px-16 sm:px-20 py-14 border-t border-border grid gap-16 lg:grid-cols-2">
        {r.puntsClau.length > 0 && (
          <Bloc titol="Punts clau">
            <Vinyetes items={r.puntsClau} />
          </Bloc>
        )}
        {r.prioritats.length > 0 && (
          <Bloc titol="Prioritats">
            <ol className="space-y-8">
              {r.prioritats.map((pr, i) => (
                <li key={i} className="flex gap-10">
                  <span className="w-[24px] h-[24px] rounded-full bg-brand text-white text-[12px] font-bold flex items-center justify-center shrink-0" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-text-primary leading-snug">{pr.titol}</p>
                    <div className="flex flex-wrap items-center gap-4 mt-3">
                      <AccioXip accio={pr.accio} />
                      <PuntRef numero={pr.puntNumero} />
                    </div>
                    {pr.perque && <p className="text-[12px] text-text-secondary leading-relaxed mt-3">{pr.perque}</p>}
                    <Fonts fonts={pr.fonts} className="mt-4" />
                  </div>
                </li>
              ))}
            </ol>
          </Bloc>
        )}
      </div>

      {indicadors.length > 0 && (
        <dl className="px-16 sm:px-20 py-10 border-t border-border flex flex-wrap gap-x-20 gap-y-6">
          {indicadors.map((x) => (
            <div key={x.label} className="flex items-baseline gap-6">
              <dt className="text-[11px] text-text-secondary order-2">{x.label}</dt>
              <dd className={`text-[16px] font-bold tabular-nums order-1 ${x.alerta ? "text-rose-700" : "text-text-primary"}`}>{x.n}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

// ─── Context ─────────────────────────────────────────────────────────────────

/** Informe en text lliure (Markdown o text pla), tal com l'ha enviat la IA externa. */
export function SeccioTextLliure({ text }: { text: string }) {
  return (
    <Seccio id="informe-textLliure" titol="Informe en text lliure" icon={<FileText size={14} />} subtitol={`${text.length.toLocaleString("ca-ES")} caràcters`}>
      <div className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap break-words">{text}</div>
    </Seccio>
  );
}

export function SeccioContext({ c }: { c: ContextPreparacio }) {
  const refs = useRefs();
  return (
    <Seccio id="informe-context" titol="Context polític" icon={<Landmark size={14} />}>
      <div className="space-y-14">
        {c.momentPolitic && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{c.momentPolitic}</p>}
        {c.correlacioForces && (
          <div className="rounded-small border border-border bg-background/60 px-12 py-10">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-4 flex items-center gap-5">
              <Gauge size={11} aria-hidden /> Correlació de forces
            </p>
            <p className="text-[13px] text-text-primary leading-relaxed">{c.correlacioForces}</p>
          </div>
        )}
        {c.temesCalents.length > 0 && (
          <Bloc titol="Temes calents">
            <ul className="grid gap-8 sm:grid-cols-2">
              {c.temesCalents.map((t, i) => (
                <li key={i} className="rounded-small border border-border px-10 py-8">
                  <div className="flex items-center gap-6">
                    <Flame size={13} className={t.intensitat === 3 ? "text-rose-600" : t.intensitat === 2 ? "text-amber-600" : "text-text-tertiary"} aria-hidden />
                    <p className="flex-1 text-[13px] font-semibold text-text-primary">{t.tema}</p>
                    <Nivell valor={t.intensitat} label="Intensitat" />
                  </div>
                  {t.perque && <p className="text-[12px] text-text-secondary leading-relaxed mt-3">{t.perque}</p>}
                  {t.eixos.length > 0 && (
                    <div className="flex flex-wrap gap-4 mt-4">
                      {t.eixos.map((e) => (
                        <Xip key={e} color="indigo" size="xs">
                          {EIX_PRIORITAT_LABEL[e]}
                        </Xip>
                      ))}
                    </div>
                  )}
                  <Fonts fonts={t.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {c.relacioPlensAnteriors.length > 0 && (
          <Bloc titol="Relació amb plens anteriors">
            <ul className="space-y-8">
              {c.relacioPlensAnteriors.map((r, i) => (
                <li key={i} className="flex gap-10">
                  <History size={14} className="text-text-tertiary shrink-0 mt-2" aria-hidden />
                  <div className="min-w-0">
                    {(r.data || r.pleId) &&
                      (r.pleId ? (
                        <Link href={`${refs.basePath}/plens/${encodeURIComponent(r.pleId)}`} className="text-[11px] font-semibold text-brand hover:underline">
                          {r.data ? `Ple del ${dataCurta(r.data)}` : "Obre el ple"}
                        </Link>
                      ) : (
                        <p className="text-[11px] font-semibold text-text-secondary">Ple del {dataCurta(r.data)}</p>
                      ))}
                    <p className="text-[13px] text-text-primary leading-relaxed">{r.descripcio}</p>
                    <Fonts fonts={r.fonts} className="mt-4" />
                  </div>
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {c.novetats.length > 0 && (
          <Bloc titol="Novetats des de l'últim ple">
            <Vinyetes items={c.novetats} />
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── Punts de l'ordre del dia ────────────────────────────────────────────────

function Presentador({ p }: { p: PuntPreparacio["presentatPer"] | { grupId?: string; nom?: string } | undefined }) {
  const refs = useRefs();
  if (!p) return null;
  const grup = p.grupId ? refs.grups.get(p.grupId) ?? null : null;
  const regidor = "regidorId" in p && p.regidorId ? refs.regidors.get(p.regidorId) : undefined;
  if (!grup && !p.nom && !regidor) return null;
  return (
    <span className="inline-flex items-center gap-6 min-w-0 text-[11px] text-text-secondary">
      <span>Presenta</span>
      {grup ? <GrupMarca grup={grup} className="!text-[11px]" /> : <span className="font-semibold text-text-primary">{p.nom}</span>}
      {regidor && <span>· {regidor.nom}</span>}
      {"esGovern" in p && p.esGovern && !grup?.govern && <span className="text-[9px] font-bold uppercase tracking-wide text-text-tertiary">govern</span>}
    </span>
  );
}

/** Taula compacta de vots de tots els punts i mocions (lectura ràpida) */
function ResumVots({ punts, mocions }: { punts: PuntPreparacio[]; mocions?: MocioAnalisi[] }) {
  const files = [
    ...punts.map((p, i) => ({ clau: `p${i}`, ancora: `punt-${p.numero ?? i + 1}`, num: p.numero ?? String(i + 1), titol: p.titol, vot: p.recomanacioVot, confianca: p.confianca })),
    ...(mocions ?? []).map((m, i) => ({ clau: `m${i}`, ancora: `mocio-${i}`, num: m.puntNumero ?? "M", titol: m.titol, vot: m.recomanacioVot, confianca: m.confianca })),
  ];
  if (files.length < 2) return null;
  return (
    <ul className="rounded-small border border-border divide-y divide-border mb-14">
      {files.map((f) => (
        <li key={f.clau}>
          <a href={`#${f.ancora}`} className="flex items-center gap-10 px-10 min-h-[40px] py-4 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40">
            <span className="w-[28px] shrink-0 text-[12px] font-bold text-text-tertiary tabular-nums text-right">{f.num}</span>
            <span className="flex-1 min-w-0 text-[12px] text-text-primary truncate">{f.titol}</span>
            <span className="hidden sm:inline-flex">
              <BarraConfianca valor={f.confianca} compacte />
            </span>
            <VotXip vot={f.vot} mida="sm" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function SeccioPunts({ punts, mocions }: { punts: PuntPreparacio[]; mocions: MocioAnalisi[] }) {
  return (
    <Seccio id="informe-punts" titol="Ordre del dia" icon={<ListOrdered size={14} />} n={punts.length} subtitol="Què votar a cada punt i per què">
      <ResumVots punts={punts} mocions={mocions} />
      <div className="space-y-14">
        {punts.map((p, i) => (
          <PuntTargeta key={i} p={p} index={i} />
        ))}
      </div>
    </Seccio>
  );
}

function PuntTargeta({ p, index }: { p: PuntPreparacio; index: number }) {
  const refs = useRefs();
  const doc = p.docId ? refs.documents.get(p.docId) : undefined;
  const accent = CLASSES_COLOR[COLOR_RECOMANACIO_VOT[p.recomanacioVot]];
  return (
    <article id={`punt-${p.numero ?? index + 1}`} className="scroll-mt-[120px] rounded-card border border-border bg-surface overflow-hidden">
      <header className={`px-12 sm:px-14 py-12 border-b border-border ${accent.bg}`}>
        <div className="flex flex-col sm:flex-row sm:items-start gap-12">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-6">
              <span className="inline-flex items-center justify-center min-w-[28px] h-[24px] px-6 rounded-small bg-surface border border-border text-[12px] font-bold text-text-primary tabular-nums">
                {p.numero ?? index + 1}
              </span>
              <span className="text-[11px] font-semibold text-text-secondary">{TIPUS_PUNT_ORDRE_LABEL[p.tipus]}</span>
              <PrioritatXip prioritat={p.prioritat} />
              <Presentador p={p.presentatPer} />
            </div>
            <h4 className="mt-6 text-[15px] font-semibold text-text-primary leading-snug break-words">{p.titol}</h4>
            {doc && <p className="text-[11px] text-text-secondary mt-2">Document: {doc.nom}</p>}
          </div>
          <div className="flex sm:flex-col items-center sm:items-end gap-8 shrink-0">
            <VotXip vot={p.recomanacioVot} mida="lg" />
            <BarraConfianca valor={p.confianca} />
          </div>
        </div>
      </header>

      <div className="px-12 sm:px-14 py-12 space-y-14">
        {p.resum && <p className="text-[13px] text-text-primary leading-relaxed">{p.resum}</p>}
        {(p.justificacioVot || p.condicions) && (
          <div className="rounded-small border-l-[3px] border-brand bg-brand-light/40 px-12 py-8">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-3 flex items-center gap-5">
              <Vote size={11} aria-hidden /> Per què aquest vot
            </p>
            {p.justificacioVot && <p className="text-[13px] text-text-primary leading-relaxed">{p.justificacioVot}</p>}
            {p.condicions && (
              <p className="text-[12px] text-text-secondary mt-4">
                <span className="font-semibold text-text-primary">Podria canviar si:</span> {p.condicions}
              </p>
            )}
          </div>
        )}
        <VotSeparat parts={p.votSeparat} />
        {p.posicionamentPartit && <PosicionamentPartit p={p.posicionamentPartit} />}
        <PrevisioVots items={p.previsioVotsAltresGrups} resultat={p.resultatPrevist} />
        <ArgumentsDosBandes aFavor={p.argumentsAFavor} enContra={p.argumentsEnContra} />
        <Esmenes items={p.esmenes} />
        {p.intervencioSuggerida && <Intervencio i={p.intervencioSuggerida} />}
        {p.preguntesAlGovern.length > 0 && (
          <Bloc titol="Preguntes al govern durant el debat" dreta={<BotoCopiar text={textLlista(p.preguntesAlGovern)} label="Copia-les" />}>
            <ol className="space-y-6">
              {p.preguntesAlGovern.map((q, i) => (
                <li key={i} className="flex items-start gap-8 text-[13px] text-text-primary leading-relaxed">
                  <span className="text-text-tertiary font-bold tabular-nums w-[16px] shrink-0">{i + 1}.</span>
                  <span className="flex-1">{q}</span>
                  <BotoCopiar text={q} compacte label="Copia la pregunta" />
                </li>
              ))}
            </ol>
          </Bloc>
        )}
        {p.riscos.length > 0 && (
          <Bloc titol="Riscos en aquest punt">
            <ul className="space-y-4">
              {p.riscos.map((r, i) => (
                <li key={i} className="flex gap-6 text-[12px] text-text-primary leading-relaxed">
                  <AlertTriangle size={12} className="text-amber-600 shrink-0 mt-3" aria-hidden />
                  {r}
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {(p.analisi || p.dadesClau.length > 0 || p.encaix || p.temes.length > 0) && (
          <Desplegable titol="Anàlisi detallada, dades i encaix">
            <div className="space-y-12 pt-4">
              {p.temes.length > 0 && (
                <div className="flex flex-wrap gap-4">
                  {p.temes.map((t) => (
                    <span key={t} className="px-6 rounded-pill bg-surface border border-border text-[11px] text-text-secondary">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {p.analisi && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{p.analisi}</p>}
              <DadesClau items={p.dadesClau} />
              <Encaix e={p.encaix} />
            </div>
          </Desplegable>
        )}
        <Fonts fonts={p.fonts} />
      </div>
    </article>
  );
}

// ─── Mocions ─────────────────────────────────────────────────────────────────

export function SeccioMocions({ mocions }: { mocions: MocioAnalisi[] }) {
  return (
    <Seccio id="informe-mocions" titol="Mocions d'altres grups" icon={<Target size={14} />} n={mocions.length} subtitol="Objectiu real, trampes i com votar-les">
      <div className="space-y-14">
        {mocions.map((m, i) => (
          <MocioTargeta key={i} m={m} index={i} />
        ))}
      </div>
    </Seccio>
  );
}

function MocioTargeta({ m, index }: { m: MocioAnalisi; index: number }) {
  const refs = useRefs();
  const grup = m.grupId ? refs.grups.get(m.grupId) ?? null : null;
  const doc = m.docId ? refs.documents.get(m.docId) : undefined;
  return (
    <Targeta id={`mocio-${index}`} accent={grup?.color ?? "#cbd5e1"} className="!p-0 overflow-hidden">
      <header className="px-12 sm:px-14 py-12 border-b border-border flex flex-col sm:flex-row sm:items-start gap-12">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-6">
            <GrupMarca grup={grup} nom={m.grupNom} />
            <PuntRef numero={m.puntNumero} />
          </div>
          <h4 className="mt-6 text-[15px] font-semibold text-text-primary leading-snug break-words">{m.titol}</h4>
          {doc && <p className="text-[11px] text-text-secondary mt-2">Document: {doc.nom}</p>}
        </div>
        <div className="flex sm:flex-col items-center sm:items-end gap-8 shrink-0">
          <VotXip vot={m.recomanacioVot} mida="lg" />
          <BarraConfianca valor={m.confianca} />
        </div>
      </header>
      <div className="px-12 sm:px-14 py-12 space-y-14">
        {m.resum && <p className="text-[13px] text-text-primary leading-relaxed">{m.resum}</p>}
        {(m.objectiuDeclarat || m.objectiuReal) && (
          <div className="grid gap-10 sm:grid-cols-2">
            {m.objectiuDeclarat && (
              <div className="rounded-small border border-border px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-3">Objectiu declarat</p>
                <p className="text-[12px] text-text-primary leading-relaxed">{m.objectiuDeclarat}</p>
              </div>
            )}
            {m.objectiuReal && (
              <div className="rounded-small border border-violet-200 bg-violet-50/50 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-violet-800 mb-3">Objectiu real</p>
                <p className="text-[12px] text-text-primary leading-relaxed">{m.objectiuReal}</p>
              </div>
            )}
          </div>
        )}
        {m.acordsProposats.length > 0 && (
          <Bloc titol="Acords que proposa">
            <ol className="list-decimal pl-20 space-y-3 text-[12px] text-text-primary leading-relaxed">
              {m.acordsProposats.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ol>
          </Bloc>
        )}
        {m.trampes.length > 0 && (
          <Bloc titol="Trampes polítiques">
            <ul className="space-y-6">
              {m.trampes.map((t, i) => (
                <li key={i} className="rounded-small border border-orange-200 bg-orange-50/60 px-10 py-8">
                  <p className="text-[12px] text-text-primary leading-relaxed flex gap-6">
                    <AlertTriangle size={12} className="text-orange-600 shrink-0 mt-3" aria-hidden />
                    {t.descripcio}
                  </p>
                  {t.comEvitar && (
                    <p className="text-[12px] text-text-secondary mt-4 pl-18">
                      <span className="font-semibold text-text-primary">Com evitar-la:</span> {t.comEvitar}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {m.justificacioVot && (
          <div className="rounded-small border-l-[3px] border-brand bg-brand-light/40 px-12 py-8">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-3">Per què aquest vot</p>
            <p className="text-[13px] text-text-primary leading-relaxed">{m.justificacioVot}</p>
          </div>
        )}
        <VotSeparat parts={m.votSeparat} />
        {m.posicionamentPartit && <PosicionamentPartit p={m.posicionamentPartit} />}
        <PrevisioVots items={m.previsioVotsAltresGrups} />
        <Esmenes items={m.esmenes} />
        {m.explicacioCiutadania && (m.explicacioCiutadania.missatgeCurt || m.explicacioCiutadania.textXarxes || m.explicacioCiutadania.perQueNoEsContradiccio) && (
          <Bloc titol="Com explicar el vot">
            <div className="space-y-6">
              {m.explicacioCiutadania.missatgeCurt && <p className="text-[13px] font-semibold text-text-primary">«{m.explicacioCiutadania.missatgeCurt}»</p>}
              {m.explicacioCiutadania.textXarxes && <TextCopiable titol="Text per a xarxes" text={m.explicacioCiutadania.textXarxes} />}
              {m.explicacioCiutadania.perQueNoEsContradiccio && (
                <p className="text-[12px] text-text-secondary leading-relaxed">
                  <span className="font-semibold text-text-primary">Si sembla incoherent:</span> {m.explicacioCiutadania.perQueNoEsContradiccio}
                </p>
              )}
            </div>
          </Bloc>
        )}
        {m.intervencioSuggerida && <Intervencio i={m.intervencioSuggerida} />}
        <Encaix e={m.encaix} />
        <Fonts fonts={m.fonts} />
      </div>
    </Targeta>
  );
}
