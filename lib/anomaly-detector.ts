/**
 * Alertes d'accés anòmal (exfiltració per un compte intern o compromès).
 * NOMÉS servidor. Les regles (pures) són a lib/anomaly-detector-core.ts.
 *
 * Cada 5 minuts (registerAnomalyCron) es llegeix l'AuditLog recent, s'avaluen
 * les regles i es desa una AlertaSeguretat per cada coincidència nova
 * (`dedupeKey` únic: la mateixa situació no genera una alerta a cada execució).
 * Per a cada alerta nova:
 *  - notificació (campana) a tots els admins actius (tipus SEGURETAT);
 *  - missatge de Telegram si hi ha bot configurat i SECURITY_ALERT_TELEGRAM_CHAT_ID;
 *  - opcional (ANOMALY_AUTO_REVOKE_SESSIONS=1, desactivat per defecte): revocació
 *    de totes les sessions de l'usuari en les regles crítiques.
 *
 * Desactivable amb ANOMALY_DETECTION_ENABLED=false.
 */

import { ROLS_ADMIN } from "./roles";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { notify } from "./notificacions";
import { logger } from "./logger";
import {
  anomalyConfig,
  evaluateRules,
  ipPrefix,
  shouldAutoRevoke,
  uaFamily,
  DOWNLOAD_ACTIONS,
  FILE_ACCESS_ACTIONS,
  REGLA_LABEL,
  SHARE_FAIL_ACTION,
  type AnomalyConfig,
  type AnomalyEvent,
  type Baseline,
  type CandidateAlert,
} from "./anomaly-detector-core";

const MAX_EVENTS = 50_000;

async function loadEvents(cfg: AnomalyConfig, now: Date): Promise<AnomalyEvent[]> {
  const windowMin = Math.max(cfg.downloadWindowMin, cfg.nightWindowMin, cfg.recentWindowMin, cfg.shareFailWindowMin);
  const from = new Date(now.getTime() - windowMin * 60_000);
  const recentFrom = new Date(now.getTime() - cfg.recentWindowMin * 60_000);
  const actions = Array.from(new Set([...Array.from(DOWNLOAD_ACTIONS), ...Array.from(FILE_ACCESS_ACTIONS), SHARE_FAIL_ACTION]));
  const rows = await prisma.auditLog.findMany({
    where: {
      timestamp: { gte: from, lte: now },
      OR: [
        { action: { in: actions } },
        // Per a IP/agent nous: qualsevol acció recent d'un usuari identificat
        { timestamp: { gte: recentFrom }, userId: { not: null } },
      ],
    },
    select: {
      timestamp: true, userId: true, action: true, outcome: true, resourceId: true,
      details: true, ipAddress: true, userAgent: true,
    },
    orderBy: { timestamp: "asc" },
    take: MAX_EVENTS,
  });

  // Mida de les descàrregues individuals (el ZIP només porta el recompte)
  const dlIds = Array.from(
    new Set(rows.filter((r) => r.action === "DRIVE_FILE_DOWNLOAD" && r.resourceId).map((r) => r.resourceId!))
  );
  const sizes = new Map<string, number>();
  if (dlIds.length) {
    const nodes = await prisma.driveNode.findMany({ where: { id: { in: dlIds } }, select: { id: true, mida: true } });
    for (const n of nodes) if (n.mida != null) sizes.set(n.id, Number(n.mida));
  }
  return rows.map((r) => ({
    ...r,
    outcome: String(r.outcome),
    bytes: r.action === "DRIVE_FILE_DOWNLOAD" && r.resourceId ? sizes.get(r.resourceId) ?? null : null,
  }));
}

/** Xarxes i famílies d'agent de cada usuari entre `baselineDays` enrere i l'inici de la finestra recent. */
async function loadBaselines(userIds: string[], cfg: AnomalyConfig, now: Date): Promise<Map<string, Baseline>> {
  const out = new Map<string, Baseline>();
  if (!userIds.length) return out;
  const from = new Date(now.getTime() - cfg.baselineDays * 86_400_000);
  const to = new Date(now.getTime() - cfg.recentWindowMin * 60_000);
  const rows = await prisma.$queryRaw<Array<{ userId: string; ipAddress: string | null; userAgent: string | null }>>`
    SELECT DISTINCT "userId", "ipAddress", "userAgent" FROM "AuditLog"
    WHERE "userId" IN (${Prisma.join(userIds)})
      AND "timestamp" >= ${from} AND "timestamp" < ${to}
      AND ("ipAddress" IS NOT NULL OR "userAgent" IS NOT NULL)
    LIMIT 50000
  `;
  for (const r of rows) {
    const b = out.get(r.userId) ?? { prefixes: new Set<string>(), families: new Set<string>() };
    const p = ipPrefix(r.ipAddress);
    if (p) b.prefixes.add(p);
    const f = uaFamily(r.userAgent);
    if (f) b.families.add(f);
    out.set(r.userId, b);
  }
  return out;
}

function summary(a: CandidateAlert, userLabel: string | null): string {
  const d = a.detalls;
  const qui = userLabel ? `${userLabel}: ` : "";
  switch (a.regla) {
    case "DESCARREGUES_MASSIVES":
      return `${qui}${d.fitxers} fitxers / ${d.mb} MB en ${d.finestraMin} min`;
    case "ACCES_FORA_HORARI":
      return `${qui}${d.fitxers} fitxers consultats de nit (${d.nit})`;
    case "IP_NOVA":
      return `${qui}accés des d'una xarxa nova (${d.xarxa})`;
    case "AGENT_NOU":
      return `${qui}accés amb un client nou (${d.familia})`;
    case "FALLADES_ENLLAC":
      return d.ip ? `${d.intents} intents fallits des de ${d.ip}` : `${d.intents} intents fallits a l'enllaç ${d.enllac}`;
  }
}

