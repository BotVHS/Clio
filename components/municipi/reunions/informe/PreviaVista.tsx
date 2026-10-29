"use client";

/**
 * Informe de l'ANÀLISI PRÈVIA d'una reunió: índex fixat i seccions segons
 * SECCIONS_PREVIA (resum, objectius, context, punts a tractar, preguntes per
 * tema o destinatari, «què han dit abans» de cada interlocutor, estratègia i
 * guió, argumentari, punts de pressió, matriu de riscos, checklist i fonts).
 * Component de presentació pur: no fa cap petició.
 */

import { useMemo, useState } from "react";
import {
  AlertOctagon,
  BookOpen,
  CheckSquare,
  ClipboardList,
  Compass,
  Crosshair,
  ExternalLink,
  FileSearch,
  HelpCircle,
  Library,
  MessagesSquare,
  Route,
  ShieldAlert,
  Square,
  Target,
} from "lucide-react";
import {
  ACTITUD_PREVISTA_LABEL,
  PALANCA_LABEL,
  POSTURA_LABEL,
  ROL_NOSTRE_LABEL,
  SECCIONS_PREVIA,
  TIPUS_PREGUNTA_REUNIO_LABEL,
  TIPUS_RISC_REUNIO_LABEL,
  type ACTITUD_PREVISTA,
  type AnalisiPrevia,
  type POSTURA,
  type QuiReunio,
  type TIPUS_OBJECTIU,
} from "@/lib/municipi-reunions-ia";
import type { GrupParlants, ParticipantReunio } from "@/lib/municipi-reunions";
import type { RefFontReunio } from "@/lib/municipi-reunions-ia";
import { COLOR_SEMAFOR, SEMAFOR_LABEL, CLASSES_COLOR, type ColorUI, type Prioritat } from "@/lib/municipi-preparacio";
import { Bloc, Nivell, Segmentat, Vinyetes, Xip } from "@/components/municipi/preparacio/ui";
import { ACCENT_GRAVETAT, BotoCopiar, Targeta } from "@/components/municipi/preparacio/informe/comu";
import { Linia } from "@/components/municipi/conclusions/informe/comu";
import {
  AvatarParticipant,
  AvisosValidacio,
  BlocXip,
  COLOR_POSTURA,
  Caixa,
  ETIQUETA,
  FontsLlista,
  InformeReunioProvider,
  QuiXip,
  Seccio,
  SeccioNav,
  TerminiText,
  fmtDataReunio,
  plural,
  resolQui,
  useCtxInformeReunio,
  type EntradaIndex,
} from "./comu";

const PREFIX = "prev-";
const idS = (clau: (typeof SECCIONS_PREVIA)[number]["clau"]) => `${PREFIX}${clau}`;

type Previa = AnalisiPrevia;
type Tema = Previa["temes"][number];
type Pregunta = Tema["preguntes"][number];
type Interlocutor = Previa["interlocutors"][number];

// ─── Etiquetes locals ────────────────────────────────────────────────────────

/** Prioritat d'un objectiu en llenguatge de reunió */
const PRIORITAT_OBJECTIU: Record<Prioritat, { label: string; color: ColorUI }> = {
  ALTA: { label: "Imprescindible", color: "rose" },
  MITJANA: { label: "Desitjable", color: "amber" },
  BAIXA: { label: "Si surt, bé", color: "slate" },
};
const PRIORITAT_LABEL: Record<Prioritat, string> = { ALTA: "Prioritat alta", MITJANA: "Prioritat mitjana", BAIXA: "Prioritat baixa" };
const COLOR_PRIORITAT: Record<Prioritat, ColorUI> = { ALTA: "rose", MITJANA: "amber", BAIXA: "slate" };
const ACCENT_PRIORITAT: Record<Prioritat, string> = { ALTA: "#e11d48", MITJANA: "#f59e0b", BAIXA: "#94a3b8" };

const TIPUS_OBJECTIU_LABEL: Record<(typeof TIPUS_OBJECTIU)[number], string> = {
  INFORMACIO: "Informació",
  DOCUMENTACIO: "Documentació",
  COMPROMIS: "Compromís",
  CONCESSIO: "Concessió",
  POSICIONAMENT: "Posicionament",
  RELACIO: "Relació",
  VERIFICACIO: "Verificació",
  ALTRE: "Altres",
};


const COLOR_ACTITUD: Record<(typeof ACTITUD_PREVISTA)[number], ColorUI> = {
  COOPERATIVA: "emerald",
  NEUTRA: "slate",
  DEFENSIVA: "amber",
  EVASIVA: "orange",
  HOSTIL: "rose",
  DESCONEGUDA: "slate",
};

const INFLUENCIA_LABEL = { ALTA: "Influència alta", MITJANA: "Influència mitjana", BAIXA: "Influència baixa" } as const;

// ─── Vista ───────────────────────────────────────────────────────────────────

