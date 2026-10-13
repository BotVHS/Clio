/**
 * Gestor singleton de la connexió WhatsApp.
 *
 * Usa Baileys per connectar amb WhatsApp Web (no oficial). L'estat
 * d'autenticació es guarda a PostgreSQL (taula WhatsAppAuthClau,
 * lib/whatsapp-auth/estat-bd.ts) i la instància viu en `globalThis` per
 * sobreviure el HMR de Next.js.
 *
 * Abans es guardava amb `useMultiFileAuthState` a `<cwd>/whatsapp-storage`: un
 * fitxer per clau (desenes de milers de pre-key-*, lid-mapping-*, session-*…).
 * En arrencar, lib/whatsapp-auth/migracio.ts importa aquest estat antic a la BD
 * i en mou els fitxers a una carpeta de còpia (docs/whatsapp-neteja-fitxers.md).
 *
 * IMPORTANT: WhatsApp pot detectar bots no oficials i bannejar el número.
 * Usar un número dedicat (no personal).
 */

import { Boom } from "@hapi/boom";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { audit } from "./audit-logger";
import { creaEstatAuthBd, creaMagatzemPrisma, type EstatAuthBd } from "./whatsapp-auth/estat-bd";
import { directorisAntics, migraEstatAntic } from "./whatsapp-auth/migracio";
import { PREKEYS_A_CONSERVAR_PER_DEFECTE } from "./whatsapp-auth/fitxers";

// Tipus mínims que necessitem — la importació real de Baileys és dinàmica per evitar
// que es carregui durant el build de Next.js.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WASocket = any;

export type WAState = "DISCONNECTED" | "CONNECTING" | "QR" | "CONNECTED";

interface WAManager {
  sock: WASocket | null;
  state: WAState;
  qr: string | null;
  botJid: string | null;
  botName: string | null;
  lastError: string | null;
  startedAt: Date | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __waManager: WAManager | undefined;
  // eslint-disable-next-line no-var
  var __waMigracioAuth: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __waPurgaPreKeys: ReturnType<typeof setInterval> | undefined;
}

const magatzemAuth = creaMagatzemPrisma(prisma);

/** Estat d'autenticació de la connexió actual (per a la purga periòdica de pre-keys). */
let estatAuthActual: EstatAuthBd | null = null;

/**
 * Importa a la BD l'estat antic en fitxers (una sola vegada per procés). Si falla,
 * no es connecta: és millor un bot aturat que una sessió nova que obligui a
 * tornar a escanejar el QR i deixi l'antiga orfe.
 */
export function migraEstatAuthAntic(): Promise<void> {
  if (!globalThis.__waMigracioAuth) {
    globalThis.__waMigracioAuth = migraEstatAntic({
      magatzem: magatzemAuth,
      directoris: directorisAntics(),
      log: logger,
    }).then(
      () => undefined,
      (e) => {
        globalThis.__waMigracioAuth = undefined; // es reintentarà a la propera connexió
        throw e;
      }
    );
  }
  return globalThis.__waMigracioAuth;
}

function preKeysAConservar(): number {
  const n = Number(process.env.WHATSAPP_PREKEYS_A_CONSERVAR);
  return Number.isSafeInteger(n) && n >= 0 ? n : PREKEYS_A_CONSERVAR_PER_DEFECTE;
}

/** Esborra els pre-keys obsolets de la BD (vegeu limitPreKeysObsolets a lib/whatsapp-auth/fitxers.ts). */
async function purgaPreKeys(): Promise<void> {
  const estat = estatAuthActual;
  if (!estat || !estat.state.creds.registered) return;
  try {
    const n = await estat.purgaPreKeysObsolets(preKeysAConservar());
    if (n > 0) logger.info({ esborrats: n }, "[whatsapp] Pre-keys obsolets esborrats");
  } catch (e) {
    logger.warn({ err: String(e) }, "[whatsapp] Error purgant pre-keys obsolets");
  }
}

