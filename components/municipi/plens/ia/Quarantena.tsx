"use client";

/**
 * Quarantena de l'Anàlisi IA: propostes enviades per una IA externa via MCP
 * (`enviar_analisi`) que esperen revisió. Llista amb filtres (estat, fase) i
 * calaix de detall amb la previsualització llegible del contingut, la
 * comparació amb l'anàlisi vigent del ple, el JSON i les accions d'acceptar
 * o rebutjar (amb confirmació; el rebuig exigeix motiu).
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle, ArrowRight, Bot, Check, CheckCircle2, Code2, Copy, Eye, GitCompareArrows, Inbox, Info, ShieldCheck, UserRound, X, XCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, Modal, textareaCls } from "@/components/municipi/tauler/ui";
import {
  FASE_LABEL,
  TIPUS_CORRECCIO_LABEL,
  type TipusCorreccio,
  type AnalisiPle,
  type CompromisAfectat,
  type Compromis,
  type CorreccioTranscripcio,
  type EstatProposta,
  type FaseAnalisi,
  type PropostaDetall,
  type PropostaResum,
  type Seguiment,
} from "@/lib/municipi-plens-ia";
import { PlensApiError } from "../usePlens";
import { copiaText, tempsRelatiu } from "../ui";
import {
  AnalisiRefsProvider, Cita, ErrorCarrega, EstatCompromisBadge, EstatPropostaBadge, FaseBadge, PleRef, SkeletonTargetes, TempsLink,
  dataCurta, dataDePle, etiquetaCls, normalitzaAnalisi, numCompromis, plural, useCompromisos, useProposta, usePropostes,
  useRevisaProposta, type AnalisiRefs,
} from "./comu";
import { AnalisiPleVista, NovetatsAnalisi } from "./AnalisiPleVista";
import { AnalisiMultiVista } from "./AnalisiMultiVista";
import { Calaix } from "./Calaix";
import { McpGuia } from "./McpGuia";
import { TranscripcioVista, esTipusCorreccio, pluralCorreccio } from "./TranscripcioVista";

type FiltreEstat = EstatProposta | "";

const ESTATS: Array<{ id: FiltreEstat; label: string }> = [
  { id: "PENDENT", label: "Pendents" },
  { id: "ACCEPTADA", label: "Acceptades" },
  { id: "REBUTJADA", label: "Rebutjades" },
  { id: "", label: "Totes" },
];

const FASES: Array<{ id: FaseAnalisi | ""; label: string }> = [
  { id: "", label: "Totes les fases" },
  { id: "PLE", label: "Ple" },
  { id: "MULTI", label: "Transversal" },
  { id: "SEGUIMENT", label: "Seguiment" },
  { id: "TRANSCRIPCIO", label: "Correcció de transcripció" },
];

export function Quarantena({
  refsBase,
  propostaId,
  onObre,
}: {
  refsBase: Omit<AnalisiRefs, "dataRef" | "pleId">;
  propostaId: string | null;
  onObre: (id: string | null) => void;
}) {
  const [estat, setEstat] = useState<FiltreEstat>("PENDENT");
  const [fase, setFase] = useState<FaseAnalisi | "">("");
  const q = usePropostes({ estat, fase });
  const items = q.data?.items ?? [];
  const potRevisar = q.data?.potRevisar ?? false;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center gap-8">
        <div className="inline-flex p-2 rounded-small bg-slate-100 border border-border overflow-x-auto max-w-full hide-scrollbar" role="group" aria-label="Filtra per estat">
          {ESTATS.map((e) => (
            <button
              key={e.id || "totes"}
              type="button"
              aria-pressed={estat === e.id}
              onClick={() => setEstat(e.id)}
              className={`h-[30px] px-10 rounded-[6px] text-[12px] whitespace-nowrap transition-colors ${
                estat === e.id ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {e.label}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
          <span className="sr-only">Filtra per fase</span>
          <select
            value={fase}
            onChange={(e) => setFase(e.target.value as FaseAnalisi | "")}
            className="h-[34px] pl-10 pr-28 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:border-slate-300 focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
          >
            {FASES.map((f) => (
              <option key={f.id || "totes"} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto text-[12px] text-text-tertiary tabular-nums" aria-live="polite">
          {q.isFetching && !q.isLoading ? "Actualitzant…" : q.data ? `${items.length} ${items.length === 1 ? "proposta" : "propostes"}` : ""}
        </span>
      </div>

      {q.data && !potRevisar && (
        <p className="flex items-start gap-6 text-[12px] text-text-secondary bg-surface border border-border rounded-small px-10 py-8">
          <Info size={13} className="mt-[2px] shrink-0 text-text-tertiary" aria-hidden />
          Pots consultar les propostes, però per acceptar-les o rebutjar-les cal el permís «Validar anàlisis IA».
        </p>
      )}

      {q.isLoading ? (
        <SkeletonTargetes n={3} alt={112} />
      ) : q.isError ? (
        <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} titol="No s'ha pogut carregar la quarantena" />
      ) : items.length === 0 ? (
        estat === "PENDENT" ? (
          <div className="bg-surface border border-dashed border-border rounded-card px-16 py-24 sm:py-32">
            <div className="flex flex-col items-center text-center gap-8 mb-16">
              <span className="w-[48px] h-[48px] rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <ShieldCheck size={20} aria-hidden />
              </span>
              <p className="text-[14px] font-semibold text-text-primary">No hi ha cap anàlisi pendent de revisió</p>
              <p className="text-[12px] text-text-secondary max-w-[420px]">Les anàlisis que envia una IA arriben aquí i no s&apos;apliquen fins que algú les accepta. Així se n&apos;envia una:</p>
            </div>
            <McpGuia fase={fase || "PLE"} />
          </div>
        ) : (
          <EmptyState className="border border-dashed border-border rounded-card bg-surface" icon={<Inbox size={20} />} title="Cap proposta amb aquests filtres" />
        )
      ) : (
        <ul className="space-y-10">
          {items.map((p) => (
            <li key={p.id}>
              <PropostaCard p={p} onObre={() => onObre(p.id)} />
            </li>
          ))}
        </ul>
      )}

      <Calaix
        open={!!propostaId}
        onClose={() => onObre(null)}
        titol={<TitolCalaix id={propostaId} />}
        amplada={880}
      >
        {propostaId && <PropostaDetallVista key={propostaId} id={propostaId} refsBase={refsBase} potRevisar={potRevisar} onTanca={() => onObre(null)} />}
      </Calaix>
    </div>
  );
}

function TitolCalaix({ id }: { id: string | null }) {
  const q = useProposta(id);
  if (!q.data) return <>Proposta d&apos;anàlisi</>;
  return <>{titolProposta(q.data)}</>;
}

function titolProposta(p: PropostaResum): string {
  if (p.fase === "PLE") return p.pleTitol ? `Anàlisi: ${p.pleTitol}` : FASE_LABEL.PLE;
  if (p.fase === "TRANSCRIPCIO") return p.pleTitol ? `Correcció de la transcripció: ${p.pleTitol}` : FASE_LABEL.TRANSCRIPCIO;
  return FASE_LABEL[p.fase] ?? p.fase;
}

// ─── Targeta ─────────────────────────────────────────────────────────────────

function Recompte({ recompte, fase }: { recompte: Record<string, number>; fase: FaseAnalisi }) {
  const e = Object.entries(recompte).filter(([, n]) => n > 0);
  const etiqueta = (k: string, n: number) => (fase === "TRANSCRIPCIO" && esTipusCorreccio(k.toUpperCase()) ? pluralCorreccio(n, k) : plural(n, k));
  const titol = (k: string) => (fase === "TRANSCRIPCIO" && esTipusCorreccio(k.toUpperCase()) ? TIPUS_CORRECCIO_LABEL[k.toUpperCase() as TipusCorreccio] : undefined);
  if (!e.length) return null;
  return (
    <ul className="flex flex-wrap gap-4" aria-label="Contingut">
      {e.slice(0, 8).map(([k, n]) => (
        <li key={k} title={titol(k)} className="inline-flex items-center h-[22px] px-8 rounded-pill bg-background border border-border text-[11px] font-medium text-text-secondary tabular-nums">
          {etiqueta(k, n)}
        </li>
      ))}
      {e.length > 8 && <li className="inline-flex items-center h-[22px] px-4 text-[11px] text-text-tertiary">+{e.length - 8}</li>}
    </ul>
  );
}

function Avisos({ avisos, max = 3, fase }: { avisos: string[]; max?: number; fase?: FaseAnalisi }) {
  const [tots, setTots] = useState(false);
  if (!avisos.length) return null;
  const visibles = tots ? avisos : avisos.slice(0, max);
  return (
    <div className="rounded-small border border-amber-200 bg-amber-50 px-10 py-8">
      <p className="flex items-center gap-6 text-[12px] font-semibold text-amber-800">
        <AlertTriangle size={13} aria-hidden /> {avisos.length === 1 ? "1 avís" : `${avisos.length} avisos`}: {fase === "TRANSCRIPCIO" ? "revisa'ls abans d'acceptar-la" : "referències que Clio no reconeix"}
      </p>
      <ul className="mt-4 space-y-2 text-[11px] text-amber-900 font-mono break-all">
        {visibles.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      {avisos.length > max && (
        <button type="button" onClick={() => setTots((v) => !v)} aria-expanded={tots} className="relative z-[1] mt-4 min-h-[28px] text-[11px] font-semibold text-amber-800 underline underline-offset-2">
          {tots ? "Mostra'n menys" : `Mostra'ls tots (${avisos.length})`}
        </button>
      )}
    </div>
  );
}

function PropostaCard({ p, onObre }: { p: PropostaResum; onObre: () => void }) {
  return (
    <article className="relative bg-surface border border-border rounded-card shadow-card hover:shadow-card-hover hover:border-slate-300 transition-shadow p-14 space-y-8 focus-within:ring-2 focus-within:ring-brand/30">
      <div className="flex flex-wrap items-center gap-6">
        <FaseBadge fase={p.fase} />
        <EstatPropostaBadge estat={p.estat} />
        <span className="ml-auto text-[11px] text-text-tertiary whitespace-nowrap" title={new Date(p.createdAt).toLocaleString("ca-ES")}>
          {tempsRelatiu(p.createdAt)}
        </span>
      </div>
      <h3 className="text-[14px] font-semibold text-text-primary leading-snug break-words">
        <button type="button" onClick={onObre} className="text-left after:absolute after:inset-0 after:rounded-card focus-visible:outline-none hover:text-brand">
          {titolProposta(p)}
        </button>
      </h3>
      <p className="flex flex-wrap items-center gap-x-10 gap-y-2 text-[12px] text-text-secondary">
        {p.model && (
          <span className="inline-flex items-center gap-4">
            <Bot size={12} className="text-text-tertiary" aria-hidden /> {p.model}
          </span>
        )}
        {p.autor && (
          <span className="inline-flex items-center gap-4">
            <UserRound size={12} className="text-text-tertiary" aria-hidden /> Enviada per {p.autor.name}
          </span>
        )}
      </p>
      {p.notes && <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-2 break-words">{p.notes}</p>}
      <Recompte recompte={p.recompte} fase={p.fase} />
      <Avisos avisos={p.avisos} fase={p.fase} />
      <Revisio p={p} />
    </article>
  );
}

function Revisio({ p }: { p: PropostaResum }) {
  if (p.estat === "PENDENT") return null;
  const qui = p.revisatPer?.name;
  const quan = p.revisatAt ? tempsRelatiu(p.revisatAt) : "";
  if (p.estat === "ACCEPTADA") {
    return (
      <p className="flex items-center gap-6 text-[12px] text-emerald-800">
        <CheckCircle2 size={13} aria-hidden /> Acceptada{qui ? ` per ${qui}` : ""} {quan}
      </p>
    );
  }
  if (p.estat === "REBUTJADA") {
    return (
      <div className="text-[12px] text-red-700">
        <p className="flex items-center gap-6">
          <XCircle size={13} aria-hidden /> Rebutjada{qui ? ` per ${qui}` : ""} {quan}
        </p>
        {p.motiuRebuig && <p className="mt-2 pl-18 text-text-secondary break-words">Motiu: {p.motiuRebuig}</p>}
      </div>
    );
  }
  return <p className="text-[12px] text-text-tertiary">Substituïda per una proposta més recent.</p>;
}

// ─── Detall ──────────────────────────────────────────────────────────────────

type Vista = "preview" | "novetats" | "json";

function PropostaDetallVista({
  id,
  refsBase,
  potRevisar,
  onTanca,
}: {
  id: string;
  refsBase: Omit<AnalisiRefs, "dataRef" | "pleId">;
  potRevisar: boolean;
  onTanca: () => void;
}) {
  const q = useProposta(id);
  const [vista, setVista] = useState<Vista>("preview");
  const p = q.data;

  const refs: AnalisiRefs = useMemo(
    () => ({ ...refsBase, pleId: p?.pleId ?? null, dataRef: p?.pleId ? dataDePle(refsBase.plens?.get(p.pleId)) : null }),
    [refsBase, p?.pleId],
  );

  if (q.isLoading) return <SkeletonTargetes n={2} alt={140} />;
  if (q.isError || !p) {
    const noTrobada = q.error instanceof PlensApiError && q.error.status === 404;
    return noTrobada ? (
      <EmptyState icon={<Inbox size={20} />} title="No s'ha trobat aquesta proposta" text="Potser s'ha eliminat o l'enllaç no és correcte." />
    ) : (
      <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} titol="No s'ha pogut carregar la proposta" />
    );
  }

  const pleNorm = p.fase === "PLE" ? normalitzaAnalisi(p.contingut) : null;
  const potComparar = p.fase === "PLE" && !!p.analisiVigent && !!pleNorm;
  const vistes: Array<{ id: Vista; label: string; icon: React.ReactNode }> = [
    { id: "preview", label: "Previsualització", icon: <Eye size={13} aria-hidden /> },
    ...(potComparar ? [{ id: "novetats" as const, label: "Novetats respecte la vigent", icon: <GitCompareArrows size={13} aria-hidden /> }] : []),
    { id: "json", label: "Veure JSON", icon: <Code2 size={13} aria-hidden /> },
  ];

  return (
    <AnalisiRefsProvider value={refs}>
      <div className="space-y-14 pb-8">
        <div className="flex flex-wrap items-center gap-6">
          <FaseBadge fase={p.fase} />
          <EstatPropostaBadge estat={p.estat} />
          {p.pleId && <PleRef id={p.pleId} />}
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-[12px]">
          <MetaItem label="Model" value={p.model || "No indicat"} />
          <MetaItem label="Enviada per" value={p.autor?.name || "Desconegut"} />
          <MetaItem label="Rebuda" value={`${dataCurta(p.createdAt)} · ${tempsRelatiu(p.createdAt)}`} />
        </dl>

        {p.notes && (
          <div className="rounded-small border border-border bg-surface px-12 py-10">
            <p className={etiquetaCls}>Notes de la IA</p>
            <p className="mt-4 text-[12px] text-text-primary leading-relaxed whitespace-pre-line break-words">{p.notes}</p>
          </div>
        )}

        <Avisos avisos={p.avisos} max={6} fase={p.fase} />

        {p.estat === "PENDENT" && (p.compromisosAfectats?.length ?? 0) > 0 && <CompromisosAfectats items={p.compromisosAfectats!} />}

        {p.estat === "PENDENT" ? (
          <AccionsRevisio p={p} potRevisar={potRevisar} onTanca={onTanca} />
        ) : (
          <div className="rounded-small border border-border bg-surface px-12 py-10">
            <Revisio p={p} />
          </div>
        )}

        <div>
          <div className="inline-flex p-2 rounded-small bg-slate-100 border border-border max-w-full overflow-x-auto hide-scrollbar" role="tablist" aria-label="Vista del contingut">
            {vistes.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={vista === v.id}
                onClick={() => setVista(v.id)}
                className={`inline-flex items-center gap-5 h-[30px] px-10 rounded-[6px] text-[12px] whitespace-nowrap transition-colors ${
                  vista === v.id ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {v.icon} {v.label}
              </button>
            ))}
          </div>
        </div>

        <div role="tabpanel">
          {vista === "json" ? (
            <VistaJson contingut={p.contingut} />
          ) : vista === "novetats" && potComparar ? (
            <NovetatsAnalisi nova={pleNorm!.analisi} vigent={normalitzaAnalisi(p.analisiVigent)?.analisi ?? (p.analisiVigent as AnalisiPle)} />
          ) : p.fase === "PLE" ? (
            pleNorm ? <AnalisiPleVista analisi={pleNorm.analisi} v1={pleNorm.v1} idPrefix="qp" /> : <ContingutIllegible />
          ) : p.fase === "TRANSCRIPCIO" ? (
            <TranscripcioVista contingut={p.contingut as CorreccioTranscripcio} previsualitzacio={p.previsualitzacio ?? null} />
          ) : p.fase === "MULTI" ? (
            <AnalisiMultiVista analisi={p.contingut} />
          ) : (
            <SeguimentVista s={p.contingut as Seguiment} />
          )}
        </div>
      </div>
    </AnalisiRefsProvider>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className={etiquetaCls}>{label}</dt>
      <dd className="mt-2 text-text-primary truncate" title={value}>
        {value}
      </dd>
    </div>
  );
}

function ContingutIllegible() {
  return <p className="text-[13px] text-text-secondary">No es pot mostrar el contingut en format llegible. Consulta&apos;l a «Veure JSON».</p>;
}

function VistaJson({ contingut }: { contingut: unknown }) {
  const { success, error } = useToast();
  const text = useMemo(() => JSON.stringify(contingut, null, 2), [contingut]);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={async () => ((await copiaText(text)) ? success("JSON copiat") : error("No s'ha pogut copiar"))}
        className="absolute top-8 right-8 inline-flex items-center gap-5 h-[30px] px-10 rounded-small bg-slate-800 text-white text-[12px] font-semibold hover:bg-slate-700"
      >
        <Copy size={12} aria-hidden /> Copia
      </button>
      <pre className="max-h-[60vh] overflow-auto rounded-small bg-slate-900 text-slate-100 text-[11px] leading-relaxed p-12 pt-44 font-mono whitespace-pre" tabIndex={0} aria-label="Contingut en JSON">
        {text}
      </pre>
    </div>
  );
}

// ─── Acceptar / rebutjar ─────────────────────────────────────────────────────

function queFaAcceptar(p: PropostaDetall): string[] {
  const n = (k: string) => p.recompte[k] ?? 0;
  if (p.fase === "PLE") {
    const out = [`Passarà a ser l'anàlisi del ple${p.pleTitol ? ` «${p.pleTitol}»` : ""} i es mostrarà al visor i a les estadístiques.`];
    if (p.analisiVigent) out.push("L'anàlisi que hi ha ara s'arxivarà (no es perd).");
    if (n("compromisos")) out.push(`Es registraran ${plural(n("compromisos"), "compromisos")} a la pestanya Compromisos per fer-ne el seguiment.`);
    return out;
  }
  if (p.fase === "TRANSCRIPCIO") {
    const total = Object.values(p.recompte).reduce((a, b) => a + b, 0);
    const detall = Object.entries(p.recompte)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => pluralCorreccio(v, k))
      .join(", ");
    const ambAvis = (p.previsualitzacio ?? []).filter((c) => c.avis).length;
    const out = [
      `La transcripció actual${p.pleTitol ? ` del ple «${p.pleTitol}»` : ""} s'arxivarà amb les seves assignacions de parlants: no es perd res.`,
      `S'aplicaran ${total === 1 ? "1 correcció" : `${total} correccions`}${detall ? ` (${detall})` : ""}.`,
      "Les atribucions de torns, les estadístiques de temps de paraula i l'índex de cerca s'actualitzaran amb el text corregit.",
    ];
    if (ambAvis) out.push(`${ambAvis === 1 ? "1 correcció té" : `${ambAvis} correccions tenen`} un avís: si alguna no es pot aplicar, no es canviarà res i se t'indicarà quina és.`);
    out.push("Després, et recomanem demanar l'anàlisi del ple (fase PLE) sobre la transcripció corregida.");
    return out;
  }
  const afectats = p.compromisosAfectats ?? [];
  const canvien = afectats.filter((c) => c.accio === "APLICA" && c.estatNou !== c.estatActual).length;
  const conflictes = afectats.filter((c) => c.conflicteManual).length;
  const compromisos: string[] = [];
  if (afectats.length) {
    compromisos.push(
      canvien
        ? `Actualitzarà l'estat de ${canvien === 1 ? "1 compromís" : `${canvien} compromisos`} i cada verificació s'afegirà al seu historial de seguiment.`
        : "Les verificacions s'afegiran a l'historial dels compromisos (cap no en canvia l'estat).",
    );
    if (conflictes) compromisos.push(`${conflictes === 1 ? "1 compromís s'ha" : `${conflictes} compromisos s'han`} revisat a mà després que arribés la proposta: es desarà a l'historial però no se'n canviarà l'estat.`);
  }
  if (p.fase === "MULTI") {
    return ["Passarà a ser l'anàlisi transversal vigent del municipi (pestanya «Anàlisi transversal»).", "L'anterior es conservarà a l'historial de versions.", ...compromisos, "Clio en congelarà els indicadors calculats per poder-los comparar amb la versió següent."];
  }
  return compromisos.length ? compromisos : [`S'actualitzarà l'estat de ${plural(n("verificacions"), "compromisos")} i cada verificació s'afegirà al seu historial de seguiment.`];
}

function AccionsRevisio({ p, potRevisar, onTanca }: { p: PropostaDetall; potRevisar: boolean; onTanca: () => void }) {
  const { success, error: toastError } = useToast();
  const revisa = useRevisaProposta();
  const [confirma, setConfirma] = useState<"acceptar" | "rebutjar" | null>(null);
  const [motiu, setMotiu] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const passos = queFaAcceptar(p);

  async function executa(accio: "acceptar" | "rebutjar") {
    setErrorMsg(null);
    try {
      await revisa.mutateAsync({ id: p.id, accio, motiu: accio === "rebutjar" ? motiu.trim() : undefined });
      setConfirma(null);
      setMotiu("");
      success(accio === "rebutjar" ? "Proposta rebutjada" : p.fase === "TRANSCRIPCIO" ? "Correccions aplicades a la transcripció" : "Anàlisi acceptada i aplicada");
      onTanca();
    } catch (e) {
      const msg =
        e instanceof PlensApiError && e.status === 403
          ? "No tens permís per revisar anàlisis IA"
          : e instanceof PlensApiError && e.status === 409
            ? /revisa/i.test(e.message)
              ? "Aquesta proposta ja s'ha revisat. Actualitza la llista."
              : e.message
            : e instanceof Error
              ? e.message
              : "No s'ha pogut completar l'acció";
      setErrorMsg(msg);
      toastError(msg);
    }
  }

  return (
    <section aria-labelledby="qp-accions-t" className="rounded-card border border-brand/20 bg-brand-light/40 p-12 sm:p-14 space-y-10">
      <h3 id="qp-accions-t" className="text-[13px] font-semibold text-text-primary">
        Què passarà si l&apos;acceptes
      </h3>
      <ul className="space-y-4">
        {passos.map((t, i) => (
          <li key={i} className="flex items-start gap-6 text-[12px] text-text-secondary leading-relaxed">
            <ArrowRight size={12} className="mt-[3px] shrink-0 text-brand" aria-hidden /> {t}
          </li>
        ))}
      </ul>
      {potRevisar ? (
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-2">
          <ActionButton variant="secondary" onClick={() => setConfirma("rebutjar")} className="text-red-700">
            <X size={14} aria-hidden /> Rebutja
          </ActionButton>
          <ActionButton variant="success" onClick={() => setConfirma("acceptar")}>
            <Check size={14} aria-hidden /> Accepta
          </ActionButton>
        </div>
      ) : (
        <p className="text-[12px] text-text-tertiary">Cal el permís «Validar anàlisis IA» per acceptar-la o rebutjar-la.</p>
      )}

      <Modal open={confirma === "acceptar"} onClose={() => setConfirma(null)} title={p.fase === "TRANSCRIPCIO" ? "Aplicar aquestes correccions?" : "Acceptar aquesta anàlisi?"} width={480}>
        <div className="space-y-12 text-[13px] text-text-secondary leading-relaxed">
          <ul className="space-y-6">
            {passos.map((t, i) => (
              <li key={i} className="flex items-start gap-8">
                <ArrowRight size={13} className="mt-[4px] shrink-0 text-brand" aria-hidden /> {t}
              </li>
            ))}
          </ul>
          {p.avisos.length > 0 && (
            <p className="flex items-start gap-6 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-10 py-8">
              <AlertTriangle size={13} className="mt-[2px] shrink-0" aria-hidden />
              {p.fase === "TRANSCRIPCIO"
                ? `Té ${p.avisos.length === 1 ? "1 avís" : `${p.avisos.length} avisos`}. Si alguna correcció no es pot aplicar, no es canviarà res.`
                : `Té ${p.avisos.length === 1 ? "1 referència" : `${p.avisos.length} referències`} que Clio no reconeix: es mostraran com a «desconegut».`}
            </p>
          )}
          {errorMsg && <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-8">{errorMsg}</p>}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
            <ActionButton variant="secondary" onClick={() => setConfirma(null)}>Cancel·la</ActionButton>
            <ActionButton variant="success" onClick={() => executa("acceptar")} loading={revisa.isPending}>
              {!revisa.isPending && <Check size={14} aria-hidden />} Accepta i aplica
            </ActionButton>
          </div>
        </div>
      </Modal>

      <Modal open={confirma === "rebutjar"} onClose={() => setConfirma(null)} title="Rebutjar aquesta proposta?" subtitle="No s'aplicarà res. Quedarà arxivada com a rebutjada amb el motiu." width={480}>
        <form
          className="space-y-12"
          onSubmit={(e) => {
            e.preventDefault();
            if (motiu.trim().length >= 3) executa("rebutjar");
          }}
        >
          <label className="block">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">
              Motiu <span className="text-red-600" aria-hidden>*</span>
            </span>
            <textarea
              autoFocus
              required
              minLength={3}
              maxLength={2000}
              rows={4}
              value={motiu}
              onChange={(e) => setMotiu(e.target.value)}
              placeholder="P. ex. atribueix vots al grup equivocat al punt 4"
              className={`${textareaCls} min-h-[96px] resize-y`}
              aria-describedby="qp-motiu-hint"
            />
            <span id="qp-motiu-hint" className="block mt-4 text-[11px] text-text-tertiary">
              L&apos;IA el pot llegir per corregir-se en el següent enviament.
            </span>
          </label>
          {errorMsg && <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-8">{errorMsg}</p>}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
            <ActionButton variant="secondary" onClick={() => setConfirma(null)}>Cancel·la</ActionButton>
            <ActionButton type="submit" variant="danger" loading={revisa.isPending} disabled={motiu.trim().length < 3}>
              {!revisa.isPending && <X size={14} aria-hidden />} Rebutja
            </ActionButton>
          </div>
        </form>
      </Modal>
    </section>
  );
}

// ─── Compromisos que canviaran ───────────────────────────────────────────────

function CompromisosAfectats({ items }: { items: CompromisAfectat[] }) {
  const [tots, setTots] = useState(false);
  const canvien = items.filter((c) => c.accio === "APLICA" && c.estatNou !== c.estatActual).length;
  const visibles = tots ? items : items.slice(0, 6);
  return (
    <section aria-labelledby="qp-afectats-t" className="rounded-card border border-border bg-surface p-12 space-y-8">
      <h3 id="qp-afectats-t" className="text-[13px] font-semibold text-text-primary">
        Actualitzarà l&apos;estat de {canvien === 1 ? "1 compromís" : `${canvien} compromisos`}
      </h3>
      <ul className="divide-y divide-border">
        {visibles.map((c) => (
          <li key={c.id} className="py-6 space-y-3">
            <div className="flex flex-wrap items-center gap-6">
              <span className="text-[11px] font-bold tabular-nums text-text-secondary">{numCompromis(c.numero)}</span>
              <span className="ml-auto inline-flex flex-wrap items-center gap-4">
                <EstatCompromisBadge estat={c.estatActual} />
                <ArrowRight size={12} className="text-text-tertiary" aria-label="passa a" />
                <EstatCompromisBadge estat={c.estatNou} />
              </span>
            </div>
            <p className="text-[12px] text-text-primary line-clamp-2 break-words">{c.text}</p>
            {c.conflicteManual && (
              <p className="flex items-center gap-4 text-[11px] font-semibold text-amber-800">
                <AlertTriangle size={11} aria-hidden /> Revisat a mà després de la proposta: l&apos;estat no canviarà
              </p>
            )}
            {c.accio === "OMET" && <p className="text-[11px] text-text-tertiary">Ja consta igual a l&apos;historial: no es repetirà.</p>}
          </li>
        ))}
      </ul>
      {items.length > 6 && (
        <button type="button" onClick={() => setTots((v) => !v)} aria-expanded={tots} className="min-h-[28px] text-[12px] font-semibold text-text-secondary hover:text-text-primary">
          {tots ? "Mostra'n menys" : `Mostra'ls tots (${items.length})`}
        </button>
      )}
    </section>
  );
}

// ─── Seguiment (fase 4) ──────────────────────────────────────────────────────

function SeguimentVista({ s }: { s: Seguiment }) {
  const cq = useCompromisos();
  const perId = useMemo(() => new Map((cq.data?.items ?? []).map((c) => [c.id, c])), [cq.data]);
  return (
    <ol className="space-y-10">
      {s.verificacions.map((v, i) => (
        <VerificacioItem key={i} v={v} c={perId.get(v.compromisId)} carregant={cq.isLoading} />
      ))}
    </ol>
  );
}

function VerificacioItem({ v, c, carregant }: { v: Seguiment["verificacions"][number]; c: Compromis | undefined; carregant: boolean }) {
  return (
    <li className="bg-surface border border-border rounded-card p-12 space-y-8">
      <div className="flex flex-wrap items-center gap-6">
        <span className="text-[11px] font-bold tabular-nums text-text-secondary tracking-[0.5px]">COMPROMÍS {c ? numCompromis(c.numero) : ""}</span>
        {!c && !carregant && (
          <span className="inline-flex items-center gap-4 text-[11px] font-semibold text-amber-800" title={`Id: ${v.compromisId}`}>
            <AlertTriangle size={11} aria-hidden /> Compromís desconegut
          </span>
        )}
        <span className="ml-auto inline-flex flex-wrap items-center gap-4">
          {c && <EstatCompromisBadge estat={c.estat} />}
          {c && <ArrowRight size={12} className="text-text-tertiary" aria-label="passa a" />}
          <EstatCompromisBadge estat={v.estat} />
        </span>
      </div>
      {c && <p className="text-[13px] font-medium text-text-primary leading-relaxed line-clamp-3 break-words">{c.text}</p>}
      <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line break-words">{v.nota}</p>
      {(v.pleId || v.cita || v.inici != null) && (
        <div className="space-y-6">
          {v.pleId && <PleRef id={v.pleId} />}
          {v.cita ? <Cita text={v.cita} inici={v.inici} pleId={v.pleId} /> : <TempsLink s={v.inici} pleId={v.pleId} />}
        </div>
      )}
    </li>
  );
}