export function PreviaVista({
  previa,
  participants,
  grups,
  avisos,
  hrefFont,
}: {
  previa: AnalisiPrevia;
  participants: ParticipantReunio[];
  grups: GrupParlants[];
  avisos?: Array<{ missatge: string }>;
  /** Enllaç d'una font (moment d'un ple, decret, fitxa del regidor...). Opcional. */
  hrefFont?: (f: RefFontReunio) => string | null;
  onSeekPle?: never;
}) {
  const p = previa;
  const nPreguntes = p.temes.reduce((s, t) => s + t.preguntes.length, 0);
  const temesOrdenats = useMemo(() => ordenaTemes(p), [p]);

  const presencia: Record<(typeof SECCIONS_PREVIA)[number]["clau"], number | boolean> = {
    resum: !!p.resumExecutiu,
    objectius: p.objectius.length,
    context: !!p.context && teContext(p.context),
    temes: p.temes.length,
    preguntes: nPreguntes,
    interlocutors: p.interlocutors.length,
    estrategia: !!p.estrategia,
    argumentari: p.argumentari.length,
    pressio: p.puntsPressio.length,
    riscos: p.riscos.length,
    checklist: p.checklist.length || !!p.guiaPresaNotes || p.seguimentPrevist.length > 0,
    limitacions: p.limitacions.length || p.fontsConsultades.length,
  };
  const seccions: EntradaIndex[] = SECCIONS_PREVIA.filter((s) => presencia[s.clau]).map((s) => ({
    clau: s.clau,
    label: s.label,
    n: typeof presencia[s.clau] === "number" && s.clau !== "limitacions" ? (presencia[s.clau] as number) : undefined,
    alerta: s.clau === "riscos" && p.riscos.some((r) => r.probabilitat * r.impacte >= 6),
  }));

  return (
    <InformeReunioProvider participants={participants} grups={grups} hrefFont={hrefFont}>
      <div className="space-y-14">
        <AvisosValidacio avisos={avisos} />
        {seccions.length === 0 ? (
          <p className="rounded-card border border-border bg-surface px-16 py-20 text-[13px] text-text-secondary">Aquesta versió de l&apos;anàlisi prèvia és buida.</p>
        ) : (
          <SeccioNav seccions={seccions} prefix={PREFIX} label="Seccions de l'anàlisi prèvia">
            {p.resumExecutiu && <SeccioResum r={p.resumExecutiu} />}
            {p.objectius.length > 0 && <SeccioObjectius items={p.objectius} />}
            {presencia.context && p.context && <SeccioContext c={p.context} />}
            {p.temes.length > 0 && <SeccioTemes temes={temesOrdenats} />}
            {nPreguntes > 0 && <SeccioPreguntes temes={temesOrdenats} total={nPreguntes} />}
            {p.interlocutors.length > 0 && <SeccioInterlocutors items={p.interlocutors} />}
            {p.estrategia && <SeccioEstrategia e={p.estrategia} temes={p.temes} />}
            {p.argumentari.length > 0 && <SeccioArgumentari items={p.argumentari} temes={p.temes} />}
            {p.puntsPressio.length > 0 && <SeccioPressio items={p.puntsPressio} />}
            {p.riscos.length > 0 && <SeccioRiscos items={p.riscos} />}
            {presencia.checklist && <SeccioChecklist p={p} />}
            {presencia.limitacions && <SeccioLimitacions limitacions={p.limitacions} fonts={p.fontsConsultades} />}
          </SeccioNav>
        )}
      </div>
    </InformeReunioProvider>
  );
}

function teContext(c: NonNullable<Previa["context"]>): boolean {
  return !!(c.deQueVa || c.perQueAra || c.antecedents.length || c.calendari.length || c.dadesClau.length || c.marcNormatiu.length);
}

/** Temes en l'ordre recomanat per l'estratègia (la resta, al final) */
function ordenaTemes(p: Previa): Tema[] {
  const ordre = p.estrategia?.ordreTemes ?? [];
  if (!ordre.length) return p.temes;
  const pos = (t: Tema) => {
    const i = t.temaId ? ordre.indexOf(t.temaId) : -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...p.temes].map((t, i) => ({ t, i })).sort((a, b) => pos(a.t) - pos(b.t) || a.i - b.i).map((x) => x.t);
}

function titolTema(temes: Tema[], temaId: string | undefined): string | null {
  if (!temaId) return null;
  return temes.find((t) => t.temaId === temaId)?.titol ?? null;
}

// ─── 1. Resum ────────────────────────────────────────────────────────────────