/** Esborra tot l'estat d'autenticació (logout): la propera connexió demanarà QR nou. */
async function esborraEstatAuth(): Promise<void> {
  const estat = estatAuthActual;
  estatAuthActual = null;
  // esborraTot de l'estat actual també anul·la les escriptures tardanes del socket que es tanca
  if (estat) await estat.esborraTot();
  else await magatzemAuth.esborraTot();
}

function getManager(): WAManager {
  if (!globalThis.__waManager) {
    globalThis.__waManager = {
      sock: null,
      state: "DISCONNECTED",
      qr: null,
      botJid: null,
      botName: null,
      lastError: null,
      startedAt: null,
    };
  }
  return globalThis.__waManager;
}

export function getWAStatus() {
  const m = getManager();
  return {
    state: m.state,
    qr: m.qr,
    botJid: m.botJid,
    botName: m.botName,
    lastError: m.lastError,
    startedAt: m.startedAt,
  };
}

/** Connecta amb WhatsApp. Genera QR si no hi ha sessió guardada. */
export async function connectWhatsApp(force = false): Promise<void> {
  const m = getManager();
  if (!force && (m.state === "CONNECTED" || m.state === "QR")) {
    logger.info({ state: m.state }, "[whatsapp] Ja connectat o esperant QR");
    return;
  }
  // Si està connectant i no és force, igualment esperem que acabi
  if (!force && m.state === "CONNECTING" && m.sock) {
    logger.info("[whatsapp] Ja en procés de connexió");
    return;
  }

  m.state = "CONNECTING";
  m.qr = null;
  m.lastError = null;
  m.startedAt = new Date();
  m.sock = null;

  try {
    // Carrega dinàmica per evitar problemes amb el build
    const baileys = await import("@whiskeysockets/baileys");
    const makeWASocket = baileys.default;
    // (Àlies: no és un hook de React, malgrat el prefix «use»)
    const { fetchLatestBaileysVersion, DisconnectReason, makeCacheableSignalKeyStore } = baileys;

    await migraEstatAuthAntic();
    const estatAuth = await creaEstatAuthBd(magatzemAuth, baileys);
    estatAuthActual = estatAuth;
    const { state, saveCreds } = estatAuth;
    const { version } = await fetchLatestBaileysVersion();
    logger.info({ version }, "[whatsapp] Iniciant socket Baileys");

    const sock = makeWASocket({
      version,
      // Memòria cau de les claus davant la BD (com recomana Baileys per a magatzems externs)
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys) },
      browser: ["Chrome (Linux)", "", ""],
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000,
      keepAliveIntervalMs: 30_000,
    });

    m.sock = sock;

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update: { connection?: string; lastDisconnect?: { error?: Error }; qr?: string }) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        logger.info("[whatsapp] QR rebut");
        m.qr = qr;
        m.state = "QR";
      }

      if (connection === "open") {
        m.state = "CONNECTED";
        m.qr = null;
        m.botJid = sock.user?.id || null;
        m.botName = sock.user?.name || null;
        m.lastError = null;
        logger.info({ botJid: m.botJid }, "[whatsapp] Connectat");

        // Purga de pre-keys obsolets: ara i cada 24 h
        void purgaPreKeys();
        if (!globalThis.__waPurgaPreKeys) {
          globalThis.__waPurgaPreKeys = setInterval(() => void purgaPreKeys(), 24 * 60 * 60 * 1000);
          globalThis.__waPurgaPreKeys.unref?.();
        }

        // Actualitza la config persistent
        try {
          await prisma.whatsAppConfig.upsert({
            where: { id: "default" },
            create: { id: "default", enabled: true, botJid: m.botJid, botName: m.botName, lastConnect: new Date() },
            update: { enabled: true, botJid: m.botJid, botName: m.botName, lastConnect: new Date() },
          });
        } catch (e) {
          logger.warn({ err: String(e) }, "[whatsapp] Error desant config");
        }
      }

      if (connection === "close") {
        const err = lastDisconnect?.error as Boom | undefined;
        const statusCode = err?.output?.statusCode;
        const errMsg = err?.message || String(err) || "";
        const isRestartRequired = statusCode === DisconnectReason.restartRequired || statusCode === 515;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut && statusCode !== 401;
        logger.warn({ statusCode, errMsg, shouldReconnect, isRestartRequired }, "[whatsapp] Connexió tancada");

        m.sock = null;
        m.qr = null;

        if (shouldReconnect) {
          // Mantenim "CONNECTING" durant la reconnexió perquè la UI no mostri "Desconnectat"
          m.state = "CONNECTING";
          if (isRestartRequired) {
            m.lastError = null; // No mostrem error perquè és normal al primer aparellament
          } else {
            m.lastError = `Reconnectant... (codi ${statusCode}: ${errMsg})`;
          }
          // Delay més curt per 515 (restart) — és immediat
          const delay = isRestartRequired ? 1500 : 5000;
          setTimeout(() => {
            connectWhatsApp(true).catch((e) => logger.error({ err: String(e) }, "[whatsapp] Error reconnexió"));
          }, delay);
        } else {
          m.state = "DISCONNECTED";
          m.botJid = null;
          m.botName = null;
          m.lastError = `Sessió tancada (codi ${statusCode}). Cal escanejar QR nou.`;
          // Si fou logout, esborra credencials per a forçar nou QR la propera connexió
          try { await esborraEstatAuth(); } catch (e) { logger.warn({ err: String(e) }, "[whatsapp] Error esborrant l'estat d'autenticació"); }
        }
      }
    });

    // Handler de missatges entrants
    sock.ev.on("messages.upsert", async (event) => {
      if (event.type !== "notify") return;
      for (const msg of event.messages) {
        try {
          await handleIncomingMessage(sock, msg);
        } catch (err) {
          logger.error({ err: String(err) }, "[whatsapp] Error processant missatge");
        }
      }
    });

  } catch (err) {
    m.state = "DISCONNECTED";
    m.lastError = err instanceof Error ? err.message : String(err);
    logger.error({ err: m.lastError }, "[whatsapp] Error connectant");
    throw err;
  }
}

