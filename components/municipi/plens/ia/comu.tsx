"use client";

/**
 * Peces compartides de l'«Anàlisi IA» dels plens: consultes i mutacions de
 * l'API (quarantena, compromisos, anàlisi transversal), etiquetes en català,
 * badges d'estat, resolució de referències (grups, regidors, plens) i
 * l'enllaç de temps que fa saltar el vídeo al moment de cada evidència.
 *
 * Contracte: lib/municipi-plens-ia.ts.
 */

import { createContext, useContext, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, FileText, Layers, ListChecks, Play, RotateCcw, SpellCheck } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import {
  ESTAT_COMPROMIS_LABEL,
  FASE_LABEL,
  analisiPleSchema,
  type AnalisiMulti,
  type AnalisiPle,
  type Compromis,
  type EstatCompromis,
  type EstatProposta,
  type FaseAnalisi,
  type PropostaDetall,
  type PropostaResum,
  type SentitVot,
} from "@/lib/municipi-plens-ia";
import type { PleResum } from "@/lib/municipi-plens";
import { dataReferenciaPle, grupEnData, type GrupMunicipal, type Regidor } from "@/lib/municipi-grups";
import { plensFetch } from "../usePlens";
import type { GrupsIndex } from "../useGrups";
import { AvatarRegidor, GrupChip, colorDeGrup, grupPerClau } from "../regidors-ui";

// ─── API ─────────────────────────────────────────────────────────────────────

export function iaKey(slug: string, ...rest: unknown[]) {
  return ["municipi-plens-ia", slug, ...rest] as const;
}

export interface PropostesResponse {
  items: PropostaResum[];
  potRevisar: boolean;
}

export interface MultiResponse {
  vigent: AnalisiMulti | null;
  acceptadaAt: string | null;
  propostaId: string | null;
}

export function usePropostes(filtres: { estat?: EstatProposta | ""; fase?: FaseAnalisi | "" }) {
  const { slug, apiBase } = useMunicipi();
  const qs = new URLSearchParams();
  if (filtres.estat) qs.set("estat", filtres.estat);
  if (filtres.fase) qs.set("fase", filtres.fase);
  const s = qs.toString();
  return useQuery({
    queryKey: iaKey(slug, "propostes", filtres.estat ?? "", filtres.fase ?? ""),
    queryFn: () => plensFetch<PropostesResponse>(`${apiBase}/plens/ia/propostes${s ? `?${s}` : ""}`),
    // Les propostes arriben des de l'MCP en qualsevol moment
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
    placeholderData: (prev) => prev,
  });
}

export function useProposta(id: string | null) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: iaKey(slug, "proposta", id),
    queryFn: () => plensFetch<PropostaDetall>(`${apiBase}/plens/ia/propostes/${encodeURIComponent(id!)}`),
    enabled: !!id,
    staleTime: 10_000,
  });
}

/** Refresca la quarantena, els compromisos, l'anàlisi transversal i els plens (detall i estadístiques). */
function useRefrescaTot() {
  const { slug } = useMunicipi();
  const qc = useQueryClient();
  return () =>
    qc.invalidateQueries({
      predicate: (q) => {
        const [k, s] = q.queryKey as unknown[];
        return typeof k === "string" && k.startsWith("municipi-ple") && s === slug;
      },
    });
}

export function useRevisaProposta() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const refresca = useRefrescaTot();
  return useMutation({
    mutationFn: ({ id, accio, motiu }: { id: string; accio: "acceptar" | "rebutjar"; motiu?: string }) =>
      plensFetch<PropostaDetall>(`${apiBase}/plens/ia/propostes/${encodeURIComponent(id)}`, {
        method: "POST",
        body: JSON.stringify(motiu ? { accio, motiu } : { accio }),
      }),
    onSuccess: (d) => {
      qc.setQueryData(iaKey(slug, "proposta", d.id), d);
      refresca();
    },
  });
}

