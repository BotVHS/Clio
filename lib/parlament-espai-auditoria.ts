/**
 * Auditoria d'un espai parlamentari (Configuració → Auditoria) — part pura.
 *
 * Construeix el filtre Prisma a partir dels paràmetres de la URL. L'abast és
 * SEMPRE l'espai (`espaiId`): cap paràmetre no el pot ampliar ni canviar.
 * Còpia independent de lib/municipi-auditoria.ts amb les categories del Parlament.
 * Testejat a __tests__/parlament-espai-permissions.test.ts.
 */

import type { Prisma } from "@prisma/client";
import { AUDIT_ACTION_LABELS, PARLAMENT_AUDIT_CATEGORIES } from "./audit-labels";

export const AUDITORIA_OUTCOMES = ["SUCCESS", "FAILURE", "ERROR"] as const;
export const AUDITORIA_SEVERITATS = ["DEBUG", "INFO", "WARN", "ERROR", "CRITICAL"] as const;

export interface FiltresAuditoria {
  desde: Date | null;
  fins: Date | null;
  usuari: string | null;
  categoria: string | null;
  recurs: string | null;
  resultat: (typeof AUDITORIA_OUTCOMES)[number] | null;
  severitat: (typeof AUDITORIA_SEVERITATS)[number] | null;
  q: string | null;
}