export async function disconnectWhatsApp(): Promise<void> {
  const m = getManager();
  if (m.sock) {
    try { await m.sock.logout(); } catch (e) { logger.warn({ err: String(e) }, "[whatsapp] Error en logout"); }
  }
  m.sock = null;
  m.state = "DISCONNECTED";
  m.qr = null;
  m.botJid = null;
  m.botName = null;

  // Esborra credencials per forçar QR nou la propera connexió
  try { await esborraEstatAuth(); } catch (e) { logger.warn({ err: String(e) }, "[whatsapp] Error esborrant l'estat d'autenticació"); }

  try {
    await prisma.whatsAppConfig.update({
      where: { id: "default" },
      data: { enabled: false, botJid: null },
    });
  } catch {}
}

export async function sendWhatsAppMessage(jid: string, text: string): Promise<void> {
  const m = getManager();
  if (!m.sock || m.state !== "CONNECTED") {
    throw new Error("WhatsApp no està connectat");
  }
  await m.sock.sendMessage(jid, { text });
  await audit({
    action: "WHATSAPP_MESSAGE_SEND",
    resource: "WhatsAppMessage",
    details: { direction: "outbound", length: text.length },
    outcome: "SUCCESS",
    severity: "INFO",
  }).catch(() => null);
}

// ─── Handler de missatges entrants ────────────────────────────────────────────

