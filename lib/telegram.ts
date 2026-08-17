/**
 * Integració amb el bot oficial de Telegram (Bot API, token de BotFather).
 * A diferència de X/Twitter, aquí no cal cap scraping: l'API oficial és
 * gratuïta i no té restriccions d'ús per a bots, així que no hi ha risc de
 * ToS ni de bloqueig de compte.
 */

import { prisma } from "./prisma";
import { decryptField } from "./database-encryption";

const TELEGRAM_API = "https://api.telegram.org";

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
}

interface TelegramBotInfo {
  id: number;
  username: string;
  first_name: string;
}

/** Consulta info del bot (getMe) per validar que el token és correcte. */
export async function verifyTelegramToken(
  token: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    const data: TelegramApiResponse<TelegramBotInfo> = await res.json();
    if (!res.ok || !data.ok || !data.result) {
      return { ok: false, error: data.description || `Error HTTP ${res.status}` };
    }
    return { ok: true, username: data.result.username };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error de connexió" };
  }
}

/** Recupera i desxifra el token del bot desat a BD, o null si no n'hi ha. */
export async function getTelegramToken(): Promise<string | null> {
  const cred = await prisma.xarxaSocialCredencial.findUnique({ where: { plataforma: "TELEGRAM" } });
  if (!cred?.tokenEnc) return null;
  return decryptField(cred.tokenEnc, "telegram.token");
}

/** Envia un missatge de text amb el bot configurat. */
export async function sendTelegramMessage(chatId: string, text: string): Promise<void> {
  const token = await getTelegramToken();
  if (!token) throw new Error("Bot de Telegram no configurat");

  const res = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(10_000),
  });
  const data: TelegramApiResponse<unknown> = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Error HTTP ${res.status} enviant missatge de Telegram`);
  }
}