/** "2026-10-01" → inici del dia (UTC); amb `finalDia`, el darrer mil·lisegon del dia. ISO complet → tal qual. */
export function dataFiltre(v: string | null | undefined, finalDia = false): Date | null {
  if (!v) return null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00.000Z`);
    if (isNaN(d.getTime())) return null;
    return finalDia ? new Date(d.getTime() + 86_400_000 - 1) : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function curt(v: string | null | undefined, max: number): string | null {
  const s = (v ?? "").trim();
  return s ? s.slice(0, max) : null;
}

export function llegirFiltresAuditoria(sp: URLSearchParams): FiltresAuditoria {
  const resultat = sp.get("resultat");
  const severitat = sp.get("severitat");
  const categoria = sp.get("categoria");
  return {
    desde: dataFiltre(sp.get("desde")),
    fins: dataFiltre(sp.get("fins"), true),
    usuari: curt(sp.get("usuari"), 64),
    categoria: categoria && PARLAMENT_AUDIT_CATEGORIES.some((c) => c.id === categoria) ? categoria : null,
    recurs: curt(sp.get("recurs"), 80),
    resultat: (AUDITORIA_OUTCOMES as readonly string[]).includes(resultat ?? "") ? (resultat as FiltresAuditoria["resultat"]) : null,
    severitat: (AUDITORIA_SEVERITATS as readonly string[]).includes(severitat ?? "") ? (severitat as FiltresAuditoria["severitat"]) : null,
    q: curt(sp.get("q"), 120),
  };
}

/** Accions l'etiqueta de les quals conté el text (per cercar «descàrrega», «rol»...). */
function accionsPerEtiqueta(q: string): string[] {
  const n = q.toLocaleLowerCase("ca");
  return Object.entries(AUDIT_ACTION_LABELS)
    .filter(([, label]) => label.toLocaleLowerCase("ca").includes(n))
    .map(([a]) => a);
}

/** Filtre Prisma, sempre dins de l'espai. */
export function filtreAuditoriaWhere(espaiId: string, f: FiltresAuditoria): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  if (f.desde || f.fins) and.push({ timestamp: { ...(f.desde && { gte: f.desde }), ...(f.fins && { lte: f.fins }) } });
  if (f.usuari) and.push({ userId: f.usuari });
  if (f.recurs) and.push({ resource: f.recurs });
  if (f.resultat) and.push({ outcome: f.resultat });
  if (f.severitat) and.push({ severity: f.severitat });
  if (f.categoria) {
    const cat = PARLAMENT_AUDIT_CATEGORIES.find((c) => c.id === f.categoria);
    if (cat) and.push({ OR: cat.prefixes.map((p) => (p.endsWith("_") ? { action: { startsWith: p } } : { action: p })) });
  }
  if (f.q) {
    const perEtiqueta = accionsPerEtiqueta(f.q);
    and.push({
      OR: [
        { action: { contains: f.q, mode: "insensitive" } },
        { resource: { contains: f.q, mode: "insensitive" } },
        { resourceId: { contains: f.q, mode: "insensitive" } },
        { userEmail: { contains: f.q, mode: "insensitive" } },
        { ipAddress: { contains: f.q, mode: "insensitive" } },
        ...(perEtiqueta.length ? [{ action: { in: perEtiqueta } }] : []),
      ],
    });
  }
  // L'espai va a part i al final: cap filtre no el pot substituir
  return and.length ? { AND: [...and, { espaiId }] } : { espaiId };
}

/** Paràmetres actius (per desar-los a l'event de consulta/exportació). */
export function resumFiltres(f: FiltresAuditoria): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === null || v === undefined) continue;
    out[k] = v instanceof Date ? v.toISOString() : k === "q" ? `${String(v).length} caràcters` : String(v);
  }
  return out;
}

// ─── Estadístiques ────────────────────────────────────────────────────────────

export interface EstadistiquesAuditoria {
  total: number;
  /** Comptatge per dia (YYYY-MM-DD, UTC), del més antic al més recent, dies buits inclosos */
  perDia: Array<{ dia: string; n: number; fallades: number }>;
  topUsuaris: Array<{ userId: string | null; email: string | null; n: number }>;
  fallades: number;
  denegacions: number;
  usuarisActius: number;
  /** Cert si s'han hagut de retallar els events (massa volum per al període) */
  parcial: boolean;
}

/** Calcula les estadístiques a partir dels events (només els camps necessaris). */
export function calcularEstadistiques(
  events: Array<{ timestamp: Date; userId: string | null; userEmail: string | null; outcome: string; action: string }>,
  desde: Date,
  fins: Date,
  parcial = false
): EstadistiquesAuditoria {
  const dies = new Map<string, { n: number; fallades: number }>();
  const inici = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate());
  const finalDia = Date.UTC(fins.getUTCFullYear(), fins.getUTCMonth(), fins.getUTCDate());
  for (let t = inici, i = 0; t <= finalDia && i < 400; t += 86_400_000, i++) {
    dies.set(new Date(t).toISOString().slice(0, 10), { n: 0, fallades: 0 });
  }
  const usuaris = new Map<string, { userId: string | null; email: string | null; n: number }>();
  let fallades = 0;
  let denegacions = 0;
  for (const e of events) {
    const dia = e.timestamp.toISOString().slice(0, 10);
    const d = dies.get(dia);
    const fallada = e.outcome !== "SUCCESS";
    if (d) {
      d.n++;
      if (fallada) d.fallades++;
    }
    if (fallada) fallades++;
    if (e.action === "PARLAMENT_ACCESS_DENIED" || e.action === "PRIVILEGE_ESCALATION_BLOCKED") denegacions++;
    const k = e.userId ?? e.userEmail ?? "—";
    const u = usuaris.get(k) ?? { userId: e.userId, email: e.userEmail, n: 0 };
    u.n++;
    usuaris.set(k, u);
  }
  return {
    total: events.length,
    perDia: Array.from(dies.entries()).map(([dia, v]) => ({ dia, ...v })),
    topUsuaris: Array.from(usuaris.values()).sort((a, b) => b.n - a.n).slice(0, 5),
    fallades,
    denegacions,
    usuarisActius: usuaris.size,
    parcial,
  };
}

// ─── Tipus de resposta de l'API ───────────────────────────────────────────────

export interface EventAuditoria {
  id: string;
  timestamp: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  actionLabel: string;
  categoria: string | null;
  resource: string;
  resourceLabel: string;
  resourceId: string | null;
  outcome: string;
  severity: string;
  ipAddress: string | null;
  userAgent: string | null;
  details: unknown;
}

export interface AuditoriaResponse {
  events: EventAuditoria[];
  nextCursor: string | null;
  usuaris: Array<{ userId: string; email: string | null }>;
  recursos: string[];
}

export interface AuditoriaStatsResponse {
  stats: EstadistiquesAuditoria;
  desde: string;
  fins: string;
}
