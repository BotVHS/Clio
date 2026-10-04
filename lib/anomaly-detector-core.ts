/**
 * Detecció d'accés anòmal — regles pures (testejades a __tests__/anomaly-detector.test.ts).
 * La part amb BD (lectura d'AuditLog, persistència, avisos) és a lib/anomaly-detector.ts.
 *
 * Regles:
 *  - DESCARREGUES_MASSIVES: > N fitxers o > X MB descarregats per un usuari en
 *    una finestra curta (10 min per defecte).
 *  - ACCES_FORA_HORARI: accés a molts fitxers diferents entre les 23 h i les 7 h
 *    (hora de Madrid).
 *  - IP_NOVA: xarxa (/24 IPv4, /48 IPv6) que l'usuari no ha fet servir els
 *    darrers 30 dies.
 *  - AGENT_NOU: família de navegador/SO (o client no navegador) nova per a l'usuari.
 *  - FALLADES_ENLLAC: ràfega d'intents fallits a enllaços compartits per IP o per enllaç.
 */

export type Severitat = "WARN" | "ERROR" | "CRITICAL";

export type Regla = "DESCARREGUES_MASSIVES" | "ACCES_FORA_HORARI" | "IP_NOVA" | "AGENT_NOU" | "FALLADES_ENLLAC";

export const REGLA_LABEL: Record<Regla, string> = {
  DESCARREGUES_MASSIVES: "Descàrrega massiva",
  ACCES_FORA_HORARI: "Accés fora d'horari",
  IP_NOVA: "Xarxa (IP) nova",
  AGENT_NOU: "Dispositiu o navegador nou",
  FALLADES_ENLLAC: "Intents fallits a enllaços",
};

export interface AnomalyConfig {
  downloadWindowMin: number;
  downloadMaxFiles: number;
  downloadMaxMb: number;
  nightWindowMin: number;
  nightStartHour: number;
  nightEndHour: number;
  nightMinFiles: number;
  /** Finestra d'esdeveniments recents per a IP/agent nous (≥ interval del cron) */
  recentWindowMin: number;
  baselineDays: number;
  shareFailWindowMin: number;
  shareFailMax: number;
  timeZone: string;
}

function envInt(env: Record<string, string | undefined>, key: string, def: number, min = 0, max = 1e9): number {
  const n = Number(env[key]);
  return Number.isFinite(n) && n >= min && n <= max ? Math.floor(n) : def;
}

export function anomalyConfig(env: Record<string, string | undefined> = process.env): AnomalyConfig {
  return {
    downloadWindowMin: envInt(env, "ANOMALY_DOWNLOAD_WINDOW_MIN", 10, 1, 1440),
    downloadMaxFiles: envInt(env, "ANOMALY_DOWNLOAD_MAX_FILES", 50, 1),
    downloadMaxMb: envInt(env, "ANOMALY_DOWNLOAD_MAX_MB", 500, 1),
    nightWindowMin: envInt(env, "ANOMALY_NIGHT_WINDOW_MIN", 60, 5, 720),
    nightStartHour: envInt(env, "ANOMALY_NIGHT_START_HOUR", 23, 0, 23),
    nightEndHour: envInt(env, "ANOMALY_NIGHT_END_HOUR", 7, 0, 23),
    nightMinFiles: envInt(env, "ANOMALY_NIGHT_MIN_FILES", 20, 1),
    recentWindowMin: envInt(env, "ANOMALY_RECENT_WINDOW_MIN", 10, 5, 1440),
    baselineDays: envInt(env, "ANOMALY_BASELINE_DAYS", 30, 1, 365),
    shareFailWindowMin: envInt(env, "ANOMALY_SHARE_FAIL_WINDOW_MIN", 10, 1, 1440),
    shareFailMax: envInt(env, "ANOMALY_SHARE_FAIL_MAX", 20, 1),
    timeZone: env.ANOMALY_TIMEZONE || "Europe/Madrid",
  };
}

export interface AnomalyEvent {
  timestamp: Date;
  userId: string | null;
  action: string;
  outcome: string;
  resourceId: string | null;
  details: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  /** Mida del fitxer descarregat (si es coneix) */
  bytes?: number | null;
}

