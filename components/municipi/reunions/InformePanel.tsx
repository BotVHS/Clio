"use client";

/**
 * Pestanyes «Anàlisi prèvia» i «Conclusions»: generació amb la IA de Clio
 * (amb confirmació si la reunió és restringida i el proveïdor és extern),
 * progrés, error, selector de versions, avisos, descàrrega del dossier i guia
 * per fer-ho amb una IA externa per MCP. L'informe el pinten PreviaVista i
 * ConclusionsVista.
 */

import { useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  CircleAlert,
  ClipboardCheck,
  FileJson,
  History,
  PlugZap,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, controlCls } from "@/components/municipi/tauler/ui";
import { Confirmacio, Desplegable, ETIQUETA } from "@/components/municipi/preparacio/ui";
import { BotoCopiar, TextCopiable } from "@/components/municipi/preparacio/informe/comu";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { ReunioDetall, VersioInforme } from "@/lib/municipi-reunions";
import { GUIA_CONCLUSIONS_REUNIO_MCP, GUIA_PREVIA_MCP, type AnalisiPrevia, type ConclusionsReunio, type RefFontReunio } from "@/lib/municipi-reunions-ia";
import { PreviaVista } from "./informe/PreviaVista";
import { ConclusionsVista } from "./informe/ConclusionsVista";
import {
  ReunioApiError,
  errorText,
  generacioActiva,
  useApiReunio,
  useGeneraInformeReunio,
  useInformeReunio,
  useVerificaContradiccio,
  type TipusInformeReunio,
} from "./useReunions";
import { ProgresGeneracio, dataReunio, plural, tempsRelatiu } from "./ui";

// ─── Llançador (compartit amb la capçalera) ──────────────────────────────────

export interface Llancador {
  llanca: () => void;
  pending: boolean;
  dialeg: React.ReactNode;
}

/**
 * Llança la generació. Si el servidor respon 409 CONFIRMACIO_REQUERIDA (reunió
 * restringida i proveïdor extern), demana confirmació explícita i reintenta.
 */
export function useLlancador(reunioId: string, tipus: TipusInformeReunio): Llancador {
  const toast = useToast();
  const genera = useGeneraInformeReunio(reunioId, tipus);
  const [confirmacio, setConfirmacio] = useState<string | null>(null);
  const nom = tipus === "PREVIA" ? "l'anàlisi prèvia" : "les conclusions";

  const envia = (confirmarProveidorExtern: boolean) =>
    genera.mutate(
      { confirmarProveidorExtern },
      {
        onSuccess: () => {
          setConfirmacio(null);
          toast.success("Generació iniciada: pots continuar treballant");
        },
        onError: (e) => {
          if (e instanceof ReunioApiError && e.code === "CONFIRMACIO_REQUERIDA") setConfirmacio(e.message);
          else {
            setConfirmacio(null);
            toast.error(`No s'ha pogut generar ${nom}: ${errorText(e)}`);
          }
        },
      }
    );

  return {
    llanca: () => envia(false),
    pending: genera.isPending,
    dialeg: (
      <Confirmacio
        open={!!confirmacio}
        onClose={() => setConfirmacio(null)}
        onConfirm={() => envia(true)}
        loading={genera.isPending}
        variant="primary"
        titol="Enviar a un proveïdor extern?"
        text={
          <div className="space-y-8">
            <p className="flex gap-8 rounded-small border border-orange-200 bg-orange-50 px-10 py-8 text-[12px] text-orange-900">
              <ShieldAlert size={14} className="shrink-0 mt-1" aria-hidden />
              <span>{confirmacio}</span>
            </p>
            <p>
              Per generar {nom}, el dossier d&apos;aquesta reunió restringida (fitxa, recursos{tipus === "CONCLUSIONS" ? ", transcripció" : ""} i participants)
              s&apos;enviarà al model configurat fora de Clio. Continua només si l&apos;equip ho ha acordat.
            </p>
          </div>
        }
        accio="Envia-ho i genera"
      />
    ),
  };
}