export function useCompromisos() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: iaKey(slug, "compromisos"),
    queryFn: () => plensFetch<{ items: Compromis[] }>(`${apiBase}/plens/ia/compromisos`),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useEditaCompromis() {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; estat?: EstatCompromis; nota?: string; dataPrevista?: string | null }) =>
      plensFetch<Compromis>(`${apiBase}/plens/ia/compromisos/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: (c) => {
      qc.setQueryData<{ items: Compromis[] }>(iaKey(slug, "compromisos"), (d) => (d ? { items: d.items.map((x) => (x.id === c.id ? c : x)) } : d));
      qc.invalidateQueries({ queryKey: iaKey(slug, "compromisos") });
    },
  });
}

export function useMulti() {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: iaKey(slug, "multi"),
    queryFn: () => plensFetch<MultiResponse>(`${apiBase}/plens/ia/multi`),
    staleTime: 60_000,
  });
}

// ─── Normalització (v2 o v1 antiga) ──────────────────────────────────────────

/**
 * Converteix l'anàlisi guardada en una AnalisiPle v2 completa (amb els valors
 * per defecte). La v1 antiga ({ resum, temes, votacions, acords }) s'adapta.
 * null si no es pot llegir.
 */
export function normalitzaAnalisi(raw: unknown): { analisi: AnalisiPle; v1: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.versio === 2) {
    const r = analisiPleSchema.safeParse(raw);
    if (r.success) return { analisi: r.data, v1: false };
    // Validada en enviar-la: si ara falla (p. ex. un límit nou), la mostrem igualment
    return { analisi: { ...buida(), ...(o as Partial<AnalisiPle>) } as AnalisiPle, v1: false };
  }
  const arr = <T,>(k: string): T[] => (Array.isArray(o[k]) ? (o[k] as T[]) : []);
  type V1Vot = { punt?: string; resultat?: string; vots?: Record<string, string>; inici?: number };
  const resultats = ["APROVAT", "REBUTJAT", "RETIRAT", "AJORNAT", "ALTRE"];
  return {
    v1: true,
    analisi: {
      ...buida(),
      resum: typeof o.resum === "string" ? o.resum : "",
      temes: arr<{ titol?: string; inici?: number; fi?: number }>("temes")
        .filter((t) => typeof t?.titol === "string")
        .map((t) => ({ titol: t.titol!, inici: t.inici, fi: t.fi })),
      votacions: arr<V1Vot>("votacions")
        .filter((v) => typeof v?.punt === "string")
        .map((v) => ({
          punt: v.punt!,
          resultat: (resultats.includes(v.resultat ?? "") ? v.resultat : "ALTRE") as AnalisiPle["votacions"][number]["resultat"],
          vots: (v.vots ?? {}) as Record<string, SentitVot>,
          inici: v.inici,
        })),
      acords: arr<{ text?: string; inici?: number }>("acords")
        .filter((a) => typeof a?.text === "string")
        .map((a) => ({ text: a.text!, inici: a.inici })),
    },
  };
}

function buida(): AnalisiPle {
  return {
    versio: 2,
    resum: "",
    punts: [],
    votacions: [],
    acords: [],
    temes: [],
    interaccions: [],
    preguntes: [],
    propostes: [],
    compromisos: [],
    anuncis: [],
    confrontacions: [],
    paraulesClau: [],
    momentsClau: [],
    contradiccions: [],
    limitacions: [],
  };
}

// ─── Etiquetes ───────────────────────────────────────────────────────────────

export const SENTIT_LABEL: Record<SentitVot, string> = {
  FAVOR: "A favor",
  CONTRA: "En contra",
  ABSTENCIO: "Abstenció",
  ABSENT: "Absent",
  DIVIDIT: "Vot dividit",
};

export const SENTIT_CLS: Record<SentitVot, string> = {
  FAVOR: "bg-emerald-50 text-emerald-800 border-emerald-200",
  CONTRA: "bg-red-50 text-red-700 border-red-200",
  ABSTENCIO: "bg-amber-50 text-amber-800 border-amber-200",
  ABSENT: "bg-slate-100 text-slate-600 border-slate-200",
  DIVIDIT: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

export const RESULTAT_LABEL: Record<string, string> = {
  APROVAT: "Aprovat",
  REBUTJAT: "Rebutjat",
  RETIRAT: "Retirat",
  AJORNAT: "Ajornat",
  ALTRE: "Altre resultat",
};

const RESULTAT_CLS: Record<string, string> = {
  APROVAT: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REBUTJAT: "bg-red-50 text-red-700 border-red-200",
  RETIRAT: "bg-slate-100 text-slate-600 border-slate-200",
  AJORNAT: "bg-amber-50 text-amber-800 border-amber-200",
  ALTRE: "bg-slate-100 text-slate-600 border-slate-200",
};

export const POSTURA_LABEL: Record<string, string> = {
  DEFENSA: "Defensen",
  CRITICA: "Critiquen",
  QUESTIONA: "Qüestionen",
  NEUTRAL: "Posició neutral",
};

export const POSTURA_CLS: Record<string, { dot: string; text: string }> = {
  DEFENSA: { dot: "bg-emerald-500", text: "text-emerald-800" },
  CRITICA: { dot: "bg-red-500", text: "text-red-700" },
  QUESTIONA: { dot: "bg-amber-500", text: "text-amber-800" },
  NEUTRAL: { dot: "bg-slate-400", text: "text-slate-600" },
};

export const TIPUS_PUNT_LABEL: Record<string, string> = {
  MOCIO: "Moció",
  PROPOSTA: "Proposta",
  DICTAMEN: "Dictamen",
  PREGUNTA: "Pregunta",
  INFORMACIO: "Informació",
  PRESSUPOST: "Pressupost",
  ORDENANCA: "Ordenança",
  ALTRE: "Altre",
};

export const TIPUS_INTERACCIO_LABEL: Record<string, string> = {
  REPLICA: "Rèplica",
  PREGUNTA: "Pregunta",
  "AL·LUSIO": "Al·lusió",
  INTERRUPCIO: "Interrupció",
  ACORD: "Acord",
  RETRET: "Retret",
};

export const TIPUS_COMPROMIS_LABEL: Record<string, string> = {
  TEMPORAL: "Amb termini",
  PRESSUPOSTARI: "Pressupostari",
  NORMATIU: "Normatiu",
  OBRA: "Obra",
  SERVEI: "Servei",
  ALTRE: "Altre",
};

export const ESTAT_COMPROMIS_CLS: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "bg-amber-50 text-amber-800 border-amber-200",
  EN_CURS: "bg-sky-50 text-sky-800 border-sky-200",
  COMPLERT: "bg-emerald-50 text-emerald-800 border-emerald-200",
  PARCIAL: "bg-teal-50 text-teal-800 border-teal-200",
  INCOMPLERT: "bg-red-50 text-red-700 border-red-200",
  DESCARTAT: "bg-slate-100 text-slate-600 border-slate-200",
};

export const ESTAT_COMPROMIS_DOT: Record<EstatCompromis, string> = {
  PENDENT_VERIFICACIO: "bg-amber-400",
  EN_CURS: "bg-sky-500",
  COMPLERT: "bg-emerald-500",
  PARCIAL: "bg-teal-500",
  INCOMPLERT: "bg-red-500",
  DESCARTAT: "bg-slate-400",
};

export const ESTAT_PROPOSTA_LABEL: Record<EstatProposta, string> = {
  PENDENT: "Pendent de revisió",
  ACCEPTADA: "Acceptada",
  REBUTJADA: "Rebutjada",
  SUBSTITUIDA: "Substituïda",
};

const ESTAT_PROPOSTA_CLS: Record<EstatProposta, string> = {
  PENDENT: "bg-amber-50 text-amber-800 border-amber-200",
  ACCEPTADA: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REBUTJADA: "bg-red-50 text-red-700 border-red-200",
  SUBSTITUIDA: "bg-slate-100 text-slate-600 border-slate-200",
};

export const FASE_CURT: Record<FaseAnalisi, string> = {
  PLE: "Ple",
  MULTI: "Transversal",
  SEGUIMENT: "Seguiment",
  TRANSCRIPCIO: "Transcripció",
};

const FASE_META: Record<FaseAnalisi, { cls: string; icon: typeof FileText }> = {
  PLE: { cls: "bg-brand-light text-brand border-brand/20", icon: FileText },
  MULTI: { cls: "bg-violet-50 text-violet-700 border-violet-200", icon: Layers },
  SEGUIMENT: { cls: "bg-sky-50 text-sky-800 border-sky-200", icon: ListChecks },
  TRANSCRIPCIO: { cls: "bg-teal-50 text-teal-800 border-teal-200", icon: SpellCheck },
};

/** Noms (singular, plural) dels elements dels recomptes i de les seccions. */
export const ELEMENT_NOM: Record<string, [string, string]> = {
  punts: ["punt", "punts"],
  votacions: ["votació", "votacions"],
  acords: ["acord", "acords"],
  temes: ["tema", "temes"],
  preguntes: ["pregunta", "preguntes"],
  propostes: ["proposta", "propostes"],
  compromisos: ["compromís", "compromisos"],
  anuncis: ["anunci", "anuncis"],
  interaccions: ["interacció", "interaccions"],
  confrontacions: ["confrontació", "confrontacions"],
  momentsClau: ["moment clau", "moments clau"],
  contradiccions: ["contradicció", "contradiccions"],
  paraulesClau: ["paraula clau", "paraules clau"],
  verificacions: ["verificació", "verificacions"],
  limitacions: ["limitació", "limitacions"],
  evolucioPosicionament: ["evolució de posicionament", "evolucions de posicionament"],
  coincidenciesVot: ["coincidència de vot", "coincidències de vot"],
  sintoniaGovernOposicio: ["sintonia govern-oposició", "sintonies govern-oposició"],
  temesPrioritaris: ["grup amb temes prioritaris", "grups amb temes prioritaris"],
  evolucioDiscurs: ["evolució del discurs", "evolucions del discurs"],
  regidorsActius: ["regidor actiu", "regidors actius"],
  temesRecurrents: ["tema recurrent", "temes recurrents"],
  evolucioConfrontacio: ["evolució de la confrontació", "evolucions de la confrontació"],
  canvisPrioritats: ["canvi de prioritats", "canvis de prioritats"],
  seguimentCompromisos: ["balanç de compromisos", "balanços de compromisos"],
  propostesRecuperades: ["proposta recuperada", "propostes recuperades"],
  canvisVot: ["canvi de vot", "canvis de vot"],
  canvisDiscurs: ["canvi de discurs", "canvis de discurs"],
  cronologia: ["fita", "fites"],
  aliances: ["aliança", "aliances"],
};

export function plural(n: number, clau: string): string {
  const nom = ELEMENT_NOM[clau];
  if (!nom) return `${n} ${clau}`;
  return `${n} ${n === 1 ? nom[0] : nom[1]}`;
}

export function numCompromis(n: number): string {
  return `#${String(Math.max(0, Math.floor(n))).padStart(3, "0")}`;
}