/** Extreu el text del missatge (suporta diferents tipus de payload). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractText(msg: any): string {
  if (!msg.message) return "";
  const m = msg.message;
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  ).trim();
}

/** Markdown → format WhatsApp: **bold** → *bold*, etc. */
export function markdownToWhatsApp(text: string): string {
  return text
    .replace(/\*\*([^*\n]+)\*\*/g, "*$1*")  // **bold** → *bold*
    .replace(/\[REF:[^\]]+\]/g, "")         // Eliminem refs internes
    .replace(/`([^`\n]+)`/g, "$1");        // Eliminem fences inline
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleIncomingMessage(sock: WASocket, msg: any) {
  const jid = msg.key.remoteJid as string | undefined;
  if (!jid) return;
  if (msg.key.fromMe) return; // Ignora missatges propis
  if (jid.endsWith("@g.us")) return; // Ignora grups
  if (jid === "status@broadcast") return;

  const text = extractText(msg);
  if (!text) return;

  const contactName = msg.pushName || jid;

  // Guarda missatge entrant
  await prisma.whatsAppMessage.create({
    data: { jid, contactName, direccio: "INCOMING", text },
  });

  // Comprova whitelist (tolerant a variants @lid/@s.whatsapp.net amb el mateix prefix numèric)
  const digits = jid.split("@")[0];
  const contact = await prisma.whatsAppContact.findFirst({
    where: {
      OR: [
        { jid },                                  // Exact match
        { jid: `${digits}@s.whatsapp.net` },     // Mateix prefix amb @s.whatsapp.net
        { jid: `${digits}@lid` },                // Mateix prefix amb @lid
      ],
    },
  });
  if (!contact || !contact.autoritzat) {
    logger.info({ jid, contactName }, "[whatsapp] Missatge de contacte no autoritzat");
    await prisma.whatsAppMessage.create({
      data: {
        jid, contactName, direccio: "OUTGOING",
        text: "(Bot no respon a contactes no autoritzats — silenciós)",
        mode: "rebuig_no_autoritzat",
      },
    });
    return;
  }

  // Mostra "typing"
  try { await sock.sendPresenceUpdate("composing", jid); } catch {}

  let replyText: string;
  let mode: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let hits: any = null;

  try {
    // Importació dinàmica per evitar problemes de circularitat
    const { runCercaIAForBot, classifyMessage } = await import("./cerca-ia-core");

    // Pas 1: classificar si és pregunta o salutació
    const classification = await classifyMessage(text);

    if (classification.type !== "question") {
      replyText = classification.reply || "Hola! Si tens preguntes sobre intervencions parlamentàries o propostes de resolució, escriu-me.";
      mode = "classificacio_no_pregunta";
    } else {
      // Pas 2: és una pregunta — cerca IA
      const result = await runCercaIAForBot(text);
      replyText = markdownToWhatsApp(result.answer);
      mode = "cerca_ia";
      hits = result.hits;
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logger.error({ err: errMsg, jid }, "[whatsapp] Error processant amb cerca-ia");
    replyText = "Ho sento, no he pogut processar la teva pregunta en aquest moment. Si us plau, torna-ho a provar més tard.";
    mode = "error";
  }

  try { await sock.sendPresenceUpdate("paused", jid); } catch {}

  // Envia resposta
  try {
    await sock.sendMessage(jid, { text: replyText });
    await prisma.whatsAppMessage.create({
      data: {
        jid, contactName, direccio: "OUTGOING", text: replyText, mode,
        hits: hits as import("@prisma/client").Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    logger.error({ err: String(err) }, "[whatsapp] Error enviant resposta");
  }
}

/**
 * Arrencada del servidor: importa l'estat antic en fitxers (si n'hi ha) i
 * reconnecta si la config indica enabled=true.
 */
export async function autoStartWhatsApp() {
  try {
    await migraEstatAuthAntic();
  } catch (e) {
    logger.error({ err: String(e) }, "[whatsapp] Error important l'estat antic de WhatsApp");
    return;
  }
  try {
    const config = await prisma.whatsAppConfig.findUnique({ where: { id: "default" } });
    if (config?.enabled) {
      logger.info("[whatsapp] Auto-arrencada (config.enabled=true)");
      await connectWhatsApp();
    }
  } catch (e) {
    logger.warn({ err: String(e) }, "[whatsapp] Error en auto-arrencada");
  }
}