export interface Baseline {
  prefixes: Set<string>;
  families: Set<string>;
}

export interface CandidateAlert {
  regla: Regla;
  severitat: Severitat;
  userId: string | null;
  dedupeKey: string;
  detalls: Record<string, string | number | boolean | null | string[]>;
}

/** Descàrregues de documents dels espais municipals (lib/municipi-audit.ts) */
const MUNICIPI_DOCUMENT_DOWNLOADS = [
  "MUNICIPI_PLE_DOCUMENT_DOWNLOAD", "MUNICIPI_REGIDOR_DOCUMENT_DOWNLOAD",
  "MUNICIPI_PREPARACIO_DOCUMENT_DOWNLOAD", "MUNICIPI_JUNTA_FITXER_DOWNLOAD",
];
export const DOWNLOAD_ACTIONS = new Set([
  "DRIVE_FILE_DOWNLOAD", "DATA_EXPORT", "CONEIXEMENT_DOCUMENT_DOWNLOAD",
  ...MUNICIPI_DOCUMENT_DOWNLOADS, "MUNICIPI_AUDITORIA_EXPORT", "MUNICIPI_PLE_INFORME_PDF", "MUNICIPI_REGIDOR_INFORME_PDF",
]);
export const FILE_ACCESS_ACTIONS = new Set(["DRIVE_FILE_DOWNLOAD", "DRIVE_NODE_VIEW", "CONEIXEMENT_DOCUMENT_DOWNLOAD", ...MUNICIPI_DOCUMENT_DOWNLOADS]);
export const SHARE_FAIL_ACTION = "DRIVE_SHARE_ACCESS_FAILED";

/** Prefix de xarxa: /24 per a IPv4, /48 per a IPv6. null si no és una IP. */
export function ipPrefix(ip: string | null | undefined): string | null {
  if (!ip) return null;
  let s = ip.trim().toLowerCase();
  if (s.startsWith("::ffff:") && s.includes(".")) s = s.slice(7);
  const v4 = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (!s.includes(":") || !/^[0-9a-f:]+$/.test(s)) return null;
  const [head] = s.split("::");
  const parts = head.split(":").filter(Boolean);
  while (parts.length < 3) parts.push("0");
  return `${parts.slice(0, 3).map((p) => p.replace(/^0+(?=.)/, "")).join(":")}::/48`;
}

