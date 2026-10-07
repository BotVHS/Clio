"use client";

/**
 * Detall d'una sessió (Ple o qualsevol altre òrgan): capçalera amb l'estat i
 * els documents (ordre del dia, previsió, acords, DSPC, transcripcions),
 * ordre del dia amb els resultats publicats i enllaços a les iniciatives,
 * resultats de votació extrets del Diari de Sessions o de la transcripció,
 * visor del vídeo del Canal Parlament sincronitzat amb l'ordre del dia i la
 * transcripció (components/parlament/ple-visor), anàlisi IA de la sessió
 * (components/parlament/analisi) i intervencions del Govern.
 */

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, FileText, Gavel, ListOrdered, MapPin, Scale, Users, Video, Vote } from "lucide-react";
import { RESULTAT_ACORD_LABELS, SESSIO_ESTAT_LABELS, type ResultatAcord, type SessioEstat } from "@/lib/parlament-sessions-labels";
import { useParlament } from "../ParlamentContext";
import { ErrorState, NoPermission, SectionCard, StatusBadge, type Tone } from "../ui";
import {
  HiSomMarker, OrdreDiaList, SessioResum, TramPill, VizEmptyState, VoteBar,
  type PuntOrdreView,
} from "../ui/viz";
import { PleVisorSessio, PleVisorSkeleton } from "../ple-visor";
import { TranscripcioIaSessio } from "../ple-visor/TranscripcioIa";
import { AnalisiSessio } from "../analisi/AnalisiSessio";
import { temaDeTitol } from "../ui/contingut/cos";
import { dataHoraText, hrefIniciativa, useSessio, type SessioDTO } from "./dades";

const ESTAT_TONE: Record<SessioEstat, Tone> = { CONVOCADA: "info", CELEBRADA: "success", SUSPESA: "danger" };

/** Resultat d'acord del model → resultat de punt de la capa viz. */
function resultatViz(r: string | null | undefined): string | null {
  if (!r) return null;
  if (r === "POSPOSAT") return "AJORNAT";
  if (r === "TINGUDA") return "SUBSTANCIAT";
  if (r === "ALTRE") return null;
  return r;
}

export function SessioDetall({ id, organCodi }: { id: string; organCodi?: string }) {
  const { apiBase, basePath, can } = useParlament();
  const q = useSessio(apiBase, id);

  if (q.isError) return <ErrorState title="No s'ha pogut carregar la sessió" message={(q.error as Error)?.message} onRetry={() => q.refetch()} />;
  if (q.isLoading || !q.data) return <SessioSkeleton />;
  const d = q.data;
  const s = d.sessio;
  if (organCodi && s.organCodi !== organCodi) return <NoPermission>Aquesta sessió no pertany a l&apos;òrgan indicat.</NoPermission>;

  const esPle = s.organCodi === "46";
  const torna = esPle
    ? { href: `${basePath}/plens`, label: "Tots els plens" }
    : can("comissions")
      ? { href: `${basePath}/comissions/${s.organCodi}`, label: s.organSigla ?? s.organNom }
      : null;

  return (
    <div className="max-w-[1200px] space-y-16">
      {torna && <TornaEnllac href={torna.href} label={torna.label} />}
      <Capcalera d={d} esPle={esPle} />

      <VisorSessio d={d} apiBase={apiBase} basePath={basePath} esPle={esPle} />

      {s.estat === "CELEBRADA" && <AnalisiSessio sessioId={s.id} organCodi={s.organCodi} />}

      <div className="grid grid-cols-1 gap-16 xl:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-16 min-w-0">
          <OrdreDia d={d} />
          <Votacions d={d} />
        </div>
        <div className="space-y-16 min-w-0">
          <Govern d={d} />
        </div>
      </div>
    </div>
  );
}

function TornaEnllac({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-6 h-[32px] -ml-6 px-6 max-w-full rounded-small text-[13px] font-medium text-text-secondary hover:text-text-primary hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <ArrowLeft size={14} aria-hidden className="shrink-0" /> <span className="truncate">{label}</span>
    </Link>
  );
}