// ─── Panell ──────────────────────────────────────────────────────────────────

export function InformePanel({
  r,
  tipus,
  potEditar,
  versioId,
  onVersio,
  llancador,
  onSeek,
  hrefFont,
  onVista,
}: {
  r: ReunioDetall;
  tipus: TipusInformeReunio;
  potEditar: boolean;
  versioId: string | null;
  onVersio: (id: string | null) => void;
  llancador: Llancador;
  onSeek: (segons: number) => void;
  hrefFont: (f: RefFontReunio) => string | null;
  onVista: (v: string) => void;
}) {
  const previa = tipus === "PREVIA";
  const versions = previa ? r.versionsPrevia : r.versionsConclusions;
  const estatResum = previa ? r.analisi : r.conclusions;
  const enCurs = generacioActiva(estatResum.estat);
  const errorGen = estatResum.estat === "ERROR" ? (previa ? r.analisiError : r.conclusionsError) ?? "Error desconegut" : null;
  const q = useInformeReunio<AnalisiPrevia | ConclusionsReunio>(r.id, tipus, versioId, true);
  const d = q.data;
  const informe = d?.informe ?? null;
  const verifica = useVerificaContradiccio(r.id);
  const toast = useToast();

  const progres = (
    <ProgresGeneracio
      tipus={tipus}
      enCurs={enCurs}
      fase={estatResum.fase}
      error={errorGen}
      teVersions={versions.length > 0}
      onReintenta={potEditar ? llancador.llanca : undefined}
      reintentant={llancador.pending}
    />
  );

  if (q.isLoading) {
    return (
      <div className="space-y-12" aria-busy="true" aria-label="Carregant l'informe">
        {progres}
        <Skeleton className="h-[52px] w-full rounded-card" />
        <Skeleton className="h-[240px] w-full rounded-card" />
      </div>
    );
  }

  if (q.isError) {
    return (
      <div className="space-y-12">
        {progres}
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-16 flex flex-wrap items-center gap-12">
          <p className="flex-1 min-w-[200px] text-[13px] text-red-800">No s&apos;ha pogut carregar l&apos;informe: {errorText(q.error)}</p>
          <ActionButton variant="secondary" onClick={() => q.refetch()}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      </div>
    );
  }

  if (!informe) {
    return (
      <div className="space-y-16">
        {progres}
        {!enCurs && <InformeBuit r={r} tipus={tipus} potEditar={potEditar} llancador={llancador} proveidor={d?.proveidor ?? null} restringida={!!d?.restringida} onVista={onVista} />}
      </div>
    );
  }

  const avisos = (informe.avisos ?? []).map((missatge) => ({ missatge }));
  const desfasada =
    !previa && informe.versioTranscripcio != null && d?.versioTranscripcioActual != null && informe.versioTranscripcio < d.versioTranscripcioActual;

  return (
    <div className="space-y-16">
      {progres}

      <BarraVersio
        r={r}
        tipus={tipus}
        versions={versions}
        actual={informe}
        versioId={versioId}
        onVersio={onVersio}
        potEditar={potEditar}
        enCurs={enCurs}
        llancador={llancador}
        model={d?.proveidor?.model ?? null}
      />

      {desfasada && (
        <div role="status" className="flex flex-col sm:flex-row sm:items-center gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-10">
          <AlertTriangle size={15} className="text-amber-700 shrink-0" aria-hidden />
          <p className="flex-1 text-[12px] text-amber-900 leading-relaxed">
            <strong className="font-semibold">La transcripció ha canviat des d&apos;aquestes conclusions</strong> (parlants reassignats, correccions o una
            transcripció nova). Les xifres i les atribucions poden no coincidir amb el visor.
          </p>
          {potEditar && (
            <ActionButton variant="secondary" size="sm" onClick={llancador.llanca} loading={llancador.pending} disabled={enCurs}>
              <RotateCcw size={12} aria-hidden /> Regenera-les
            </ActionButton>
          )}
        </div>
      )}

      {previa ? (
        <PreviaVista previa={informe.contingut as AnalisiPrevia} participants={r.participants} grups={r.grupsParlants} avisos={avisos} hrefFont={hrefFont} />
      ) : (
        <ConclusionsVista
          conclusions={informe.contingut as ConclusionsReunio}
          participants={r.participants}
          grups={r.grupsParlants}
          estadistiques={informe.calculat ?? null}
          potConfidencial={!!d?.potConfidencial}
          verificacions={informe.verificacions ?? {}}
          onVerificar={
            potEditar && d?.potConfidencial
              ? (index, verificat) =>
                  verifica.mutate({ informeId: informe.id, index, verificat }, { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) })
              : undefined
          }
          onSeek={onSeek}
          hrefFont={hrefFont}
          avisos={avisos}
        />
      )}

      <Desplegable titol="Fes-ho amb una IA externa (MCP)" icon={<PlugZap size={14} className="text-violet-700" aria-hidden />}>
        <GuiaMcp r={r} tipus={tipus} incrustada />
      </Desplegable>
    </div>
  );
}