/** Família d'agent: navegador + sistema (o client no navegador: curl, python...). */
export function uaFamily(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const s = ua.toLowerCase();
  const tools: Array<[RegExp, string]> = [
    [/curl\//, "curl"], [/wget\//, "wget"], [/python-requests|python-urllib|aiohttp|httpx/, "python"],
    [/go-http-client/, "go"], [/node-fetch|undici|axios/, "node"], [/postmanruntime/, "postman"],
    [/okhttp/, "okhttp"], [/java\//, "java"], [/powershell/, "powershell"], [/rclone/, "rclone"],
  ];
  for (const [re, name] of tools) if (re.test(s)) return `eina:${name}`;
  const browser =
    /edg(e|a|ios)?\//.test(s) ? "Edge"
    : /opr\/|opera/.test(s) ? "Opera"
    : /firefox\/|fxios/.test(s) ? "Firefox"
    : /chrome\/|crios/.test(s) ? "Chrome"
    : /safari\//.test(s) ? "Safari"
    : "Altre";
  const os =
    /iphone|ipad|ios/.test(s) ? "iOS"
    : /android/.test(s) ? "Android"
    : /windows/.test(s) ? "Windows"
    : /mac os x|macintosh/.test(s) ? "macOS"
    : /cros/.test(s) ? "ChromeOS"
    : /linux/.test(s) ? "Linux"
    : "Altre";
  return `${browser}/${os}`;
}

/** Hora local (0-23) i data local (AAAA-MM-DD) a la zona indicada. */
export function localParts(d: Date, timeZone: string): { hour: number; date: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { hour: Number(p.hour) % 24, date: `${p.year}-${p.month}-${p.day}` };
}

export function isNightHour(hour: number, start: number, end: number): boolean {
  return start > end ? hour >= start || hour < end : hour >= start && hour < end;
}

function details(e: AnomalyEvent): Record<string, unknown> {
  return e.details && typeof e.details === "object" && !Array.isArray(e.details) ? (e.details as Record<string, unknown>) : {};
}

/** Fitxers que representa una descàrrega (un ZIP en porta `count`). */
export function downloadFileCount(e: AnomalyEvent): number {
  const d = details(e);
  if (d.zip === true && typeof d.count === "number" && d.count > 0) return d.count;
  return 1;
}

function hourBucket(d: Date): string {
  return d.toISOString().slice(0, 13);
}

const MB = 1024 * 1024;

/** Avalua totes les regles. `events` ha de cobrir la finestra més llarga. */
export function evaluateRules(
  events: readonly AnomalyEvent[],
  baselines: ReadonlyMap<string, Baseline>,
  cfg: AnomalyConfig,
  now: Date
): CandidateAlert[] {
  const out: CandidateAlert[] = [];
  const since = (min: number) => now.getTime() - min * 60_000;
  const bucket = hourBucket(now);

  // ── Descàrregues massives ──────────────────────────────────────────────────
  const dlFrom = since(cfg.downloadWindowMin);
  const dl = new Map<string, { files: number; bytes: number; ips: Set<string> }>();
  for (const e of events) {
    if (!e.userId || e.outcome !== "SUCCESS" || !DOWNLOAD_ACTIONS.has(e.action) || e.timestamp.getTime() < dlFrom) continue;
    const g = dl.get(e.userId) ?? { files: 0, bytes: 0, ips: new Set<string>() };
    g.files += downloadFileCount(e);
    g.bytes += Number(e.bytes ?? 0) || 0;
    if (e.ipAddress) g.ips.add(e.ipAddress);
    dl.set(e.userId, g);
  }
  for (const [userId, g] of Array.from(dl.entries())) {
    const mb = g.bytes / MB;
    const ratio = Math.max(g.files / cfg.downloadMaxFiles, mb / cfg.downloadMaxMb);
    if (g.files <= cfg.downloadMaxFiles && mb <= cfg.downloadMaxMb) continue;
    out.push({
      regla: "DESCARREGUES_MASSIVES",
      severitat: ratio >= 3 ? "CRITICAL" : "ERROR",
      userId,
      dedupeKey: `DESCARREGUES_MASSIVES:${userId}:${bucket}`,
      detalls: {
        fitxers: g.files, mb: Math.round(mb * 10) / 10, finestraMin: cfg.downloadWindowMin,
        maxFitxers: cfg.downloadMaxFiles, maxMb: cfg.downloadMaxMb, ips: Array.from(g.ips).slice(0, 10),
      },
    });
  }

  // ── Accés fora d'horari ────────────────────────────────────────────────────
  const nightFrom = since(cfg.nightWindowMin);
  const night = new Map<string, { files: Set<string>; night: string }>();
  for (const e of events) {
    if (!e.userId || e.outcome !== "SUCCESS" || !FILE_ACCESS_ACTIONS.has(e.action) || e.timestamp.getTime() < nightFrom) continue;
    const { hour } = localParts(e.timestamp, cfg.timeZone);
    if (!isNightHour(hour, cfg.nightStartHour, cfg.nightEndHour)) continue;
    // La "nit" s'identifica per la data local de 12 h abans (23 h i 3 h → mateixa nit)
    const nightId = localParts(new Date(e.timestamp.getTime() - 12 * 3_600_000), cfg.timeZone).date;
    const g = night.get(e.userId) ?? { files: new Set<string>(), night: nightId };
    g.files.add(e.resourceId ?? `${e.action}:${e.timestamp.getTime()}`);
    night.set(e.userId, g);
  }
  for (const [userId, g] of Array.from(night.entries())) {
    if (g.files.size < cfg.nightMinFiles) continue;
    out.push({
      regla: "ACCES_FORA_HORARI",
      severitat: g.files.size >= cfg.nightMinFiles * 3 ? "ERROR" : "WARN",
      userId,
      dedupeKey: `ACCES_FORA_HORARI:${userId}:${g.night}`,
      detalls: { fitxers: g.files.size, finestraMin: cfg.nightWindowMin, nit: g.night, zona: cfg.timeZone },
    });
  }

  // ── IP / agent nous respecte dels darrers dies ─────────────────────────────
  const recentFrom = since(cfg.recentWindowMin);
  const seenPrefix = new Set<string>();
  const seenFamily = new Set<string>();
  for (const e of events) {
    if (!e.userId || e.timestamp.getTime() < recentFrom) continue;
    const base = baselines.get(e.userId);
    // Sense historial (usuari nou o sense activitat) no hi ha res a comparar
    if (!base || (!base.prefixes.size && !base.families.size)) continue;
    const prefix = ipPrefix(e.ipAddress);
    if (prefix && base.prefixes.size && !base.prefixes.has(prefix) && !seenPrefix.has(`${e.userId}|${prefix}`)) {
      seenPrefix.add(`${e.userId}|${prefix}`);
      out.push({
        regla: "IP_NOVA",
        severitat: "WARN",
        userId: e.userId,
        dedupeKey: `IP_NOVA:${e.userId}:${prefix}`,
        detalls: { ip: e.ipAddress, xarxa: prefix, accio: e.action, xarxesConegudes: base.prefixes.size },
      });
    }
    const family = uaFamily(e.userAgent);
    if (family && base.families.size && !base.families.has(family) && !seenFamily.has(`${e.userId}|${family}`)) {
      seenFamily.add(`${e.userId}|${family}`);
      out.push({
        regla: "AGENT_NOU",
        severitat: family.startsWith("eina:") ? "ERROR" : "WARN",
        userId: e.userId,
        dedupeKey: `AGENT_NOU:${e.userId}:${family}`,
        detalls: { familia: family, userAgent: (e.userAgent ?? "").slice(0, 200), ip: e.ipAddress, accio: e.action },
      });
    }
  }

  // ── Ràfega d'intents fallits a enllaços compartits ─────────────────────────
  const failFrom = since(cfg.shareFailWindowMin);
  const byIp = new Map<string, { n: number; targets: Set<string> }>();
  const byTarget = new Map<string, { n: number; ips: Set<string> }>();
  for (const e of events) {
    if (e.action !== SHARE_FAIL_ACTION || e.timestamp.getTime() < failFrom) continue;
    const d = details(e);
    const target = (typeof d.shareId === "string" && d.shareId) || e.resourceId || null;
    if (e.ipAddress) {
      const g = byIp.get(e.ipAddress) ?? { n: 0, targets: new Set<string>() };
      g.n++;
      if (target) g.targets.add(target);
      byIp.set(e.ipAddress, g);
    }
    if (target) {
      const g = byTarget.get(target) ?? { n: 0, ips: new Set<string>() };
      g.n++;
      if (e.ipAddress) g.ips.add(e.ipAddress);
      byTarget.set(target, g);
    }
  }
  for (const [ip, g] of Array.from(byIp.entries())) {
    if (g.n < cfg.shareFailMax) continue;
    out.push({
      regla: "FALLADES_ENLLAC",
      severitat: g.n >= cfg.shareFailMax * 3 ? "CRITICAL" : "ERROR",
      userId: null,
      dedupeKey: `FALLADES_ENLLAC:ip:${ip}:${bucket}`,
      detalls: { ip, intents: g.n, enllacos: g.targets.size, finestraMin: cfg.shareFailWindowMin },
    });
  }
  for (const [target, g] of Array.from(byTarget.entries())) {
    if (g.n < cfg.shareFailMax) continue;
    out.push({
      regla: "FALLADES_ENLLAC",
      severitat: g.n >= cfg.shareFailMax * 3 ? "CRITICAL" : "ERROR",
      userId: null,
      dedupeKey: `FALLADES_ENLLAC:target:${target}:${bucket}`,
      detalls: { enllac: target, intents: g.n, ips: g.ips.size, finestraMin: cfg.shareFailWindowMin },
    });
  }

  return out;
}

/** Regles que poden revocar sessions automàticament (si està activat). */
export function shouldAutoRevoke(a: CandidateAlert, env: Record<string, string | undefined> = process.env): boolean {
  const flag = env.ANOMALY_AUTO_REVOKE_SESSIONS;
  if (flag !== "1" && flag !== "true") return false;
  return !!a.userId && a.severitat === "CRITICAL" && a.regla === "DESCARREGUES_MASSIVES";
}