function SessioSkeleton() {
  return (
    <div className="max-w-[1200px] space-y-16" aria-busy="true" aria-label="Carregant la sessió">
      <div className="h-[20px] w-[120px] rounded bg-border animate-pulse motion-reduce:animate-none" />
      <div className="bg-surface border border-border rounded-card shadow-card p-14 sm:p-16 flex gap-14">
        <div className="hidden sm:block w-[56px] h-[56px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none shrink-0" />
        <div className="flex-1 space-y-10">
          <div className="h-[20px] w-[160px] rounded-pill bg-slate-100 animate-pulse motion-reduce:animate-none" />
          <div className="h-[20px] w-[60%] rounded bg-slate-200 animate-pulse motion-reduce:animate-none" />
          <div className="h-[12px] w-[40%] rounded bg-slate-100 animate-pulse motion-reduce:animate-none" />
          <div className="flex gap-6 pt-2">
            {[110, 130, 100].map((w) => (
              <div key={w} className="h-[32px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" style={{ width: w }} />
            ))}
          </div>
        </div>
      </div>
      <PleVisorSkeleton />
    </div>
  );
}

// ─── Capçalera ────────────────────────────────────────────────────────────────

const BOTO_DOC =
  "inline-flex items-center gap-5 h-[32px] px-10 rounded-small border border-border bg-surface shadow-sm text-[12px] font-semibold text-text-primary whitespace-nowrap hover:border-slate-300 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

function Capcalera({ d, esPle }: { d: SessioDTO; esPle: boolean }) {
  const s = d.sessio;
  const titol = s.numSessio ? `Sessió núm. ${s.numSessio}${s.caracter ? ` · ${s.caracter.replace(/^Sessió\s+/i, "")}` : ""}` : s.caracter ?? "Sessió convocada";
  return (
    <header className="bg-surface border border-border rounded-card shadow-card p-14 sm:p-16">
      <div className="flex gap-14">
        <span className="hidden sm:flex w-[56px] h-[56px] rounded-small bg-brand-light text-brand items-center justify-center shrink-0" aria-hidden>
          {esPle ? <Scale size={24} /> : <Users size={24} />}
        </span>
        <div className="flex-1 min-w-0 space-y-8">
          <div className="flex flex-wrap items-center gap-6">
            <StatusBadge tone={ESTAT_TONE[s.estat as SessioEstat]} dot>
              {SESSIO_ESTAT_LABELS[s.estat as SessioEstat]}
            </StatusBadge>
            <span className="inline-flex items-center gap-4 h-[22px] px-8 rounded-pill border border-border bg-background text-[11px] font-medium text-text-secondary max-w-full">
              {esPle ? <Scale size={11} aria-hidden className="shrink-0" /> : <Users size={11} aria-hidden className="shrink-0" />}
              <span className="truncate">{s.organNom}</span>
            </span>
            {s.nostre && <HiSomMarker grup={d.grupPropi} size="sm" />}
          </div>

          <h1 className="text-[18px] sm:text-[20px] font-bold tracking-[-0.3px] text-text-primary leading-tight break-words">{titol}</h1>

          <p className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-text-secondary">
            <span className="first-letter:uppercase">{dataHoraText(s.data, s.hora, s.horaText)}</span>
            {s.lloc && (
              <>
                <span aria-hidden className="text-text-tertiary">·</span>
                <span className="inline-flex items-center gap-4">
                  <MapPin size={12} aria-hidden className="text-text-tertiary" /> {s.lloc}
                </span>
              </>
            )}
            {s.condicio && (
              <>
                <span aria-hidden className="text-text-tertiary">·</span>
                <span className="text-amber-800 font-medium">{s.condicio}</span>
              </>
            )}
          </p>

          <Documents d={d} />
        </div>
      </div>
    </header>
  );
}