/** 5027 → "01:23:47" (format de l'evidència dels compromisos) */
export function tempsLlarg(segons: number): string {
  const s = Math.max(0, Math.floor(segons));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** 3725 → "1:02:05"; 65 → "1:05" */
export function tempsCurt(segons: number): string {
  const s = Math.max(0, Math.floor(segons));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ""}${h ? String(m).padStart(2, "0") : m}:${String(sec).padStart(2, "0")}`;
}

/** Durada llegible: 750 → "12 min"; 4000 → "1 h 07 min" */
export function durada(segons: number): string {
  const min = Math.round(segons / 60);
  if (min < 1) return `${Math.max(1, Math.round(segons))} s`;
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Data (YYYY-MM-DD o ISO) en format curt català, en UTC (les dates sense hora no es desplacen). */
export function dataCurta(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!d) return "";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00Z` : d);
  if (Number.isNaN(date.getTime())) return d;
  return date.toLocaleDateString("ca-ES", { ...opts, timeZone: "UTC" });
}

/** Dies des d'avui fins a la data (negatiu = passada). */
export function diesFins(d: string | null | undefined, ara = Date.now()): number | null {
  if (!d) return null;
  const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T23:59:59Z` : d).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - ara) / 86_400_000);
}

// ─── Badges ──────────────────────────────────────────────────────────────────

const badgeBase = "inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border whitespace-nowrap";

export function FaseBadge({ fase }: { fase: FaseAnalisi }) {
  const m = FASE_META[fase] ?? FASE_META.PLE;
  const Icon = m.icon;
  return (
    <span className={`${badgeBase} ${m.cls}`} title={FASE_LABEL[fase]}>
      <Icon size={11} aria-hidden /> {FASE_CURT[fase] ?? fase}
    </span>
  );
}

export function EstatPropostaBadge({ estat }: { estat: EstatProposta }) {
  return (
    <span className={`${badgeBase} ${ESTAT_PROPOSTA_CLS[estat] ?? ESTAT_PROPOSTA_CLS.SUBSTITUIDA}`}>
      {estat === "PENDENT" && <span className="w-[6px] h-[6px] rounded-full bg-amber-500" aria-hidden />}
      {ESTAT_PROPOSTA_LABEL[estat] ?? estat}
    </span>
  );
}

export function EstatCompromisBadge({ estat, className = "" }: { estat: EstatCompromis; className?: string }) {
  return (
    <span className={`${badgeBase} ${ESTAT_COMPROMIS_CLS[estat] ?? ESTAT_COMPROMIS_CLS.DESCARTAT} ${className}`}>
      <span className={`w-[6px] h-[6px] rounded-full ${ESTAT_COMPROMIS_DOT[estat] ?? "bg-slate-400"}`} aria-hidden />
      {ESTAT_COMPROMIS_LABEL[estat] ?? estat}
    </span>
  );
}

export function ResultatBadge({ resultat, unanimitat }: { resultat: string; unanimitat?: boolean }) {
  return (
    <span className={`${badgeBase} ${RESULTAT_CLS[resultat] ?? RESULTAT_CLS.ALTRE}`}>
      {RESULTAT_LABEL[resultat] ?? resultat}
      {unanimitat && <span className="font-medium opacity-80">· per unanimitat</span>}
    </span>
  );
}

export function TipusBadge({ text }: { text: string }) {
  return <span className={`${badgeBase} bg-background text-text-secondary border-border font-medium`}>{text}</span>;
}

// ─── Referències (grups, regidors, plens) ────────────────────────────────────

export interface AnalisiRefs {
  index: GrupsIndex;
  /** Data de referència per al grup de cada regidor (historial); null = grup actual */
  dataRef: Date | null;
  basePath: string;
  /** Ple de l'anàlisi (per als enllaços de temps sense pleId explícit) */
  pleId: string | null;
  /** Si hi ha reproductor a la pàgina: salta-hi en lloc de navegar */
  onSeek?: (segons: number) => void;
  plens?: Map<string, PleResum>;
}

const RefsCtx = createContext<AnalisiRefs | null>(null);
export const AnalisiRefsProvider = RefsCtx.Provider;

export function useRefs(): AnalisiRefs {
  const r = useContext(RefsCtx);
  if (!r) throw new Error("useRefs fora d'AnalisiRefsProvider");
  return r;
}

export function useGrupRef(id: string | null | undefined): GrupMunicipal | null {
  const { index } = useRefs();
  return grupPerClau(id ?? null, index);
}

/** Grup del regidor en la data indicada (o la de referència de l'anàlisi). */
export function grupDeRegidor(refs: AnalisiRefs, r: Regidor | undefined, data?: Date | null): GrupMunicipal | null {
  if (!r) return null;
  return grupPerClau(grupEnData(r, data === undefined ? refs.dataRef : data), refs.index);
}

export function nomGrup(refs: AnalisiRefs, id: string | null | undefined): string {
  if (!id) return "Sense grup";
  const g = grupPerClau(id, refs.index);
  return g ? g.sigles || g.nom : "Grup desconegut";
}

export function nomRegidor(refs: AnalisiRefs, id: string | null | undefined): string {
  if (!id) return "";
  return refs.index.regidorPerId.get(id)?.nom ?? "Regidor/a desconegut/da";
}

export function titolPle(p: PleResum | undefined): string {
  if (!p) return "Ple desconegut";
  const data = p.dataPle ? dataCurta(p.dataPle) : p.periodeAny && p.periodeMes ? `${p.periodeMes}/${p.periodeAny}` : "";
  return [data, p.titol].filter(Boolean).join(" · ") || `Vídeo ${p.youtubeId}`;
}

/** Mapa id → ple a partir de la llista, i data de referència d'un ple. */
export function usePlensMap(items: PleResum[] | undefined) {
  return useMemo(() => new Map((items ?? []).map((p) => [p.id, p])), [items]);
}

export function dataDePle(p: PleResum | undefined): Date | null {
  return p ? dataReferenciaPle(p) : null;
}

/** Xip de grup (color + sigles); els ids desconeguts es marquen. */
export function GrupRef({ id, className = "" }: { id: string | null | undefined; className?: string }) {
  const g = useGrupRef(id);
  if (id && !g) {
    return (
      <span title={`Id: ${id}`} className={`inline-flex items-center gap-4 text-[11px] font-semibold text-amber-800 ${className}`}>
        <AlertTriangle size={11} aria-hidden /> Grup desconegut
      </span>
    );
  }
  return <GrupChip grup={g} className={className} />;
}

/** Avatar + nom + grup (en la data de referència) d'un regidor. */
export function RegidorRef({ id, size = 22, mostraGrup = true, data }: { id: string | null | undefined; size?: number; mostraGrup?: boolean; data?: Date | null }) {
  const refs = useRefs();
  if (!id) return null;
  const r = refs.index.regidorPerId.get(id);
  if (!r) {
    return (
      <span title={`Id: ${id}`} className="inline-flex items-center gap-4 text-[12px] font-semibold text-amber-800">
        <AlertTriangle size={12} aria-hidden /> Regidor/a desconegut/da
      </span>
    );
  }
  const g = grupDeRegidor(refs, r, data);
  return (
    <span className="inline-flex items-center gap-6 min-w-0 max-w-full align-middle">
      <AvatarRegidor regidor={r} grup={g} size={size} />
      <span className="text-[12px] font-semibold text-text-primary truncate">{r.nom}</span>
      {mostraGrup && g && <span className="text-[11px] text-text-tertiary whitespace-nowrap">{g.sigles || g.nom}</span>}
    </span>
  );
}

/** Qui: el regidor si n'hi ha, si no el grup. */
export function QuiRef({ regidorId, grupId, size = 22 }: { regidorId?: string | null; grupId?: string | null; size?: number }) {
  if (regidorId) return <RegidorRef id={regidorId} size={size} />;
  if (grupId) return <GrupRef id={grupId} />;
  return null;
}

/** Enllaç a un ple (fase 2 / seguiment). */
export function PleRef({ id }: { id: string }) {
  const { basePath, plens } = useRefs();
  const p = plens?.get(id);
  return (
    <Link
      href={`${basePath}/plens/${encodeURIComponent(id)}`}
      className={`inline-flex items-center gap-4 h-[24px] px-8 rounded-pill border text-[11px] font-medium whitespace-nowrap transition-colors ${
        p ? "border-border bg-surface text-text-secondary hover:text-brand hover:border-brand/30" : "border-amber-200 bg-amber-50 text-amber-800"
      }`}
      title={p ? undefined : `Id: ${id}`}
    >
      <FileText size={11} aria-hidden /> {titolPle(p)}
    </Link>
  );
}

/** Vot d'un grup: color del grup + sentit acolorit (verd, vermell, ambre, gris). */
export function VotChip({ grupId, sentit }: { grupId: string; sentit: SentitVot }) {
  const refs = useRefs();
  const g = grupPerClau(grupId, refs.index);
  const nom = g ? g.sigles || g.nom : "Grup desconegut";
  return (
    <span
      className={`inline-flex items-center gap-5 h-[24px] pl-6 pr-8 rounded-pill border text-[11px] font-semibold ${SENTIT_CLS[sentit] ?? SENTIT_CLS.ABSENT}`}
      title={g ? undefined : `Id: ${grupId}`}
    >
      <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: colorDeGrup(g) }} aria-hidden />
      <span className="text-text-primary">{nom}</span>
      <span aria-hidden>·</span>
      {SENTIT_LABEL[sentit] ?? sentit}
    </span>
  );
}

// ─── Temps (salta al vídeo o obre el ple en aquell moment) ───────────────────

export function TempsLink({ s, pleId, className = "" }: { s: number | null | undefined; pleId?: string | null; className?: string }) {
  const refs = useRefs();
  if (s == null || !Number.isFinite(s)) return null;
  const desti = pleId ?? refs.pleId;
  const cls = `inline-flex items-center gap-3 h-[32px] sm:h-[24px] px-6 rounded-[6px] text-[11px] font-semibold tabular-nums whitespace-nowrap text-brand bg-brand-light/70 hover:bg-brand-light hover:text-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${className}`;
  const text = tempsCurt(s);
  if (refs.onSeek && (!pleId || pleId === refs.pleId)) {
    return (
      <button type="button" onClick={() => refs.onSeek!(s)} className={cls} aria-label={`Reprodueix el vídeo des de ${text}`}>
        <Play size={10} className="fill-current" aria-hidden /> {text}
      </button>
    );
  }
  if (!desti) return <span className="text-[11px] tabular-nums text-text-tertiary">{text}</span>;
  return (
    <Link href={`${refs.basePath}/plens/${encodeURIComponent(desti)}?t=${Math.floor(s)}`} className={cls} aria-label={`Obre el vídeo del ple a ${text}`}>
      <Play size={10} className="fill-current" aria-hidden /> {text}
    </Link>
  );
}

/** Cita literal amb el seu moment del vídeo. */
export function Cita({ text, inici, pleId }: { text?: string | null; inici?: number | null; pleId?: string | null }) {
  if (!text && inici == null) return null;
  return (
    <div className="flex items-start gap-8">
      {text ? (
        <blockquote className="flex-1 min-w-0 border-l-2 border-border pl-8 text-[12px] italic text-text-secondary leading-relaxed break-words">
          «{text}»
        </blockquote>
      ) : (
        <span className="flex-1" />
      )}
      <TempsLink s={inici} pleId={pleId} className="shrink-0" />
    </div>
  );
}

// ─── Indicadors ──────────────────────────────────────────────────────────────

/** Barra 0…1 (o −1…1 si `divergent`), amb el valor en text per als lectors de pantalla. */
export function Indicador({
  label,
  value,
  divergent = false,
  extrems,
  colorCls = "bg-brand",
}: {
  label: string;
  value: number | undefined;
  divergent?: boolean;
  /** Etiquetes dels extrems [mínim, màxim] */
  extrems?: [string, string];
  colorCls?: string;
}) {
  if (value == null || !Number.isFinite(value)) return null;
  const v = divergent ? Math.max(-1, Math.min(1, value)) : Math.max(0, Math.min(1, value));
  const pct = divergent ? Math.abs(v) * 50 : v * 100;
  const valorText = divergent ? `${v > 0 ? "+" : ""}${v.toFixed(2).replace(".", ",")}` : `${Math.round(v * 100)} %`;
  const cls = divergent ? (v >= 0 ? "bg-emerald-500" : "bg-red-500") : colorCls;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-6 text-[11px]">
        <span className="text-text-secondary truncate">{label}</span>
        <span className="font-semibold tabular-nums text-text-primary">{valorText}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={divergent ? -1 : 0}
        aria-valuemax={1}
        aria-valuenow={Number(v.toFixed(2))}
        aria-valuetext={valorText}
        className="relative mt-3 h-[6px] rounded-full bg-slate-100 overflow-hidden"
      >
        {divergent && <span className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-slate-300" aria-hidden />}
        <span
          className={`absolute top-0 bottom-0 rounded-full ${cls} transition-all motion-reduce:transition-none`}
          style={divergent ? (v >= 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }) : { left: 0, width: `${Math.max(2, pct)}%` }}
        />
      </div>
      {extrems && (
        <div className="flex justify-between mt-2 text-[10px] text-text-tertiary" aria-hidden>
          <span>{extrems[0]}</span>
          <span>{extrems[1]}</span>
        </div>
      )}
    </div>
  );
}

// ─── Seccions plegables ──────────────────────────────────────────────────────

export function Seccio({
  id,
  titol,
  icon,
  n,
  obert,
  onToggle,
  accions,
  className = "scroll-mt-[16px]",
  children,
}: {
  id: string;
  /** Classes addicionals (p. ex. el marge de desplaçament sota un reproductor enganxat) */
  className?: string;
  titol: string;
  icon?: React.ReactNode;
  n?: number;
  obert: boolean;
  onToggle: () => void;
  accions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const cosId = useId();
  return (
    <section id={id} aria-labelledby={`${id}-t`} className={`bg-surface border border-border rounded-card shadow-card ${className}`}>
      <div className="flex items-center gap-8 pr-8">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={obert}
          aria-controls={cosId}
          className="flex-1 min-w-0 flex items-center gap-8 px-14 py-10 min-h-[44px] text-left rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40"
        >
          {icon && <span className="text-text-tertiary shrink-0">{icon}</span>}
          <h3 id={`${id}-t`} className="text-[13px] font-semibold text-text-primary truncate">
            {titol}
          </h3>
          {n != null && <span className="text-[11px] font-semibold tabular-nums text-text-tertiary">{n}</span>}
          <ChevronDown size={14} className={`ml-auto text-text-tertiary shrink-0 transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {accions}
      </div>
      {obert && (
        <div id={cosId} className="px-14 pb-14">
          {children}
        </div>
      )}
    </section>
  );
}

