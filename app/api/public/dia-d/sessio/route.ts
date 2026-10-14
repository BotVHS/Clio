/**
 * POST   /api/public/dia-d/sessio — {token, pin, consentiment?} → galeta de sessió de camp.
 *        Límit per IP; 5 PIN incorrectes → bloqueig de 15 min. El primer accés exigeix el
 *        consentiment explícit (art. 9.2 RGPD).
 * DELETE /api/public/dia-d/sessio — tanca la sessió (esborra la galeta).
 */
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit-logger";
import { checkRateLimit, ipClientLimit } from "@/lib/rate-limit";
import { CAPCALERES_DIAD, metaReq } from "@/lib/diad";
import { sessioSchema } from "@/lib/diad-schemas";
import { DURADA_SESSIO_MS, GALETA_SESSIO, MAX_INTENTS_PIN, estatAcces, hashToken, hashUa, opcionsGaleta, resultatIntentPin, signaGaleta, verificaGaleta } from "@/lib/diad-acces-core";
import type { SessioResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";

function err(missatge: string, code: string, status: number) {
  return NextResponse.json({ error: missatge, code }, { status, headers: CAPCALERES_DIAD });
}

export async function POST(req: NextRequest) {
  const ip = ipClientLimit(req) ?? "?";
  // Límit generós per IP (moltes persones poden compartir IP amb CGNAT); la protecció forta és per enllaç (5 PIN)
  const rl = checkRateLimit(`diad-sessio:${ip}`, 100, 15 * 60_000);
  if (!rl.allowed) return err("Massa intents. Torna-ho a provar d'aquí a una estona.", "RATE_LIMITED", 429);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err("Cos de la petició invàlid", "VALIDATION_ERROR", 400);
  }
  const parsed = sessioSchema.safeParse(body);
  if (!parsed.success) return err("Enllaç o PIN invàlids", "VALIDATION_ERROR", 400);
  const { token, pin, consentiment } = parsed.data;
  const meta = metaReq(req);
  const now = new Date();
  const acces = await prisma.diaDAcces.findUnique({ where: { tokenHash: hashToken(token) }, include: { persona: { select: { id: true, nom: true, rolPrincipal: true, consentimentAt: true, actiu: true } } } });
  if (!acces || !acces.persona.actiu) return err("Enllaç caducat o inexistent", "NOT_FOUND", 404);
  const estat = estatAcces(acces, now);
  if (estat === "REVOCAT" || estat === "CADUCAT") return err("Aquest enllaç ja no és vàlid. Demana'n un de nou al coordinador.", "ENLLAC_INVALID", 410);
  if (estat === "BLOQUEJAT") return err("Massa PIN incorrectes. L'accés està bloquejat 15 minuts.", "BLOQUEJAT", 423);
  // L'intent es compta de manera atòmica ABANS de comparar: peticions simultànies no poden
  // fer més de MAX_INTENTS_PIN proves abans del bloqueig
  const { intentsFallits: n } = await prisma.diaDAcces.update({ where: { id: acces.id }, data: { intentsFallits: { increment: 1 } }, select: { intentsFallits: true } });
  const intent = resultatIntentPin(n, n <= MAX_INTENTS_PIN && (await bcrypt.compare(pin, acces.pinHash)), now);
  if (intent.resultat !== "OK") {
    if (intent.data) await prisma.diaDAcces.update({ where: { id: acces.id }, data: intent.data });
    await audit({ userId: null, action: intent.resultat === "BLOQUEJAT" ? "DIAD_ACCES_BLOQUEJAT" : "DIAD_ACCES_FALLIT", resource: "DiaDAcces", resourceId: acces.id, details: { eleccioId: acces.eleccioId, intents: Math.min(n, MAX_INTENTS_PIN) }, outcome: "FAILURE", severity: "WARN", ...meta });
    return intent.resultat === "BLOQUEJAT" ? err("Massa PIN incorrectes. L'accés està bloquejat 15 minuts.", "BLOQUEJAT", 423) : err("PIN incorrecte", "PIN_INCORRECTE", 401);
  }
  if (!acces.persona.consentimentAt && !consentiment) {
    return err("Cal acceptar el tractament de les dades per continuar", "CONSENTIMENT_REQUERIT", 409);
  }
  const caducaAt = new Date(Math.min(acces.caducaAt.getTime(), now.getTime() + DURADA_SESSIO_MS));
  const sessio = await prisma.$transaction(async (tx) => {
    await tx.diaDAcces.update({ where: { id: acces.id }, data: { intentsFallits: 0, bloquejatFins: null, darrerAccesAt: now } });
    if (!acces.persona.consentimentAt) await tx.diaDPersona.update({ where: { id: acces.personaId }, data: { consentimentAt: now } });
    return tx.diaDSessio.create({ data: { accesId: acces.id, personaId: acces.personaId, caducaAt, uaHash: hashUa(req.headers.get("user-agent")), darrerUsAt: now } });
  });
  await audit({ userId: null, action: "DIAD_SESSIO_INICI", resource: "DiaDSessio", resourceId: sessio.id, details: { eleccioId: acces.eleccioId, personaId: acces.personaId, consentimentNou: !acces.persona.consentimentAt }, ...meta });
  const res = NextResponse.json<SessioResposta>({ ok: true, caducaAt: caducaAt.toISOString(), persona: { nom: acces.persona.nom, rol: acces.persona.rolPrincipal } }, { headers: CAPCALERES_DIAD });
  res.cookies.set(GALETA_SESSIO, signaGaleta(sessio.id, caducaAt.getTime()), opcionsGaleta(caducaAt.getTime()));
  return res;
}

export async function DELETE(req: NextRequest) {
  const g = verificaGaleta(req.cookies.get(GALETA_SESSIO)?.value);
  if (g) {
    const s = await prisma.diaDSessio.updateMany({ where: { id: g.sessioId, revocadaAt: null }, data: { revocadaAt: new Date() } });
    if (s.count) await audit({ userId: null, action: "DIAD_SESSIO_FI", resource: "DiaDSessio", resourceId: g.sessioId, details: {}, ...metaReq(req) });
  }
  const res = NextResponse.json({ ok: true }, { headers: CAPCALERES_DIAD });
  res.cookies.set(GALETA_SESSIO, "", { ...opcionsGaleta(0), expires: new Date(0) });
  return res;
}