/** Documents i enllaços de la sessió, com a fila de botons dins la capçalera. */
function Documents({ d }: { d: SessioDTO }) {
  const s = d.sessio;
  const dspc = s.dspc[0];
  const video = d.videos[0];
  const videoUrl = video ? `https://www.parlament.cat/ext/f?p=700:15:0:::15:P15_ID_VIDEO,P15_ID_AGRUPACIO:${video.videoId},${video.agrupacio}` : null;
  const dspcLabel = dspc ? `DSPC-${dspc.serie} ${dspc.numero}${dspc.parts?.length ? ` (${dspc.parts.join(", ")})` : ""}` : null;
  const hiHaAlgun =
    !!s.urlOrdreDia || !!s.urlPrevisio || (!!s.urlAcords && s.estat === "CELEBRADA") || s.dspc.length > 0 || s.estat === "CELEBRADA" || s.transcripcions.length > 0 || !!videoUrl;
  if (!hiHaAlgun) return null;
  return (
    <div className="flex flex-wrap items-center gap-6 pt-2">
      {s.urlOrdreDia && (
        <a href={s.urlOrdreDia} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <ListOrdered size={13} className="text-text-tertiary" aria-hidden /> Ordre del dia <ExternalLink size={11} className="text-text-tertiary" aria-hidden />
        </a>
      )}
      {s.urlPrevisio && (
        <a href={s.urlPrevisio} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <FileText size={13} className="text-text-tertiary" aria-hidden /> Previsió horària (PDF)
        </a>
      )}
      {s.urlAcords && s.estat === "CELEBRADA" && (
        <a href={s.urlAcords} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <Gavel size={13} className="text-text-tertiary" aria-hidden /> Acords a parlament.cat <ExternalLink size={11} className="text-text-tertiary" aria-hidden />
        </a>
      )}
      {dspc ? (
        <a href={dspc.url} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <FileText size={13} className="text-violet-600" aria-hidden /> {dspcLabel}
        </a>
      ) : (
        s.estat === "CELEBRADA" && (
          <span className={`${BOTO_DOC} text-text-secondary shadow-none hover:bg-surface hover:border-border cursor-default`}>
            <FileText size={13} className="text-text-tertiary" aria-hidden /> Diari de Sessions <span className="text-[10.5px] font-medium text-text-tertiary">(pendent)</span>
          </span>
        )
      )}
      {s.dspc.slice(1).map((x) => (
        <a key={x.url} href={x.url} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <FileText size={13} className="text-violet-600" aria-hidden /> DSPC-{x.serie} {x.numero}
        </a>
      ))}
      {s.transcripcions.map((t) => (
        <a key={t.url} href={t.url} target="_blank" rel="noreferrer" className={BOTO_DOC}>
          <FileText size={13} className="text-text-tertiary" aria-hidden /> {`${t.titol ?? "Transcripció"}${t.part ? ` · ${t.part}` : ""}`}
          <span className="text-[10px] font-semibold px-5 h-[16px] inline-flex items-center rounded-[4px] bg-amber-50 text-amber-800 border border-amber-200">En brut</span>
        </a>
      ))}
      {videoUrl && (
        <a
          href={videoUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-5 h-[32px] px-10 rounded-small text-[12px] font-semibold text-text-secondary whitespace-nowrap hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <Video size={13} className="text-red-600" aria-hidden /> Obre al Canal Parlament <ExternalLink size={11} className="text-text-tertiary" aria-hidden />
        </a>
      )}
    </div>
  );
}

// ─── Ordre del dia i acords ───────────────────────────────────────────────────

function OrdreDia({ d }: { d: SessioDTO }) {
  const { basePath } = useParlament();
  const ini = useMemo(() => new Map(d.iniciatives.map((i) => [i.numTram, i])), [d.iniciatives]);
  const acordsPerTram = useMemo(() => {
    const m = new Map<string, SessioDTO["acords"][number]>();
    for (const a of d.acords) if (a.numTram && !m.has(a.numTram)) m.set(a.numTram, a);
    return m;
  }, [d.acords]);
  const votPerTram = useMemo(() => {
    const m = new Map<string, SessioDTO["sessio"]["votacions"][number]>();
    for (const v of d.sessio.votacions) if (v.numTram && !m.has(v.numTram)) m.set(v.numTram, v);
    return m;
  }, [d.sessio.votacions]);

  const vots = (favor: number | null, contra: number | null, abst: number | null) =>
    favor !== null || contra !== null ? { favor: favor ?? 0, contra: contra ?? 0, abstencio: abst ?? 0 } : null;

  const punts: PuntOrdreView[] = d.punts.map((p) => {
    const tram = p.numTrams[0] ?? null;
    const a = tram ? acordsPerTram.get(tram) : undefined;
    const v = tram ? votPerTram.get(tram) : undefined;
    const i = tram ? ini.get(tram) : undefined;
    return {
      ordre: p.ordre,
      titol: p.titol,
      numExpedient: tram,
      tipologia: tram,
      tramit: [p.tramit, p.nota].filter(Boolean).join(" · ") || null,
      proponentsText: p.proponents,
      refs: p.refs.map((r) => ({ text: `${r.etiqueta}: ${r.text}`, href: r.url })),
      resultat: resultatViz(a?.resultat) ?? (v ? v.resultat : null),
      vots: a ? vots(a.votsFavor, a.votsContra, a.votsAbstencio) : v ? vots(v.favor, v.contra, v.abstencio) : null,
      propi: !!i?.propia,
      href: tram ? hrefIniciativa(basePath, tram) : null,
      // Camp opcional del servidor: extracte del cos de la iniciativa (BOPC)
      cos: (i as { extracte?: string | null } | undefined)?.extracte ?? null,
    };
  });
  const puntsAcords: PuntOrdreView[] = d.acords.map((a) => ({
    ordre: a.ordre,
    titol: a.titol,
    numExpedient: a.numTram,
    tipologia: a.numTram,
    tramit: [a.text, a.organSigla].filter(Boolean).join(" · ") || null,
    resultat: resultatViz(a.resultat),
    vots: vots(a.votsFavor, a.votsContra, a.votsAbstencio),
    propi: !!(a.numTram && ini.get(a.numTram)?.propia),
    href: a.numTram ? hrefIniciativa(basePath, a.numTram) : null,
  }));
  const majoria = d.sessio.organCodi === "46" || d.sessio.organCodi === "54" ? 68 : undefined;

  if (punts.length === 0 && puntsAcords.length === 0) {
    return (
      <SectionCard title="Ordre del dia" icon={<ListOrdered size={15} />}>
        <VizEmptyState
          cas="sessio"
          compact
          bordered={false}
          title={d.sessio.estat === "CELEBRADA" ? "Encara no s'han publicat els acords" : "Ordre del dia no publicat"}
          text={d.sessio.estat === "CELEBRADA" ? "El Parlament publica els acords de les sessions amb uns dies o setmanes de retard." : "Es publica a l'agenda uns dies abans de la sessió."}
        />
      </SectionCard>
    );
  }

  return (
    <>
      {punts.length > 0 && (
        <SectionCard title="Ordre del dia" icon={<ListOrdered size={15} />} description={d.acords.length ? "Amb el resultat publicat de cada punt" : undefined}>
          {punts.some((p) => p.resultat) && <SessioResum punts={punts} className="mb-4" />}
          <OrdreDiaList punts={punts} majoria={majoria} />
        </SectionCard>
      )}
      {puntsAcords.length > 0 &&
        (punts.length > 0 ? (
          <details className="group rounded-card border border-border bg-surface shadow-card">
            <summary className="cursor-pointer list-none px-16 sm:px-20 py-14 flex items-center gap-8 text-[14px] font-semibold text-text-primary">
              <Gavel size={15} className="text-text-tertiary" aria-hidden /> Acords publicats ({puntsAcords.length})
              <span className="ml-auto text-[12px] font-medium text-brand group-open:hidden">Mostra</span>
            </summary>
            <div className="px-16 sm:px-20 pb-14">
              <OrdreDiaList punts={puntsAcords} majoria={majoria} />
            </div>
          </details>
        ) : (
          <SectionCard title="Acords" icon={<Gavel size={15} />} description="Acords publicats de la sessió, amb els resultats i els totals de vots quan es detallen.">
            <OrdreDiaList punts={puntsAcords} majoria={majoria} />
          </SectionCard>
        ))}
    </>
  );
}

// ─── Votacions (DSPC / transcripció) ──────────────────────────────────────────

function Votacions({ d }: { d: SessioDTO }) {
  const { basePath } = useParlament();
  const vs = d.sessio.votacions;
  const titolPerTram = useMemo(() => new Map(d.iniciatives.map((i) => [i.numTram, i.titol])), [d.iniciatives]);
  if (vs.length === 0) return null;
  const font = vs[0]?.font === "DSPC" ? "Diari de Sessions" : "transcripció en brut (pendent de verificació)";
  return (
    <SectionCard title="Resultats de votació" icon={<Vote size={15} />} description={`Totals anunciats per la presidència, extrets de la ${font}.`} padded={false}>
      <ul className="divide-y divide-border">
        {vs.map((v, i) => (
          <li key={i} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_240px] gap-x-16 gap-y-6 px-16 sm:px-20 py-10">
            <div className="min-w-0">
              <p className="text-[13px] text-text-primary">
                <span className="font-semibold first-letter:uppercase">{v.context ?? "Votació"}</span>
              </p>
              {/* Què s'ha votat: el tema de la iniciativa (si és al radar) */}
              {v.numTram && titolPerTram.get(v.numTram) && (
                <p className="mt-2 text-[12.5px] text-text-secondary leading-snug line-clamp-2" title={titolPerTram.get(v.numTram)}>
                  {temaDeTitol(titolPerTram.get(v.numTram) as string, v.numTram)}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-6 mt-4">
                {v.numTram && <TramPill num={v.numTram} href={hrefIniciativa(basePath, v.numTram)} />}
                <StatusBadge tone={v.resultat === "REBUTJAT" ? "danger" : "success"} size="xs" dot>
                  {RESULTAT_ACORD_LABELS[(v.resultat as ResultatAcord) ?? "ALTRE"] ?? v.resultat}
                </StatusBadge>
              </div>
            </div>
            {v.unanimitat ? (
              <p className="text-[12px] font-semibold text-emerald-700 sm:text-right self-center">Unanimitat</p>
            ) : (
              <VoteBar vots={{ favor: v.favor ?? 0, contra: v.contra ?? 0, abstencio: v.abstencio ?? 0 }} total={135} marker={{ value: 68, label: "Majoria absoluta: 68" }} className="self-center" />
            )}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

// ─── Vídeo, ordre del dia i transcripció sincronitzats ────────────────────────

function VisorSessio({ d, apiBase, basePath, esPle }: { d: SessioDTO; apiBase: string; basePath: string; esPle: boolean }) {
  const s = d.sessio;
  const hrefTram = useCallback((t: string) => hrefIniciativa(basePath, t), [basePath]);
  if (d.videos.length === 0 && s.estat !== "CELEBRADA") return null;
  return (
    <section aria-labelledby="sessio-visor-titol" className="space-y-12">
      <h2 id="sessio-visor-titol" className="sr-only">
        Vídeo i transcripció
      </h2>
      <PleVisorSessio apiBase={apiBase} sessioId={s.id} cambra={esPle ? { total: 135, majoria: 68 } : undefined} hrefTram={hrefTram} />
      <TranscripcioIaSessio apiBase={apiBase} sessioId={s.id} />
    </section>
  );
}

// ─── Intervencions del Govern ─────────────────────────────────────────────────

function Govern({ d }: { d: SessioDTO }) {
  const { basePath } = useParlament();
  if (d.govern.length === 0) return null;
  return (
    <SectionCard title="Intervencions del Govern" icon={<Users size={15} />} description="Dades obertes de la Generalitat" padded={false}>
      <ul className="divide-y divide-border">
        {d.govern.map((g) => (
          <li key={g.id} className="px-16 py-10">
            <p className="text-[13px] font-semibold text-text-primary">
              {g.nom}
              <span className="ml-6 text-[11px] font-medium text-text-secondary">{[g.carrec, g.departament].filter(Boolean).join(" · ")}</span>
            </p>
            {g.descripcio && <p className="text-[12px] text-text-secondary mt-2 line-clamp-3">{g.descripcio}</p>}
            <div className="flex flex-wrap items-center gap-6 mt-6">
              {g.numTram && <TramPill num={g.numTram} href={hrefIniciativa(basePath, g.numTram)} />}
              {g.urlVideo && (
                <a href={g.urlVideo} target="_blank" rel="noreferrer" className="inline-flex items-center gap-3 text-[11.5px] font-medium text-brand hover:underline">
                  <Video size={11} aria-hidden /> Vídeo
                </a>
              )}
              {g.urlTranscripcio && (
                <a href={g.urlTranscripcio} target="_blank" rel="noreferrer" className="inline-flex items-center gap-3 text-[11.5px] font-medium text-brand hover:underline">
                  <FileText size={11} aria-hidden /> Transcripció
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