function SeccioResum({ r }: { r: NonNullable<Previa["resumExecutiu"]> }) {
  const sem = CLASSES_COLOR[COLOR_SEMAFOR[r.expectativa]];
  return (
    <section id={idS("resum")} aria-labelledby={`${idS("resum")}-titol`} className="scroll-mt-[120px] rounded-card border border-border bg-surface shadow-card-md overflow-hidden">
      <div className="px-16 sm:px-20 pt-16 pb-14">
        <div className="flex flex-wrap items-center gap-8">
          <h3 id={`${idS("resum")}-titol`} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary mr-auto">
            Resum
          </h3>
          <span className={`inline-flex items-center gap-5 px-8 py-[2px] rounded-pill border text-[11px] font-bold ${sem.chip}`} title="Probabilitat d'obtenir el que volem">
            <span className={`w-[8px] h-[8px] rounded-full ${sem.dot}`} aria-hidden />
            Expectativa: {SEMAFOR_LABEL[r.expectativa].toLowerCase()}
          </span>
        </div>
        <p className="mt-8 text-[17px] sm:text-[18px] font-bold text-text-primary leading-snug">{r.titular}</p>
        {r.objectiuPrincipal && <p className="mt-6 text-[15px] font-semibold text-text-primary leading-snug">{r.objectiuPrincipal}</p>}
        {r.situacio && <p className="mt-8 text-[13px] text-text-secondary leading-relaxed">{r.situacio}</p>}
      </div>
      {r.claus.length > 0 && (
        <div className="px-16 sm:px-20 py-14 border-t border-border">
          <p className={`${ETIQUETA} mb-8`}>Claus</p>
          <ol className="space-y-8">
            {r.claus.map((c, i) => (
              <li key={i} className="flex items-start gap-10 text-[13px] text-text-primary leading-relaxed">
                <span className="w-[22px] h-[22px] rounded-full bg-brand-light text-brand text-[11px] font-bold flex items-center justify-center shrink-0" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0">{c}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {(r.resultatIdeal || r.resultatMinimAcceptable) && (
        <div className="px-16 sm:px-20 py-14 border-t border-border grid gap-8 sm:grid-cols-2">
          {r.resultatIdeal && (
            <Caixa titol="Sortirem satisfets si…" to="emerald">
              <p className="text-[13px] text-text-primary leading-relaxed">{r.resultatIdeal}</p>
            </Caixa>
          )}
          {r.resultatMinimAcceptable && (
            <Caixa titol="Com a mínim" to="amber">
              <p className="text-[13px] text-text-primary leading-relaxed">{r.resultatMinimAcceptable}</p>
            </Caixa>
          )}
        </div>
      )}
    </section>
  );
}

// ─── 2. Objectius ────────────────────────────────────────────────────────────

function PrioritatObjectiuXip({ prioritat }: { prioritat: Prioritat }) {
  const x = PRIORITAT_OBJECTIU[prioritat];
  return (
    <Xip color={x.color} size="xs">
      {x.label}
    </Xip>
  );
}

function SeccioObjectius({ items }: { items: Previa["objectius"] }) {
  return (
    <Seccio id={idS("objectius")} titol="Objectius" icon={<Target size={14} />} n={items.length} subtitol="Què volem treure de la reunió i com sabrem si ho hem aconseguit">
      {/* Escriptori: taula */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <caption className="sr-only">Objectius de la reunió</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className={`${ETIQUETA} py-6 pr-10 w-[36px]`}>
                Id
              </th>
              <th scope="col" className={`${ETIQUETA} py-6 pr-10`}>
                Objectiu
              </th>
              <th scope="col" className={`${ETIQUETA} py-6 pr-10 w-[120px]`}>
                Prioritat
              </th>
              <th scope="col" className={`${ETIQUETA} py-6 w-[34%]`}>
                Criteri d&apos;èxit
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((o) => (
              <tr key={o.id} className="border-b border-border last:border-0 align-top">
                <td className="py-8 pr-10 text-[11px] font-bold text-text-secondary tabular-nums">{o.id}</td>
                <td className="py-8 pr-10">
                  <p className="text-[13px] font-semibold text-text-primary leading-snug">{o.titol}</p>
                  {o.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{o.descripcio}</p>}
                  <p className="text-[11px] text-text-secondary mt-3">{TIPUS_OBJECTIU_LABEL[o.tipus]}</p>
                </td>
                <td className="py-8 pr-10">
                  <PrioritatObjectiuXip prioritat={o.prioritat} />
                </td>
                <td className="py-8 text-[12px] text-text-primary leading-relaxed">{o.comMesurar ?? <span className="text-text-secondary italic">Sense criteri</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Mòbil: targetes */}
      <ul className="md:hidden space-y-8">
        {items.map((o) => (
          <li key={o.id}>
            <Targeta accent={ACCENT_PRIORITAT[o.prioritat]}>
              <div className="flex flex-wrap items-center gap-6 mb-4">
                <span className="text-[11px] font-bold text-text-secondary tabular-nums">{o.id}</span>
                <PrioritatObjectiuXip prioritat={o.prioritat} />
                <span className="text-[11px] text-text-secondary">{TIPUS_OBJECTIU_LABEL[o.tipus]}</span>
              </div>
              <p className="text-[13px] font-semibold text-text-primary leading-snug">{o.titol}</p>
              {o.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed mt-3">{o.descripcio}</p>}
              <Linia etiqueta="Criteri d'èxit" className="mt-6">
                {o.comMesurar}
              </Linia>
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── 3. Context ──────────────────────────────────────────────────────────────

function SeccioContext({ c }: { c: NonNullable<Previa["context"]> }) {
  return (
    <Seccio id={idS("context")} titol="Context" icon={<BookOpen size={14} />}>
      <div className="space-y-14">
        {(c.deQueVa || c.perQueAra) && (
          <div className="space-y-8">
            {c.deQueVa && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{c.deQueVa}</p>}
            {c.perQueAra && (
              <p className="text-[13px] text-text-primary leading-relaxed">
                <span className="font-semibold">Per què ara:</span> {c.perQueAra}
              </p>
            )}
          </div>
        )}
        {c.dadesClau.length > 0 && (
          <Bloc titol="Dades clau">
            <ul className="grid gap-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {c.dadesClau.map((d, i) => (
                <li key={i} className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                  <p className="text-[11px] text-text-secondary leading-snug">{d.etiqueta}</p>
                  <p className="text-[16px] font-bold text-text-primary tabular-nums leading-tight mt-2 break-words">{d.valor}</p>
                  {d.context && <p className="text-[11px] text-text-secondary leading-snug mt-3">{d.context}</p>}
                  <FontsLlista fonts={d.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {c.antecedents.length > 0 && (
          <Bloc titol="Antecedents">
            <ol className="relative border-l-2 border-border ml-4 space-y-10">
              {c.antecedents.map((a, i) => (
                <li key={i} className="relative pl-14">
                  <span className="absolute -left-[6px] top-[5px] w-[10px] h-[10px] rounded-full bg-surface border-2 border-slate-300" aria-hidden />
                  {a.data && <p className="text-[11px] font-semibold text-text-secondary">{fmtDataReunio(a.data)}</p>}
                  <p className="text-[13px] text-text-primary leading-relaxed">{a.text}</p>
                  <FontsLlista fonts={a.fonts} className="mt-4" />
                </li>
              ))}
            </ol>
          </Bloc>
        )}
        {c.calendari.length > 0 && (
          <Bloc titol="Calendari i terminis">
            <ul className="divide-y divide-border rounded-small border border-border">
              {c.calendari.map((x, i) => (
                <li key={i} className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-12 px-10 py-8">
                  <span className="sm:w-[130px] shrink-0">
                    <TerminiText termini={x.data} />
                  </span>
                  <span className="min-w-0">
                    <span className="text-[13px] font-semibold text-text-primary">{x.fet}</span>
                    {x.rellevancia && <span className="block text-[12px] text-text-secondary leading-snug mt-1">{x.rellevancia}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {c.marcNormatiu.length > 0 && (
          <Bloc titol="Marc normatiu">
            <Vinyetes items={c.marcNormatiu} className="!text-[12px]" />
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── 4. Punts a tractar ──────────────────────────────────────────────────────

function PosturaXip({ postura }: { postura: (typeof POSTURA)[number] | undefined }) {
  if (!postura) return null;
  return (
    <Xip color={COLOR_POSTURA[postura]} size="xs">
      {POSTURA_LABEL[postura]}
    </Xip>
  );
}

function SeccioTemes({ temes }: { temes: Tema[] }) {
  return (
    <Seccio id={idS("temes")} titol="Punts a tractar" icon={<ClipboardList size={14} />} n={temes.length} subtitol="En l'ordre recomanat per l'estratègia">
      <ol className="space-y-10">
        {temes.map((t, i) => (
          <li key={t.temaId ?? i}>
            <Targeta accent={ACCENT_PRIORITAT[t.prioritat]} id={t.temaId ? `${PREFIX}tema-${t.temaId}` : undefined}>
              <div className="flex flex-wrap items-start gap-6 mb-6">
                <h4 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto min-w-0">
                  <span className="text-text-secondary tabular-nums mr-6">{i + 1}.</span>
                  {t.titol}
                </h4>
                <Xip color={COLOR_PRIORITAT[t.prioritat]} size="xs">
                  {PRIORITAT_LABEL[t.prioritat]}
                </Xip>
                {t.preguntes.length > 0 && (
                  <a
                    href={`#${idS("preguntes")}`}
                    className="inline-flex items-center gap-3 min-h-[20px] px-6 rounded-pill border border-border bg-background text-[10px] font-bold text-text-secondary hover:text-brand hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                  >
                    {plural(t.preguntes.length, "pregunta", "preguntes")}
                  </a>
                )}
              </div>
              {t.situacio && <p className="text-[13px] text-text-secondary leading-relaxed">{t.situacio}</p>}
              {(t.queSabem.length > 0 || t.queNoSabem.length > 0) && (
                <div className="grid gap-8 sm:grid-cols-2 mt-10">
                  {t.queSabem.length > 0 && (
                    <div className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                      <p className={`${ETIQUETA} mb-4`}>Què sabem</p>
                      <Vinyetes items={t.queSabem} className="!text-[12px]" />
                    </div>
                  )}
                  {t.queNoSabem.length > 0 && (
                    <div className="rounded-small border border-sky-200 bg-sky-50/50 px-10 py-8 min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-sky-800 mb-4">Què volem saber</p>
                      <Vinyetes items={t.queNoSabem} className="!text-[12px]" marcador="?" />
                    </div>
                  )}
                </div>
              )}
              {t.posicioNostra && (
                <div className="mt-10 rounded-small border border-brand/15 bg-brand-light/50 px-10 py-8">
                  <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-3">La nostra posició</p>
                  <p className="text-[13px] text-text-primary leading-relaxed">{t.posicioNostra}</p>
                </div>
              )}
              {t.posicioPrevistaInterlocutors.length > 0 && (
                <Bloc titol="Posició prevista dels interlocutors" className="mt-10">
                  <ul className="space-y-6">
                    {t.posicioPrevistaInterlocutors.map((x, j) => (
                      <li key={j} className="rounded-small border border-border px-10 py-8 min-w-0">
                        <div className="flex flex-wrap items-center gap-6 mb-3">
                          <QuiXip qui={x.qui} className="mr-auto" />
                          <PosturaXip postura={x.postura} />
                        </div>
                        <p className="text-[12px] text-text-primary leading-relaxed">{x.text}</p>
                        <FontsLlista fonts={x.fonts} className="mt-4" />
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              {(t.puntsPressio.length > 0 || t.documentsADemanar.length > 0) && (
                <div className="grid gap-10 sm:grid-cols-2 mt-10">
                  {t.puntsPressio.length > 0 && (
                    <Bloc titol="Punts de pressió">
                      <Vinyetes items={t.puntsPressio} className="!text-[12px]" />
                    </Bloc>
                  )}
                  {t.documentsADemanar.length > 0 && (
                    <Bloc titol="Documents a demanar">
                      <Vinyetes items={t.documentsADemanar} className="!text-[12px]" marcador="▸" />
                    </Bloc>
                  )}
                </div>
              )}
              <FontsLlista fonts={t.fonts} className="mt-10" />
            </Targeta>
          </li>
        ))}
      </ol>
    </Seccio>
  );
}

// ─── 5. Preguntes ────────────────────────────────────────────────────────────

type Agrupacio = "tema" | "destinatari";

function SeccioPreguntes({ temes, total }: { temes: Tema[]; total: number }) {
  const ctx = useCtxInformeReunio();
  const [agrupa, setAgrupa] = useState<Agrupacio>("tema");

  const grups = useMemo(() => {
    if (agrupa === "tema") {
      return temes
        .filter((t) => t.preguntes.length)
        .map((t, i) => ({ clau: t.temaId ?? `t${i}`, titol: t.titol, qui: null as QuiReunio | null, items: ordenaPreguntes(t.preguntes).map((p) => ({ p, tema: null as string | null })) }));
    }
    const m = new Map<string, { clau: string; titol: string; qui: QuiReunio | null; items: { p: Pregunta; tema: string | null }[] }>();
    for (const t of temes) {
      for (const p of ordenaPreguntes(t.preguntes)) {
        const r = resolQui(ctx, p.destinatari);
        const clau = r?.participant?.id ?? r?.grup?.id ?? r?.nom ?? "_";
        const g = m.get(clau) ?? { clau, titol: r?.nom ?? "Sense destinatari", qui: p.destinatari ?? null, items: [] };
        g.items.push({ p, tema: t.titol });
        m.set(clau, g);
      }
    }
    return Array.from(m.values()).sort((a, b) => (a.clau === "_" ? 1 : b.clau === "_" ? -1 : 0));
  }, [agrupa, temes, ctx]);

  const textTotes = grups.map((g) => `${g.titol}\n${g.items.map((x, i) => `${i + 1}. ${x.p.pregunta}`).join("\n")}`).join("\n\n");

  return (
    <Seccio
      id={idS("preguntes")}
      titol="Preguntes"
      icon={<HelpCircle size={14} />}
      n={total}
      dreta={<BotoCopiar text={textTotes} label="Copia-les totes" />}
    >
      <div className="mb-12">
        <Segmentat<Agrupacio>
          label="Agrupa les preguntes"
          valor={agrupa}
          onChange={setAgrupa}
          opcions={[
            { id: "tema", label: "Per tema" },
            { id: "destinatari", label: "Per destinatari" },
          ]}
        />
      </div>
      <div className="space-y-16">
        {grups.map((g) => (
          <div key={g.clau} className="min-w-0">
            <h4 className="flex items-center gap-8 mb-8 min-w-0">
              {agrupa === "destinatari" && g.qui ? (
                <QuiXip qui={g.qui} size={24} />
              ) : (
                <span className="text-[13px] font-semibold text-text-primary">{g.titol}</span>
              )}
              <span className="text-[11px] text-text-secondary">· {plural(g.items.length, "pregunta", "preguntes")}</span>
            </h4>
            <ol className="space-y-8">
              {g.items.map(({ p, tema }, i) => (
                <li key={i}>
                  <PreguntaTargeta p={p} n={i + 1} tema={tema} ambDestinatari={agrupa === "tema"} />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Seccio>
  );
}

function ordenaPreguntes(ps: Pregunta[]): Pregunta[] {
  return [...ps].sort((a, b) => (a.ordre ?? 999) - (b.ordre ?? 999));
}

function PreguntaTargeta({ p, n, tema, ambDestinatari }: { p: Pregunta; n: number; tema: string | null; ambDestinatari: boolean }) {
  return (
    <Targeta accent={p.prioritat === "ALTA" ? ACCENT_PRIORITAT.ALTA : undefined}>
      <div className="flex items-start gap-8">
        <span className="w-[22px] h-[22px] rounded-full bg-background border border-border text-[11px] font-bold text-text-secondary flex items-center justify-center shrink-0 tabular-nums" aria-hidden>
          {n}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-text-primary leading-relaxed">{p.pregunta}</p>
          <div className="flex flex-wrap items-center gap-6 mt-4">
            <Xip color="sky" size="xs">
              {TIPUS_PREGUNTA_REUNIO_LABEL[p.tipus]}
            </Xip>
            {p.prioritat !== "MITJANA" && (
              <Xip color={COLOR_PRIORITAT[p.prioritat]} size="xs">
                {PRIORITAT_LABEL[p.prioritat]}
              </Xip>
            )}
            {ambDestinatari && p.destinatari && <QuiXip qui={p.destinatari} size={18} />}
            {tema && <span className="text-[11px] text-text-secondary">Tema: {tema}</span>}
          </div>
          <div className="space-y-3 mt-6">
            <Linia etiqueta="Per què">{p.perQue}</Linia>
            <Linia etiqueta="Resposta esperada">{p.respostaEsperada}</Linia>
          </div>
          {p.siEvita && (
            <p className="mt-6 rounded-small border border-amber-200 bg-amber-50/60 px-10 py-6 text-[12px] text-amber-900 leading-relaxed">
              <span className="font-semibold">Si és evasiva, repregunta:</span> {p.siEvita}
            </p>
          )}
          <FontsLlista fonts={p.fonts} className="mt-6" />
        </div>
        <BotoCopiar text={p.pregunta} label="Copia la pregunta" compacte />
      </div>
    </Targeta>
  );
}

// ─── 6. Què han dit abans (interlocutors) ────────────────────────────────────

function SeccioInterlocutors({ items }: { items: Interlocutor[] }) {
  return (
    <Seccio
      id={idS("interlocutors")}
      titol="Què han dit abans"
      icon={<MessagesSquare size={14} />}
      n={items.length}
      subtitol="Posicions, cites i compromisos previs de cada interlocutor, amb la font"
    >
      <ul className="space-y-12">
        {items.map((x, i) => (
          <li key={x.participantId ?? x.regidorId ?? i}>
            <InterlocutorTargeta x={x} />
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

function InterlocutorTargeta({ x }: { x: Interlocutor }) {
  const ctx = useCtxInformeReunio();
  const r = resolQui(ctx, { participantId: x.participantId, regidorId: x.regidorId, nom: x.nom, bandol: x.bandol });
  const nom = r?.nom ?? x.nom ?? "Interlocutor";
  const regidorId = x.regidorId ?? r?.participant?.regidorId ?? undefined;
  const hrefFitxa = regidorId ? ctx.hrefFont?.({ tipus: "FITXA_REGIDOR", id: regidorId }) ?? null : null;
  return (
    <article className="rounded-small border border-border bg-surface min-w-0 overflow-hidden">
      <header className="flex flex-wrap items-center gap-10 px-12 sm:px-14 py-10 border-b border-border bg-background/50">
        <AvatarParticipant nom={nom} color={r?.color ?? "#64748b"} size={36} />
        <div className="flex-1 min-w-[160px]">
          <h4 className="text-[14px] font-semibold text-text-primary leading-snug">{nom}</h4>
          <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-secondary mt-1">
            {r?.participant?.carrec && <span>{r.participant.carrec}</span>}
            {r?.grup && <BlocXip grup={r.grup} />}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Xip color={COLOR_ACTITUD[x.previsioActitud]} size="xs" title="Actitud prevista">
            Actitud {ACTITUD_PREVISTA_LABEL[x.previsioActitud].toLowerCase()}
          </Xip>
          {x.influencia && (
            <Xip color={x.influencia === "ALTA" ? "violet" : "slate"} size="xs">
              {INFLUENCIA_LABEL[x.influencia]}
            </Xip>
          )}
          {x.quiDecideix && (
            <Xip color="indigo" size="xs">
              Decideix
            </Xip>
          )}
        </div>
      </header>

      <div className="px-12 sm:px-14 py-12 space-y-12">
        {x.rolIInfluencia && <p className="text-[12px] text-text-secondary leading-relaxed">{x.rolIInfluencia}</p>}

        {x.posicionsPrevies.length > 0 && (
          <Bloc titol={`Què ha dit abans (${x.posicionsPrevies.length})`}>
            <ul className="space-y-8">
              {x.posicionsPrevies.map((pp, j) => (
                <li key={j} className="rounded-small border border-border px-10 py-8 min-w-0">
                  <div className="flex flex-wrap items-center gap-6 mb-3">
                    {pp.tema && <span className="text-[12px] font-semibold text-text-primary">{pp.tema}</span>}
                    {pp.data && <span className="text-[11px] text-text-secondary">{fmtDataReunio(pp.data)}</span>}
                  </div>
                  <p className="text-[13px] text-text-primary leading-relaxed">{pp.posicio}</p>
                  {pp.cita && (
                    <blockquote className="mt-6 border-l-[3px] border-slate-300 bg-background/60 rounded-r-small pl-10 pr-8 py-6 text-[12px] italic text-text-primary leading-relaxed">
                      «{pp.cita}»
                    </blockquote>
                  )}
                  <FontsLlista fonts={pp.fonts} className="mt-6" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {x.compromisosPrevis.length > 0 && (
          <Bloc titol="Compromisos previs">
            <ul className="space-y-6">
              {x.compromisosPrevis.map((c, j) => (
                <li key={j} className="text-[12px] text-text-primary leading-relaxed">
                  <span className="inline-flex flex-wrap items-center gap-6">
                    {c.text}
                    {c.estat && (
                      <Xip color="slate" size="xs">
                        {c.estat}
                      </Xip>
                    )}
                  </span>
                  <FontsLlista fonts={c.fonts} className="mt-3" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {x.contradiccionsPrevies.length > 0 && (
          <div className="rounded-small border border-rose-200 bg-rose-50/40 px-10 py-8">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-6">Contradiccions prèvies</p>
            <ul className="space-y-6">
              {x.contradiccionsPrevies.map((c, j) => (
                <li key={j} className="text-[12px] leading-relaxed">
                  <p className="font-semibold text-text-primary">{c.titol}</p>
                  {c.descripcio && <p className="text-text-secondary">{c.descripcio}</p>}
                  <FontsLlista fonts={c.fonts} className="mt-3" />
                </li>
              ))}
            </ul>
          </div>
        )}

        {(x.perfil || x.estilComunicacio.length > 0) && (
          <Bloc titol="Perfil i estil" dreta={<span className="text-[11px] text-text-secondary">Segons el perfil IA de la fitxa</span>}>
            {x.estilComunicacio.length > 0 && (
              <div className="flex flex-wrap gap-4 mb-6">
                {x.estilComunicacio.map((e, j) => (
                  <Xip key={j} color="violet" size="xs">
                    {e}
                  </Xip>
                ))}
              </div>
            )}
            {x.perfil && <p className="text-[12px] text-text-primary leading-relaxed">{x.perfil}</p>}
          </Bloc>
        )}

        {(x.interessos.length > 0 || x.puntsForts.length > 0 || x.puntsFebles.length > 0) && (
          <div className="grid gap-10 sm:grid-cols-3">
            {x.interessos.length > 0 && (
              <Bloc titol="Què el mou">
                <Vinyetes items={x.interessos} className="!text-[12px]" />
              </Bloc>
            )}
            {x.puntsForts.length > 0 && (
              <Bloc titol="Punts forts">
                <Vinyetes items={x.puntsForts} className="!text-[12px]" marcador="+" />
              </Bloc>
            )}
            {x.puntsFebles.length > 0 && (
              <Bloc titol="Punts febles">
                <Vinyetes items={x.puntsFebles} className="!text-[12px]" marcador="−" />
              </Bloc>
            )}
          </div>
        )}

        {(x.comAbordar || x.evitar.length > 0) && (
          <div className="grid gap-8 sm:grid-cols-2">
            {x.comAbordar && (
              <div className="rounded-small border border-brand/15 bg-brand-light/50 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-3">Com abordar-lo</p>
                <p className="text-[12px] text-text-primary leading-relaxed">{x.comAbordar}</p>
              </div>
            )}
            {x.evitar.length > 0 && (
              <Caixa titol="Evitar" to="amber">
                <Vinyetes items={x.evitar} className="!text-[12px]" />
              </Caixa>
            )}
          </div>
        )}

        {hrefFitxa && (
          <a
            href={hrefFitxa}
            className="inline-flex items-center gap-4 min-h-[32px] text-[12px] font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
          >
            Fitxa del regidor <ExternalLink size={12} aria-hidden />
          </a>
        )}
      </div>
    </article>
  );
}

// ─── 7. Estratègia i guió ────────────────────────────────────────────────────

function SeccioEstrategia({ e, temes }: { e: NonNullable<Previa["estrategia"]>; temes: Tema[] }) {
  const ordre = e.ordreTemes.map((id) => titolTema(temes, id)).filter((x): x is string => !!x);
  const passos: { titol: string; text: React.ReactNode; to?: "brand" | "rose" }[] = [];
  if (e.obertura) passos.push({ titol: "Obertura", text: e.obertura, to: "brand" });
  ordre.forEach((t, i) => passos.push({ titol: `Punt ${i + 1}`, text: t }));
  if (e.tancament) passos.push({ titol: "Tancament", text: e.tancament, to: "brand" });

  return (
    <Seccio id={idS("estrategia")} titol="Estratègia i guió" icon={<Route size={14} />}>
      <div className="space-y-14">
        {(e.enfocament || e.toRecomanat) && (
          <div className="space-y-6">
            {e.enfocament && <p className="text-[13px] text-text-primary leading-relaxed">{e.enfocament}</p>}
            {e.toRecomanat && (
              <p className="text-[12px] text-text-secondary">
                <span className="font-semibold text-text-primary">To recomanat:</span> {e.toRecomanat}
              </p>
            )}
          </div>
        )}

        {passos.length > 0 && (
          <Bloc titol="Guió de la reunió">
            <ol className="relative ml-4 border-l-2 border-border space-y-10">
              {passos.map((p, i) => (
                <li key={i} className="relative pl-16">
                  <span
                    className={`absolute -left-[7px] top-[3px] w-[12px] h-[12px] rounded-full border-2 ${p.to === "brand" ? "bg-brand border-brand" : "bg-surface border-slate-300"}`}
                    aria-hidden
                  />
                  <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary">{p.titol}</p>
                  <p className="text-[13px] text-text-primary leading-relaxed mt-1">{p.text}</p>
                </li>
              ))}
            </ol>
          </Bloc>
        )}

        {(e.liniesVermelles.length > 0 || e.concessionsPossibles.length > 0) && (
          <div className="grid gap-8 sm:grid-cols-2">
            {e.liniesVermelles.length > 0 && (
              <Caixa titol="Línies vermelles" to="rose">
                <Vinyetes items={e.liniesVermelles} className="!text-[12px]" marcador="✕" />
              </Caixa>
            )}
            {e.concessionsPossibles.length > 0 && (
              <Caixa titol="Què podem cedir" to="emerald">
                <ul className="space-y-6">
                  {e.concessionsPossibles.map((c, i) => (
                    <li key={i} className="text-[12px] text-text-primary leading-relaxed">
                      <p className="font-semibold">{c.que}</p>
                      {c.aCanviDe && <p className="text-text-secondary">A canvi de: {c.aCanviDe}</p>}
                      {c.limit && <p className="text-text-secondary">Límit: {c.limit}</p>}
                    </li>
                  ))}
                </ul>
              </Caixa>
            )}
          </div>
        )}

        {e.alternativa && (
          <Linia etiqueta="Si no hi ha acord" className="!text-[13px]">
            {e.alternativa}
          </Linia>
        )}

        {e.repartimentRols.length > 0 && (
          <Bloc titol="Repartiment de rols de l'equip">
            <ul className="grid gap-8 sm:grid-cols-2">
              {e.repartimentRols.map((r, i) => (
                <li key={i} className="rounded-small border border-border px-10 py-8 min-w-0">
                  <div className="flex flex-wrap items-center gap-6">
                    <QuiXip qui={{ participantId: r.participantId, nom: r.nom, nosaltres: true }} ambBloc={false} className="mr-auto" />
                    <Xip color="sky" size="xs">
                      {ROL_NOSTRE_LABEL[r.rol]}
                    </Xip>
                  </div>
                  {r.temes.length > 0 && (
                    <p className="text-[11px] text-text-secondary mt-4">
                      Temes: {r.temes.map((id) => titolTema(temes, id) ?? id).join(" · ")}
                    </p>
                  )}
                  {r.notes && <p className="text-[12px] text-text-primary leading-snug mt-3">{r.notes}</p>}
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {e.gestioTemps && <Linia etiqueta="Gestió del temps">{e.gestioTemps}</Linia>}

        {e.queNoDir.length > 0 && (
          <Caixa titol="Temes a evitar" to="amber">
            <Vinyetes items={e.queNoDir} className="!text-[12px]" />
          </Caixa>
        )}
      </div>
    </Seccio>
  );
}

// ─── 8. Argumentari ──────────────────────────────────────────────────────────

function SeccioArgumentari({ items, temes }: { items: Previa["argumentari"]; temes: Tema[] }) {
  return (
    <Seccio id={idS("argumentari")} titol="Argumentari" icon={<Library size={14} />} n={items.length}>
      <ul className="space-y-10">
        {items.map((a, i) => {
          const tema = titolTema(temes, a.temaId);
          return (
            <li key={i}>
              <Targeta>
                {tema && <p className="text-[11px] font-semibold text-text-secondary mb-3">{tema}</p>}
                <div className="flex items-start gap-8">
                  <p className="flex-1 text-[14px] font-semibold text-text-primary leading-snug">{a.missatge}</p>
                  <BotoCopiar text={[a.missatge, ...a.arguments.map((x) => `- ${x}`)].join("\n")} label="Copia l'argumentari" compacte />
                </div>
                {(a.arguments.length > 0 || a.dades.length > 0) && (
                  <div className="grid gap-10 sm:grid-cols-2 mt-8">
                    {a.arguments.length > 0 && (
                      <Bloc titol="Arguments">
                        <Vinyetes items={a.arguments} className="!text-[12px]" />
                      </Bloc>
                    )}
                    {a.dades.length > 0 && (
                      <Bloc titol="Dades">
                        <Vinyetes items={a.dades} className="!text-[12px]" marcador="▸" />
                      </Bloc>
                    )}
                  </div>
                )}
                {a.objeccions.length > 0 && (
                  <Bloc titol="Si ens diuen… responem" className="mt-10">
                    <ul className="space-y-6">
                      {a.objeccions.map((o, j) => (
                        <li key={j} className="grid gap-6 sm:grid-cols-2">
                          <p className="rounded-small border border-border bg-background/60 px-10 py-6 text-[12px] italic text-text-primary leading-relaxed">«{o.objeccio}»</p>
                          <div className="rounded-small border border-emerald-200 bg-emerald-50/50 px-10 py-6 min-w-0">
                            <p className="text-[12px] text-text-primary leading-relaxed">{o.resposta}</p>
                            <FontsLlista fonts={o.fonts} className="mt-4" />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </Bloc>
                )}
                <FontsLlista fonts={a.fonts} className="mt-8" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── 9. Punts de pressió ─────────────────────────────────────────────────────

function SeccioPressio({ items }: { items: Previa["puntsPressio"] }) {
  return (
    <Seccio id={idS("pressio")} titol="Punts de pressió" icon={<Crosshair size={14} />} n={items.length}>
      <ul className="grid gap-8 lg:grid-cols-2">
        {items.map((x, i) => (
          <li key={i} className="min-w-0">
            <Targeta accent={ACCENT_GRAVETAT[x.gravetat]} className="h-full">
              <div className="flex flex-wrap items-center gap-6 mb-4">
                <h4 className="text-[13px] font-semibold text-text-primary leading-snug mr-auto">{x.titol}</h4>
                <Xip color="violet" size="xs">
                  {PALANCA_LABEL[x.palanca]}
                </Xip>
              </div>
              <Nivell valor={x.gravetat} label="Força" />
              {x.descripcio && <p className="text-[12px] text-text-primary leading-relaxed mt-6">{x.descripcio}</p>}
              <Linia etiqueta="Quan fer-lo servir" className="mt-4">
                {x.quanUsarlo}
              </Linia>
              {x.destinatari && (
                <p className="mt-6 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                  Adreçat a <QuiXip qui={x.destinatari} size={18} />
                </p>
              )}
              <FontsLlista fonts={x.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── 10. Riscos (matriu probabilitat × impacte) ──────────────────────────────

const NIVELL = { 1: "Baixa", 2: "Mitjana", 3: "Alta" } as Record<number, string>;
const NIVELL_M = { 1: "Baix", 2: "Mitjà", 3: "Alt" } as Record<number, string>;

function colorCella(p: number, i: number): string {
  const v = p * i;
  return v >= 6 ? "bg-rose-50 border-rose-200" : v >= 3 ? "bg-amber-50 border-amber-200" : "bg-emerald-50/60 border-emerald-200";
}

function SeccioRiscos({ items }: { items: Previa["riscos"] }) {
  const ordenats = items.map((r, i) => ({ r, n: i + 1 })).sort((a, b) => b.r.probabilitat * b.r.impacte - a.r.probabilitat * a.r.impacte);
  return (
    <Seccio id={idS("riscos")} titol="Riscos" icon={<ShieldAlert size={14} />} n={items.length}>
      <div className="grid gap-16 lg:grid-cols-[260px_minmax(0,1fr)] items-start">
        <div className="min-w-0">
          <table className="w-full border-separate border-spacing-[3px] text-[11px]">
            <caption className="sr-only">Matriu de riscos: impacte (files) per probabilitat (columnes)</caption>
            <thead>
              <tr>
                <td />
                {[1, 2, 3].map((p) => (
                  <th key={p} scope="col" className="font-semibold text-text-secondary pb-2">
                    {NIVELL[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[3, 2, 1].map((imp) => (
                <tr key={imp}>
                  <th scope="row" className="font-semibold text-text-secondary text-right pr-4 w-[44px]">
                    {NIVELL_M[imp]}
                  </th>
                  {[1, 2, 3].map((prob) => {
                    const aqui = items.map((r, i) => ({ r, n: i + 1 })).filter((x) => x.r.probabilitat === prob && x.r.impacte === imp);
                    return (
                      <td key={prob} className={`h-[52px] rounded-small border align-middle text-center ${colorCella(prob, imp)}`}>
                        <span className="sr-only">
                          Impacte {NIVELL_M[imp].toLowerCase()}, probabilitat {NIVELL[prob].toLowerCase()}: {aqui.length ? aqui.map((x) => `risc ${x.n}`).join(", ") : "cap risc"}
                        </span>
                        <span className="inline-flex flex-wrap justify-center gap-3" aria-hidden>
                          {aqui.map((x) => (
                            <a
                              key={x.n}
                              href={`#${PREFIX}risc-${x.n}`}
                              tabIndex={-1}
                              title={x.r.titol}
                              className="w-[22px] h-[22px] rounded-full bg-surface border border-border text-[11px] font-bold text-text-primary flex items-center justify-center shadow-card"
                            >
                              {x.n}
                            </a>
                          ))}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="flex justify-between text-[10px] text-text-secondary mt-4 pl-[50px]">
            <span>← Impacte</span>
            <span>Probabilitat →</span>
          </p>
        </div>
        <ul className="space-y-8 min-w-0">
          {ordenats.map(({ r, n }) => (
            <li key={n} id={`${PREFIX}risc-${n}`} className="scroll-mt-[120px]">
              <Targeta accent={ACCENT_GRAVETAT[Math.max(1, Math.min(3, Math.round((r.probabilitat * r.impacte) / 3)))]}>
                <div className="flex flex-wrap items-center gap-6 mb-4">
                  <span className="w-[20px] h-[20px] rounded-full bg-background border border-border text-[11px] font-bold text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
                    {n}
                  </span>
                  <h4 className="text-[13px] font-semibold text-text-primary leading-snug mr-auto min-w-0">{r.titol}</h4>
                  <Xip color="slate" size="xs">
                    {TIPUS_RISC_REUNIO_LABEL[r.tipus]}
                  </Xip>
                </div>
                <div className="flex flex-wrap gap-x-14 gap-y-4">
                  <Nivell valor={r.probabilitat} label="Probabilitat" to="amber" />
                  <Nivell valor={r.impacte} label="Impacte" />
                </div>
                {r.mitigacio && (
                  <p className="mt-6 text-[12px] text-text-primary leading-relaxed">
                    <span className="font-semibold">Com mitigar-lo:</span> {r.mitigacio}
                  </p>
                )}
                <FontsLlista fonts={r.fonts} className="mt-6" />
              </Targeta>
            </li>
          ))}
        </ul>
      </div>
    </Seccio>
  );
}

// ─── 11. Checklist ───────────────────────────────────────────────────────────

function SeccioChecklist({ p }: { p: Previa }) {
  const fetes = p.checklist.filter((c) => c.fet).length;
  const g = p.guiaPresaNotes;
  return (
    <Seccio
      id={idS("checklist")}
      titol="Checklist"
      icon={<CheckSquare size={14} />}
      n={p.checklist.length}
      subtitol={p.checklist.length ? `${fetes} de ${p.checklist.length} fetes` : undefined}
    >
      <div className="space-y-14">
        {p.checklist.length > 0 && (
          <ul className="divide-y divide-border rounded-small border border-border">
            {p.checklist.map((c, i) => (
              <li key={i} className="flex items-start gap-10 px-10 py-8">
                <span role="img" aria-label={c.fet ? "Fet" : "Pendent"} className={`mt-1 shrink-0 ${c.fet ? "text-emerald-600" : "text-text-tertiary"}`}>
                  {c.fet ? <CheckSquare size={16} aria-hidden /> : <Square size={16} aria-hidden />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className={`text-[13px] leading-snug ${c.fet ? "text-text-secondary line-through" : "text-text-primary"}`}>{c.tasca}</p>
                  {(c.responsable || c.termini) && (
                    <p className="flex flex-wrap items-center gap-8 mt-3 text-[11px] text-text-secondary">
                      {c.responsable && <span>{c.responsable}</span>}
                      {c.termini && <TerminiText termini={c.termini} />}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {g && (g.queAnotar.length > 0 || g.senyals.length > 0) && (
          <div className="grid gap-10 sm:grid-cols-2">
            {g.queAnotar.length > 0 && (
              <Bloc titol="Durant la reunió, anoteu">
                <Vinyetes items={g.queAnotar} className="!text-[12px]" />
              </Bloc>
            )}
            {g.senyals.length > 0 && (
              <Bloc titol="Senyals a vigilar">
                <Vinyetes items={g.senyals} className="!text-[12px]" />
              </Bloc>
            )}
          </div>
        )}
        {p.seguimentPrevist.length > 0 && (
          <Bloc titol="Seguiment previst">
            <Vinyetes items={p.seguimentPrevist} className="!text-[12px]" marcador="→" />
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── 12. Limitacions i fonts ─────────────────────────────────────────────────

function SeccioLimitacions({ limitacions, fonts }: { limitacions: string[]; fonts: RefFontReunio[] }) {
  return (
    <Seccio id={idS("limitacions")} titol="Limitacions i fonts" icon={<FileSearch size={14} />}>
      <div className="space-y-14">
        {limitacions.length > 0 && (
          <Caixa titol="Limitacions" to="amber">
            <ul className="space-y-4">
              {limitacions.map((l, i) => (
                <li key={i} className="flex items-start gap-6 text-[12px] text-amber-900 leading-relaxed">
                  <AlertOctagon size={12} className="shrink-0 mt-3" aria-hidden />
                  {l}
                </li>
              ))}
            </ul>
          </Caixa>
        )}
        {fonts.length > 0 && (
          <Bloc titol={`Fonts consultades (${fonts.length})`}>
            <FontsLlista fonts={fonts} />
          </Bloc>
        )}
        <p className="flex items-center gap-6 text-[11px] text-text-secondary">
          <Compass size={12} aria-hidden /> Generada amb IA: comprova les dades i les cites abans de fer-les servir.
        </p>
      </div>
    </Seccio>
  );
}