async function sendTelegram(text: string): Promise<void> {
  const chatId = process.env.SECURITY_ALERT_TELEGRAM_CHAT_ID;
  if (!chatId) return;
  try {
    const { getTelegramToken, sendTelegramMessage } = await import("./telegram");
    if (!(await getTelegramToken())) return;
    await sendTelegramMessage(chatId, text);
  } catch (err) {
    logger.warn({ err: String(err) }, "[anomaly] No s'ha pogut enviar l'avís per Telegram");
  }
}

async function revokeSessions(userId: string, regla: string): Promise<number> {
  const res = await prisma.userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: `ANOMALIA:${regla}` },
  });
  await audit({
    userId,
    action: "SECURITY_SESSIONS_REVOKED",
    resource: "UserSession",
    resourceId: userId,
    details: { regla, revoked: res.count, automatic: true },
    outcome: "SUCCESS",
    severity: "CRITICAL",
  });
  return res.count;
}

export interface AnomalyRunResult {
  events: number;
  candidates: number;
  created: number;
}

/** Una execució completa del detector (idempotent gràcies a `dedupeKey`). */
export async function runAnomalyDetection(now = new Date()): Promise<AnomalyRunResult> {
  const cfg = anomalyConfig();
  const events = await loadEvents(cfg, now);
  if (!events.length) return { events: 0, candidates: 0, created: 0 };
  const recentFrom = now.getTime() - cfg.recentWindowMin * 60_000;
  const recentUsers = Array.from(
    new Set(events.filter((e) => e.userId && e.timestamp.getTime() >= recentFrom).map((e) => e.userId!))
  );
  const baselines = await loadBaselines(recentUsers, cfg, now);
  const candidates = evaluateRules(events, baselines, cfg, now);
  if (!candidates.length) return { events: events.length, candidates: 0, created: 0 };

  // Descarta les ja existents abans d'intentar crear-les (evita soroll d'errors P2002)
  const existing = new Set(
    (await prisma.alertaSeguretat.findMany({
      where: { dedupeKey: { in: candidates.map((c) => c.dedupeKey) } },
      select: { dedupeKey: true },
    })).map((a) => a.dedupeKey)
  );
  const fresh = candidates.filter((c) => !existing.has(c.dedupeKey));
  if (!fresh.length) return { events: events.length, candidates: candidates.length, created: 0 };

  const userIds = Array.from(new Set(fresh.map((c) => c.userId).filter((u): u is string => !!u)));
  const [users, admins] = await Promise.all([
    userIds.length
      ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } })
      : Promise.resolve([]),
    prisma.user.findMany({ where: { role: { in: [...ROLS_ADMIN] }, active: true }, select: { id: true } }),
  ]);
  const userById = new Map(users.map((u) => [u.id, u]));

  let created = 0;
  for (const c of fresh) {
    let alertaId: string;
    try {
      const row = await prisma.alertaSeguretat.create({
        data: {
          userId: c.userId,
          regla: c.regla,
          severitat: c.severitat,
          detalls: c.detalls as Prisma.InputJsonValue,
          dedupeKey: c.dedupeKey,
        },
        select: { id: true },
      });
      alertaId = row.id;
    } catch (err) {
      // Carrera amb una altra instància: ja creada
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
    created++;

    const u = c.userId ? userById.get(c.userId) : undefined;
    const text = summary(c, u ? u.name || u.email : c.userId);
    let revoked = 0;
    if (shouldAutoRevoke(c)) revoked = await revokeSessions(c.userId!, c.regla).catch(() => 0);

    await audit({
      userId: c.userId,
      action: "SECURITY_ALERT_CREATE",
      resource: "AlertaSeguretat",
      resourceId: alertaId,
      details: { regla: c.regla, severitat: c.severitat, sessionsRevocades: revoked },
      outcome: "SUCCESS",
      severity: c.severitat === "CRITICAL" ? "CRITICAL" : "WARN",
    });
    await notify(admins.map((a) => a.id), {
      tipus: "SEGURETAT",
      titol: `Alerta de seguretat: ${REGLA_LABEL[c.regla]}`,
      cos: `${text}${revoked ? ` — ${revoked} sessions revocades` : ""}`,
      url: "/admin/seguretat/alertes",
      entitatId: alertaId,
    });
    await sendTelegram(
      `[ALERTA] Clio —${REGLA_LABEL[c.regla]} [${c.severitat}]\n${text}${revoked ? `\n${revoked} sessions revocades` : ""}`
    );
  }
  return { events: events.length, candidates: candidates.length, created };
}

type CronLike = { schedule: (expr: string, fn: () => void | Promise<void>) => unknown };

/** Programa el detector cada 5 minuts (sense solapaments dins del procés). */
export function registerAnomalyCron(cron: CronLike): void {
  if (process.env.ANOMALY_DETECTION_ENABLED === "false") {
    console.log("[scheduler] Anomaly detection disabled (ANOMALY_DETECTION_ENABLED=false)");
    return;
  }
  let running = false;
  cron.schedule("*/5 * * * *", async () => {
    if (running) return;
    running = true;
    try {
      const r = await runAnomalyDetection();
      if (r.created) console.log(`[anomaly] ${r.created} alertes de seguretat noves`);
    } catch (err) {
      console.error("[anomaly] Error avaluant les regles:", err);
    } finally {
      running = false;
    }
  });
  console.log("[scheduler] Anomaly detection scheduled every 5 minutes");
}