// ─── Barra de versió ─────────────────────────────────────────────────────────

function BarraVersio({
  r,
  tipus,
  versions,
  actual,
  versioId,
  onVersio,
  potEditar,
  enCurs,
  llancador,
  model,
}: {
  r: ReunioDetall;
  tipus: TipusInformeReunio;
  versions: VersioInforme[];
  actual: { id: string; origen: "APP" | "MCP"; model: string | null; createdAt: string };
  versioId: string | null;
  onVersio: (id: string | null) => void;
  potEditar: boolean;
  enCurs: boolean;
  llancador: Llancador;
  model: string | null;
}) {
  const api = useApiReunio(r.id);
  const esDarrera = !versioId || versioId === versions[0]?.id;
  const nom = tipus === "PREVIA" ? "l'anàlisi" : "les conclusions";
  const autor = versions.find((v) => v.id === actual.id)?.autorNom;
  return (
    <div className="rounded-card border border-border bg-surface shadow-card px-14 py-10 flex flex-col lg:flex-row lg:items-center gap-10">
      <div className="flex flex-wrap items-center gap-8 flex-1 min-w-0">
        <History size={14} className="text-text-tertiary shrink-0" aria-hidden />
        {versions.length > 1 ? (
          <label className="inline-flex items-center gap-6 min-w-0">
            <span className="text-[12px] text-text-secondary whitespace-nowrap">Versió</span>
            <select
              value={actual.id}
              onChange={(e) => onVersio(e.target.value === versions[0]?.id ? null : e.target.value)}
              className={`${controlCls} h-[32px] w-auto max-w-[240px] text-[12px] pr-28`}
            >
              {versions.map((v, i) => (
                <option key={v.id} value={v.id}>
                  {new Date(v.createdAt).toLocaleString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {v.origen === "MCP" ? "MCP" : "Clio"}
                  {i === 0 ? " (darrera)" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-[12px] text-text-secondary">Generada {tempsRelatiu(actual.createdAt)}</span>
        )}
        <span
          className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border ${
            actual.origen === "MCP" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-sky-50 text-sky-700 border-sky-200"
          }`}
        >
          {actual.origen === "MCP" ? <PlugZap size={11} aria-hidden /> : <Bot size={11} aria-hidden />}
          {actual.origen === "MCP" ? "IA externa (MCP)" : "Generada a Clio"}
        </span>
        {actual.model && <span className="text-[11px] text-text-secondary truncate max-w-[200px]">{actual.model.split("/").pop()}</span>}
        {autor && <span className="text-[11px] text-text-secondary truncate">per {autor}</span>}
        {!esDarrera && (
          <button type="button" onClick={() => onVersio(null)} className="text-[12px] font-semibold text-brand hover:underline min-h-[28px]">
            Torna a la darrera
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-6">
        {potEditar && (
          <a
            href={`${api}/dossier?tipus=${tipus}`}
            download
            className="inline-flex items-center justify-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <FileJson size={13} className="text-text-tertiary" aria-hidden /> Descarrega el dossier
          </a>
        )}
        {potEditar && (
          <span title={!model ? "Cal configurar un model d'IA a Configuració → Model d'IA → Reunions" : enCurs ? `${nom[0].toUpperCase()}${nom.slice(1)} s'està generant` : undefined} className="inline-flex flex-1 sm:flex-none">
            <ActionButton variant="secondary" size="bar" onClick={llancador.llanca} loading={llancador.pending} disabled={enCurs || !model} className="w-full">
              {!llancador.pending && <RotateCcw size={13} aria-hidden />} Regenera {nom}
            </ActionButton>
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Estat buit: comprovacions + Clio + MCP ──────────────────────────────────

function InformeBuit({
  r,
  tipus,
  potEditar,
  llancador,
  proveidor,
  restringida,
  onVista,
}: {
  r: ReunioDetall;
  tipus: TipusInformeReunio;
  potEditar: boolean;
  llancador: Llancador;
  proveidor: { model: string; extern: boolean } | null;
  restringida: boolean;
  onVista: (v: string) => void;
}) {
  const previa = tipus === "PREVIA";
  const recursosIA = r.recursos.filter((x) => x.incloure && x.fase === "PREPARACIO").length;
  const plensAnteriors = r.recursos.some((x) => x.tipus === "PLE");
  const actes = r.recursos.filter((x) => x.fase === "RESULTAT" && x.incloure).length;
  const transcrita = r.gravacio?.estat === "COMPLETAT";
  const teMaterialReunio = transcrita || actes > 0 || !!r.notesResultat?.trim();

  const comprovacions: { ok: boolean | "avis"; text: string; vista?: string }[] = previa
    ? [
        { ok: r.objectiu?.trim() ? true : "avis", text: r.objectiu?.trim() ? "Objectiu definit" : "Sense objectiu: la IA haurà d'endevinar què voleu aconseguir", vista: "fitxa" },
        { ok: r.temes.length ? true : "avis", text: r.temes.length ? plural(r.temes.length, "tema a tractar", "temes a tractar") : "Cap tema a tractar", vista: "fitxa" },
        {
          ok: r.participants.length ? true : "avis",
          text: r.participants.length ? plural(r.participants.length, "participant", "participants") : "Sense participants: no hi haurà preguntes per interlocutor",
          vista: "fitxa",
        },
        { ok: recursosIA ? true : "avis", text: recursosIA ? `${plural(recursosIA, "recurs", "recursos")} per a la IA` : "Cap recurs adjunt per a la IA", vista: "recursos" },
        ...(plensAnteriors ? [] : [{ ok: "avis" as const, text: "Cap ple anterior: no es podrà dir què ha dit abans cada interlocutor", vista: "recursos" }]),
      ]
    : [
        {
          ok: teMaterialReunio,
          text: transcrita ? "Transcripció de la reunió" : actes ? `${plural(actes, "acta o nota", "actes o notes")} del resultat` : "Falta la transcripció, l'acta o les notes de la reunió",
          vista: "reunio",
        },
        { ok: r.grupsParlants.length ? true : "avis", text: r.grupsParlants.length ? "Blocs de parlants definits" : "Sense blocs: el resum per blocs no sortirà", vista: "parlants" },
        { ok: r.versionsPrevia.length ? true : "avis", text: r.versionsPrevia.length ? "Anàlisi prèvia per comparar" : "Sense anàlisi prèvia: no es compararà amb el que havíeu preparat", vista: "analisi" },
      ];
  const motiu = !proveidor
    ? "Cal configurar un model d'IA a Configuració → Model d'IA → Reunions"
    : !previa && !teMaterialReunio
      ? "Adjunta primer l'àudio transcrit, l'acta o les notes de la reunió"
      : undefined;

  return (
    <div className="space-y-16">
      <div className="rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={previa ? <Sparkles size={20} /> : <ClipboardCheck size={20} />}
          title={previa ? "Encara no hi ha anàlisi prèvia" : "Encara no hi ha conclusions"}
          text={
            previa
              ? "Objectius, context, preguntes per a cada interlocutor, punts de pressió, què han dit abans, riscos i un guió de la reunió, a partir de la fitxa i els recursos."
              : "Acords, desacords, compromisos amb terminis, posició de cada participant, to de la conversa, temps de paraula i comparació amb la preparació."
          }
        />
      </div>
      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <section aria-labelledby={`app-${tipus}`} className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
          <div className="flex items-start gap-10">
            <span className="w-[28px] h-[28px] rounded-small bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0" aria-hidden>
              <Bot size={14} />
            </span>
            <div className="min-w-0">
              <h3 id={`app-${tipus}`} className="text-[15px] font-semibold text-text-primary leading-snug">
                Genera-{previa ? "la" : "les"} amb la IA de Clio
              </h3>
              <p className="text-[12px] text-text-secondary leading-snug mt-1">
                {proveidor ? (
                  <>
                    Model: <span className="font-medium text-text-primary">{proveidor.model.split("/").pop()}</span>
                    {proveidor.extern ? " (proveïdor extern)" : ""}. Es genera en segon pla.
                  </>
                ) : (
                  "No hi ha cap model d'IA configurat per a les reunions."
                )}
              </p>
            </div>
          </div>
          <ul className="space-y-6">
            {comprovacions.map((c, i) => (
              <li key={i} className="flex items-start gap-8 text-[12px] leading-snug">
                {c.ok === true ? (
                  <Check size={14} className="text-emerald-600 shrink-0 mt-1" aria-label="Correcte" />
                ) : (
                  <CircleAlert size={14} className={`${c.ok === "avis" ? "text-amber-600" : "text-rose-600"} shrink-0 mt-1`} aria-label={c.ok === "avis" ? "Avís" : "Falta"} />
                )}
                <span className={`flex-1 ${c.ok === false ? "text-rose-800 font-medium" : "text-text-secondary"}`}>{c.text}</span>
                {c.ok !== true && c.vista && potEditar && (
                  <button type="button" onClick={() => onVista(c.vista!)} className="text-[11px] font-semibold text-brand hover:underline shrink-0">
                    Completa-ho
                  </button>
                )}
              </li>
            ))}
          </ul>
          {restringida && proveidor?.extern && (
            <p className="flex gap-6 text-[11px] text-orange-900 bg-orange-50 border border-orange-200 rounded-small px-10 py-6 leading-relaxed">
              <ShieldAlert size={12} className="shrink-0 mt-1" aria-hidden />
              Reunió restringida i proveïdor extern: et demanarem confirmació abans d&apos;enviar-hi el dossier.
            </p>
          )}
          {potEditar ? (
            <span title={motiu} className="flex">
              <ActionButton onClick={llancador.llanca} loading={llancador.pending} disabled={!!motiu} className="w-full">
                {!llancador.pending && <Sparkles size={14} aria-hidden />}
                {previa ? "Genera l'anàlisi prèvia" : "Genera les conclusions"}
              </ActionButton>
            </span>
          ) : (
            <p className="text-[12px] text-text-secondary">El teu rol només permet consultar aquesta reunió.</p>
          )}
          {!proveidor && (
            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-6 leading-relaxed">
              Un administrador el pot triar a Configuració → Model d&apos;IA → Reunions. Mentrestant, fes servir una IA externa connectada per MCP.
            </p>
          )}
        </section>
        <GuiaMcp r={r} tipus={tipus} principal={!proveidor} />
      </div>
    </div>
  );
}

// ─── Guia MCP ────────────────────────────────────────────────────────────────

export function promptMcpReunio(r: ReunioDetall, tipus: TipusInformeReunio, slug: string): string {
  const data = r.dataInici ? ` (${dataReunio(r.dataInici, false)})` : "";
  const guia = tipus === "PREVIA" ? GUIA_PREVIA_MCP : GUIA_CONCLUSIONS_REUNIO_MCP;
  return [
    tipus === "PREVIA"
      ? `Prepara la reunió «${r.titol}»${data} del municipi «${slug}» a Clio (reunioId "${r.id}").`
      : `Fes les conclusions de la reunió «${r.titol}»${data} del municipi «${slug}» a Clio (reunioId "${r.id}").`,
    guia.proposit,
    ...guia.flux,
    ...guia.regles.map((x) => `- ${x}`),
  ].join("\n");
}

function GuiaMcp({ r, tipus, principal = false, incrustada = false }: { r: ReunioDetall; tipus: TipusInformeReunio; principal?: boolean; incrustada?: boolean }) {
  const { slug } = useMunicipi();
  const previa = tipus === "PREVIA";
  const promptNom = previa ? "preparar_reunio" : "concloure_reunio";
  const eina = previa ? "enviar_analisi_previa" : "enviar_conclusions_reunio";
  const prompt = promptMcpReunio(r, tipus, slug);
  const codi = "px-4 rounded-[4px] bg-background border border-border text-[11px] text-text-primary";
  const cos = (
    <>
      <ol className="space-y-6 text-[12px] text-text-secondary leading-relaxed">
        {[
          <>
            Tria el prompt <code className={codi}>{promptNom}</code> a l&apos;assistent (o enganxa-hi la instrucció de sota).
          </>,
          <>
            L&apos;assistent llegeix el dossier amb <code className={codi}>obtenir_dossier_reunio</code>
            {previa ? "" : <> i la transcripció amb <code className={codi}>obtenir_transcripcio_reunio</code></>}.
          </>,
          <>
            Desa l&apos;informe amb <code className={codi}>{eina}</code>: apareixerà aquí com una versió nova.
          </>,
        ].map((t, i) => (
          <li key={i} className="flex gap-8">
            <span className="w-[18px] h-[18px] rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold flex items-center justify-center shrink-0 mt-1" aria-hidden>
              {i + 1}
            </span>
            <span>{t}</span>
          </li>
        ))}
      </ol>
      <dl className="grid gap-6 sm:grid-cols-2">
        <ValorCopiable etiqueta="reunioId" valor={r.id} />
        <ValorCopiable etiqueta="Municipi" valor={slug} />
      </dl>
      <div>
        <p className={`${ETIQUETA} mb-4`}>Instrucció suggerida</p>
        <TextCopiable text={prompt} label="Copia la instrucció" preformatat className="[&>p]:text-[12px] [&>p]:max-h-[220px] [&>p]:overflow-y-auto" />
      </div>
    </>
  );
  if (incrustada) return <div className="space-y-12 pt-4">{cos}</div>;
  return (
    <section
      aria-labelledby={`mcp-${tipus}`}
      className={`rounded-card border shadow-card p-14 sm:p-16 space-y-12 ${principal ? "border-violet-200 bg-violet-50/40" : "border-border bg-surface"}`}
    >
      <div className="flex items-start gap-10">
        <span className="w-[28px] h-[28px] rounded-small bg-violet-50 border border-violet-200 text-violet-700 flex items-center justify-center shrink-0" aria-hidden>
          <PlugZap size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={`mcp-${tipus}`} className="text-[15px] font-semibold text-text-primary leading-snug flex flex-wrap items-center gap-6">
            Amb una IA externa (MCP)
            {principal && <span className="text-[10px] font-bold uppercase tracking-[1px] px-6 py-[1px] rounded-pill bg-violet-600 text-white">Recomanat</span>}
          </h3>
          <p className="text-[12px] text-text-secondary leading-snug mt-1">Des d&apos;un assistent connectat a Clio per MCP (Claude, ChatGPT…).</p>
        </div>
      </div>
      {cos}
    </section>
  );
}

function ValorCopiable({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-center gap-8 rounded-small border border-border bg-background/70 pl-10 pr-4 py-4 min-w-0">
      <dt className="text-[11px] text-text-secondary whitespace-nowrap">{etiqueta}</dt>
      <dd className="flex-1 min-w-0 font-mono text-[12px] text-text-primary truncate select-all" title={valor}>
        {valor}
      </dd>
      <BotoCopiar text={valor} label={`Copia ${etiqueta}`} compacte />
    </div>
  );
}
