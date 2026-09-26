/**
 * RGPD — lògica PURA de les sol·licituds d'interessats (testejada).
 */

import { isValidDni, isValidNie } from "./pii-detector";

export type SollicitudTipus = "ACCES" | "SUPRESSIO" | "RECTIFICACIO";
export type SollicitudEstat = "PENDENT" | "EN_CURS" | "COMPLETADA" | "DENEGADA";
export const SOLLICITUD_TIPUS: readonly SollicitudTipus[] = ["ACCES", "SUPRESSIO", "RECTIFICACIO"];
export const SOLLICITUD_ESTATS: readonly SollicitudEstat[] = ["PENDENT", "EN_CURS", "COMPLETADA", "DENEGADA"];

/** Termini legal de resposta (art. 12.3 RGPD: un mes). */
export const TERMINI_DIES = 30;

export interface SubjecteRgpd {
  email?: string;
  dni?: string;
  nom?: string;
}

export function terminiDes(data: Date, dies = TERMINI_DIES): Date {
  return new Date(data.getTime() + dies * 24 * 60 * 60 * 1000);
}

/** Dies que falten (negatiu si ha vençut), arrodonit cap amunt. */
export function diesRestants(termini: Date | string, now = new Date()): number {
  return Math.ceil((new Date(termini).getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

export function normalizeSubjecte(raw: unknown): { ok: true; value: SubjecteRgpd } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Cal identificar l'interessat" };
  const r = raw as Record<string, unknown>;
  const out: SubjecteRgpd = {};
  if (typeof r.email === "string" && r.email.trim()) {
    const e = r.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) return { ok: false, error: "Correu electrònic invàlid" };
    out.email = e;
  }
  if (typeof r.dni === "string" && r.dni.trim()) {
    const d = r.dni.replace(/[\s.-]/g, "").toUpperCase();
    if (!isValidDni(d) && !isValidNie(d)) return { ok: false, error: "DNI/NIE invàlid" };
    out.dni = d;
  }
  if (typeof r.nom === "string" && r.nom.trim()) {
    const n = r.nom.trim().replace(/\s+/g, " ");
    if (n.length < 3 || n.length > 150) return { ok: false, error: "Nom invàlid" };
    out.nom = n;
  }
  if (!out.email && !out.dni && !out.nom) return { ok: false, error: "Cal indicar almenys correu, DNI o nom" };
  return { ok: true, value: out };
}

/** Termes de cerca de text (Drive, WhatsApp): DNI amb i sense format habitual. */
export function termesCerca(s: SubjecteRgpd): string[] {
  const t = new Set<string>();
  if (s.email) t.add(s.email);
  if (s.nom) t.add(s.nom);
  if (s.dni) {
    t.add(s.dni);
    if (/^\d{8}[A-Z]$/.test(s.dni)) t.add(`${s.dni.slice(0, 8)}-${s.dni.slice(8)}`);
  }
  return Array.from(t);
}

/** Dígits d'un telèfon espanyol com a prefix de JID de WhatsApp ("34612345678"). */
export function phoneToJidPrefix(telefon: string | null | undefined): string | null {
  if (!telefon) return null;
  let d = telefon.replace(/\D/g, "");
  if (d.startsWith("0034")) d = d.slice(2);
  if (d.length === 9) d = `34${d}`;
  return d.length >= 11 ? d : null;
}

/** Fragments (±radi caràcters) al voltant de les primeres aparicions dels termes. */
export function snippets(text: string | null | undefined, termes: string[], max = 3, radi = 120): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const term of termes) {
    const tl = term.toLowerCase();
    let from = 0;
    while (out.length < max) {
      const i = lower.indexOf(tl, from);
      if (i < 0) break;
      const s = Math.max(0, i - radi);
      const e = Math.min(text.length, i + tl.length + radi);
      const frag = `${s > 0 ? "…" : ""}${text.slice(s, e).replace(/\s+/g, " ")}${e < text.length ? "…" : ""}`;
      if (!out.includes(frag)) out.push(frag);
      from = i + tl.length;
    }
  }
  return out.slice(0, max);
}

// ─── Pla de supressió ───────────────────────────────────────────────────────

export type AccioPla = "ELIMINAR" | "ANONIMITZAR" | "REVISAR" | "CONSERVAR";

export interface PasPla {
  model: string;
  id: string;
  descripcio: string;
  accio: AccioPla;
  motiu: string;
}

export interface DadesSubjecte {
  usuaris: Array<{ id: string; email: string; name: string | null }>;
  militants: Array<{ id: string; nom: string; notes: unknown[]; historial: unknown[] }>;
  whatsappContactes: Array<{ id: string; nom: string; jid: string }>;
  whatsappMissatges: Array<{ id: string; jid: string }>;
  driveNodes: Array<{ id: string; nom: string; eliminat: boolean }>;
  auditLogs: Array<{ id: string }>;
}

/**
 * Pla de supressió REVISABLE (art. 17). No s'executa res automàticament: cada
 * pas l'ha de validar i fer una persona (i pot haver-hi obligacions legals de
 * conservació, art. 17.3).
 */
export function buildPlaSupressio(d: DadesSubjecte): PasPla[] {
  const pla: PasPla[] = [];
  for (const u of d.usuaris) {
    pla.push({ model: "User", id: u.id, descripcio: `Compte d'usuari ${u.email}`, accio: "REVISAR", motiu: "Desactivar el compte i reassignar-ne els continguts abans d'eliminar-lo" });
  }
  for (const m of d.militants) {
    pla.push({ model: "MilitantJove", id: m.id, descripcio: `Fitxa de militant "${m.nom}" (${m.notes.length} notes, ${m.historial.length} canvis d'historial)`, accio: "ELIMINAR", motiu: "Dades d'afiliació (categoria especial); les notes i l'historial s'eliminen en cascada" });
  }
  for (const c of d.whatsappContactes) {
    pla.push({ model: "WhatsAppContact", id: c.id, descripcio: `Contacte de WhatsApp "${c.nom}"`, accio: "ELIMINAR", motiu: "Contacte del bot sense base legal un cop retirat el consentiment" });
  }
  if (d.whatsappMissatges.length) {
    pla.push({ model: "WhatsAppMessage", id: d.whatsappMissatges.map((m) => m.id).join(","), descripcio: `${d.whatsappMissatges.length} missatges de WhatsApp`, accio: "ELIMINAR", motiu: "Historial de converses de l'interessat" });
  }
  for (const n of d.driveNodes) {
    pla.push({ model: "DriveNode", id: n.id, descripcio: `Document "${n.nom}"${n.eliminat ? " (a la paperera)" : ""}`, accio: n.eliminat ? "ELIMINAR" : "ANONIMITZAR", motiu: n.eliminat ? "Buidar de la paperera" : "Revisar el document: crear-ne una còpia anonimitzada i eliminar l'original si no cal conservar-lo" });
  }
  if (d.auditLogs.length) {
    pla.push({ model: "AuditLog", id: `${d.auditLogs.length} registres`, descripcio: `${d.auditLogs.length} registres d'auditoria amb el correu de l'interessat`, accio: "CONSERVAR", motiu: "Integritat del registre (ISO 27001 A.8.15, cadena signada) i interès legítim de seguretat: es conserven fins a la retenció establerta" });
  }
  return pla;
}