/** Llista amb «Mostra'n més» a partir de `max` elements. */
export function LlistaLimitada<T>({
  items,
  max = 8,
  render,
  className = "space-y-8",
  as: Tag = "ul",
}: {
  items: T[];
  max?: number;
  render: (item: T, i: number) => React.ReactNode;
  className?: string;
  as?: "ul" | "ol";
}) {
  const [tots, setTots] = useState(false);
  const visibles = tots ? items : items.slice(0, max);
  return (
    <>
      <Tag className={className}>{visibles.map((x, i) => render(x, i))}</Tag>
      {items.length > max && (
        <button
          type="button"
          onClick={() => setTots((t) => !t)}
          aria-expanded={tots}
          className="w-full mt-8 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background"
        >
          {tots ? "Mostra'n menys" : `Mostra'ls tots (${items.length})`}
        </button>
      )}
    </>
  );
}

export const etiquetaCls = "text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary";

// ─── Estats de càrrega i error ───────────────────────────────────────────────

export function ErrorCarrega({ error, onRetry, loading, titol = "No s'han pogut carregar les dades" }: { error: unknown; onRetry: () => void; loading?: boolean; titol?: string }) {
  return (
    <EmptyState
      className="border border-border rounded-card bg-surface"
      icon={<AlertTriangle size={20} className="text-red-500" />}
      title={titol}
      text={error instanceof Error ? error.message : undefined}
      action={
        <ActionButton variant="secondary" size="sm" onClick={onRetry} loading={loading}>
          {!loading && <RotateCcw size={13} aria-hidden />} Torna-ho a provar
        </ActionButton>
      }
    />
  );
}

export function SkeletonTargetes({ n = 3, alt = 96 }: { n?: number; alt?: number }) {
  return (
    <div className="space-y-10" aria-busy="true" aria-label="Carregant">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-card p-14 space-y-8 animate-pulse motion-reduce:animate-none" style={{ height: alt }}>
          <div className="h-[14px] w-[40%] rounded bg-slate-100" />
          <div className="h-[10px] w-[70%] rounded bg-slate-100" />
          <div className="h-[10px] w-[55%] rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
