"use client";

/**
 * Consultes (react-query) i adaptadors de les pàgines Agenda, Plens i
 * Comissions cap als «view models» de la capa de visualització
 * (components/parlament/ui/viz).
 */

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AgendaDTO, ComissionsDTO, OrganDTO, SessioDTO, SessioFilaDTO, SessionsDTO } from "@/lib/parlament-sessions-server";
import { tramASlug } from "@/lib/parlament-siap-core";
import { ORGAN_CARREC_LABELS, type OrganCarrec, type OrganTipus } from "@/lib/parlament-sessions-labels";
import type { AgendaEvent, GrupRef, SessioHistorial } from "../ui/viz";

export type { AgendaDTO, ComissionsDTO, OrganDTO, SessioDTO, SessioFilaDTO, SessionsDTO };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
  return r.json();
}

export function useAgenda(apiBase: string, o: { desde: string; dies: number; nostres: boolean }, enabled = true) {
  const qs = new URLSearchParams({ desde: o.desde, dies: String(o.dies), ...(o.nostres && { nostres: "1" }) });
  return useQuery({
    queryKey: ["parlament-agenda", apiBase, qs.toString()],
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    queryFn: () => getJson<AgendaDTO>(`${apiBase}/agenda?${qs}`),
  });
}

export function useSessions(apiBase: string, o: { ambit: "ple" | "comissions"; organ?: string | null; estat?: string | null; pagina: number; nostres?: boolean }) {
  const qs = new URLSearchParams({ ambit: o.ambit, pagina: String(o.pagina) });
  if (o.organ) qs.set("organ", o.organ);
  if (o.estat) qs.set("estat", o.estat);
  if (o.nostres) qs.set("nostres", "1");
  return useQuery({
    queryKey: ["parlament-sessions", apiBase, qs.toString()],
    placeholderData: keepPreviousData,
    queryFn: () => getJson<SessionsDTO>(`${apiBase}/sessions?${qs}`),
  });
}

export function useSessio(apiBase: string, id: string) {
  return useQuery({ queryKey: ["parlament-sessio", apiBase, id], queryFn: () => getJson<SessioDTO>(`${apiBase}/sessions/${id}`) });
}

export function useComissions(apiBase: string, enabled = true) {
  return useQuery({ queryKey: ["parlament-comissions", apiBase], enabled, staleTime: 60_000, queryFn: () => getJson<ComissionsDTO>(`${apiBase}/comissions`) });
}

export function useOrgan(apiBase: string, codi: string) {
  return useQuery({ queryKey: ["parlament-organ", apiBase, codi], queryFn: () => getJson<OrganDTO>(`${apiBase}/comissions/${codi}`) });
}

// ─── Adaptadors ───────────────────────────────────────────────────────────────

/** Tipus d'òrgan del model → clau de color de la capa viz. */
export function organVizKey(tipus: OrganTipus | string | null | undefined, nom?: string): string {
  switch (tipus) {
    case "PLE":
      return "PLE";
    case "MESA":
      return "MESA";
    case "JUNTA_PORTAVEUS":
      return "JP";
    case "DIPUTACIO_PERMANENT":
      return "DP";
    case "PONENCIA":
      return "PONENCIA";
    case "ALTRE":
    case null:
    case undefined:
      return nom ?? "ALTRE";
    default:
      return "COMISSIO";
  }
}

/** Ruta de detall d'una sessió (Plens per al Ple; dins de Comissions per a la resta). */
export function hrefSessio(basePath: string, s: { id: string; organCodi: string }): string {
  return s.organCodi === "46" ? `${basePath}/plens/${s.id}` : `${basePath}/comissions/${s.organCodi}/${s.id}`;
}

export function hrefIniciativa(basePath: string, tram: string): string {
  return `${basePath}/iniciatives/${tramASlug(tram)}`;
}

/** Fila de sessió → esdeveniment de l'agenda. */
export function sessioAEvent(s: SessioFilaDTO & { punts?: Array<{ ordre: number; titol: string; numTrams: string[] }> }, basePath: string): AgendaEvent {
  return {
    id: s.id,
    dia: s.dataLocal,
    hora: s.hora,
    condicio: s.condicio,
    titol: s.organNom,
    organ: { nom: s.organNom, sigla: s.organSigla, tipus: organVizKey(s.organTipus, s.organNom) },
    categoria: "SESSIO",
    lloc: s.lloc,
    caracter: [s.caracter, s.numSessio ? `núm. ${s.numSessio}` : null].filter(Boolean).join(" · ") || null,
    ordreDia: s.punts?.map((p) => ({ ordre: p.ordre, titol: p.titol, numExpedient: p.numTrams[0] ?? null })),
    hiSom: s.nostre,
    directe: false,
    estat: s.estat === "SUSPESA" ? "CANCELLADA" : s.estat === "CELEBRADA" ? "TINGUDA" : "CONVOCADA",
    href: hrefSessio(basePath, s),
  };
}

export function sessioAHistorial(s: SessioFilaDTO, basePath: string): SessioHistorial {
  return {
    id: s.id,
    num: s.numSessio ?? "—",
    data: s.data,
    caracter: s.caracter,
    punts: s.nPunts || s.nAcords || null,
    resum: s.nAcords ? `${s.nAcords} acords` : null,
    videoUrl: s.nVideos ? "1" : null,
    hiSom: s.nostre,
    estat: s.estat === "SUSPESA" ? "CANCELLADA" : s.estat === "CELEBRADA" ? "TINGUDA" : "CONVOCADA",
    href: hrefSessio(basePath, s),
  };
}

export function grupRef(g: { sigles: string | null; nom?: string; color: string | null; propi: boolean } | null | undefined, fallback?: string | null): GrupRef | null {
  if (g) return { label: g.sigles ?? g.nom ?? "", color: g.color ?? "#94a3b8", nom: g.nom, propi: g.propi };
  return fallback ? { label: fallback, color: "#94a3b8", nom: fallback } : null;
}

export function carrecLabel(carrec: OrganCarrec, text?: string | null): string {
  return text || ORGAN_CARREC_LABELS[carrec];
}

/** Format «dimarts 6 d'octubre · 15:00». */
export function dataHoraText(iso: string, hora: string | null, horaText?: string | null): string {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" });
  return `${dia} · ${hora ?? horaText ?? "hora pendent"}`;
}

/** Dilluns (AAAA-MM-DD) de la setmana d'una data local. */
export function dillunsDe(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function sumaDiesIso(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function avuiIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
