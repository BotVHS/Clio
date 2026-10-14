/**
 * GET    /api/dia-d/eleccions/[id]/accessos — estat dels accessos de camp (diad.accessos EDIT)
 * POST   /api/dia-d/eleccions/[id]/accessos — genera enllaç màgic + PIN per a cada persona.
 *        L'enllaç i el PIN NOMÉS es retornen ara (a la BD hi ha el hash). Revoca els anteriors.
 *        Opcionalment envia l'enllaç (mai el PIN: canals separats) per WhatsApp.
 * DELETE /api/dia-d/eleccions/[id]/accessos — revoca accessos (i les sessions obertes)
 */
import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getTrustedOrigin, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { accessosCreaSchema, accessosRevocaSchema } from "@/lib/diad-schemas";
import { carregaEleccio, cosInvalid, desxifra, iso, json, llegeixJson, metaReq, noTrobat } from "@/lib/diad";
import { estatAcces, generaPin, generaToken, hashToken } from "@/lib/diad-acces-core";
import { DIAD_RUTES, type AccessosGenerats, type AccessosResposta, type AccessosRevocatsResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.accessos", "EDIT");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const rows = await prisma.diaDAcces.findMany({ where: { eleccioId: e.id }, include: { persona: { select: { nom: true } } }, orderBy: { createdAt: "desc" }, take: 5000 });
  const now = new Date();
  return json<AccessosResposta>({
    items: rows.map((a) => ({
      id: a.id,
      personaId: a.personaId,
      personaNom: a.persona.nom,
      estat: estatAcces(a, now),
      caducaAt: a.caducaAt.toISOString(),
      revocatAt: iso(a.revocatAt),
      bloquejatFins: iso(a.bloquejatFins),
      darrerAccesAt: iso(a.darrerAccesAt),
      enviatPer: a.enviatPer,
      intentsFallits: a.intentsFallits,
      createdAt: a.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.accessos", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = accessosCreaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const d = parsed.data;
  const now = new Date();
  const fiEleccio = new Date(e.data.getTime() + 4 * 24 * 3600 * 1000);
  const caducaAt = d.caducaDies ? new Date(now.getTime() + d.caducaDies * 24 * 3600 * 1000) : fiEleccio > now ? fiEleccio : new Date(now.getTime() + 2 * 24 * 3600 * 1000);
  const persones = await prisma.diaDPersona.findMany({ where: { id: { in: d.personaIds }, eleccioId: e.id, actiu: true }, select: { id: true, nom: true, telefonXifrat: true } });
  const origen = getTrustedOrigin(req);
  const out: AccessosGenerats["items"] = [];
  const enviar = d.enviaWhatsApp ? (await import("@/lib/whatsapp")).sendWhatsAppMessage : null;
  for (const p of persones) {
    const token = generaToken();
    const pin = generaPin();
    const pinHash = await bcrypt.hash(pin, 10);
    const acces = await prisma.$transaction(async (tx) => {
      await tx.diaDAcces.updateMany({ where: { personaId: p.id, revocatAt: null }, data: { revocatAt: now } });
      return tx.diaDAcces.create({ data: { eleccioId: e.id, personaId: p.id, tokenHash: hashToken(token), pinHash, caducaAt, creatPerId: user.id, enviatPer: "MANUAL" } });
    });
    const enllac = `${origen}${DIAD_RUTES.pagines.accesInterventor(token)}`;
    let enviatWhatsApp = false;
    let errorWhatsApp: string | null = null;
    if (enviar) {
      const tel = desxifra(p.telefonXifrat, "diad.telefon");
      if (!tel) errorWhatsApp = "Sense telèfon";
      else {
        try {
          await enviar(`${tel}@s.whatsapp.net`, `Hola ${p.nom.split(" ")[0]}! Aquest és el teu accés al Dia D (${e.nom}):\n${enllac}\nEl PIN te'l donarà el teu coordinador per un altre canal. No comparteixis aquest enllaç.`);
          enviatWhatsApp = true;
        } catch (err) {
          errorWhatsApp = err instanceof Error ? err.message : "Error de WhatsApp";
        }
      }
    }
    // Només consta com a enviat per WhatsApp si l'enviament ha funcionat.
    if (enviatWhatsApp) {
      await prisma.diaDAcces.update({ where: { id: acces.id }, data: { enviatPer: "WHATSAPP" } });
    }
    out.push({ personaId: p.id, nom: p.nom, accesId: acces.id, enllac, pin, caducaAt: caducaAt.toISOString(), enviatWhatsApp, errorWhatsApp });
  }
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_ACCES_GENERAT",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { persones: out.length, demanades: d.personaIds.length, whatsapp: out.filter((o) => o.enviatWhatsApp).length, caducaAt: caducaAt.toISOString() },
    severity: "WARN",
    ...metaReq(req),
  });
  return json<AccessosGenerats>({ items: out }, { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.accessos", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = accessosRevocaSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const where = { eleccioId: e.id, revocatAt: null, OR: [{ id: { in: parsed.data.accesIds ?? [] } }, { personaId: { in: parsed.data.personaIds ?? [] } }] };
  const ids = (await prisma.diaDAcces.findMany({ where, select: { id: true } })).map((a) => a.id);
  const now = new Date();
  await prisma.$transaction([
    prisma.diaDAcces.updateMany({ where: { id: { in: ids } }, data: { revocatAt: now } }),
    prisma.diaDSessio.updateMany({ where: { accesId: { in: ids }, revocadaAt: null }, data: { revocadaAt: now } }),
  ]);
  await audit({ userId: user.id, userEmail: user.email, action: "DIAD_ACCES_REVOCAT", resource: "DiaDEleccio", resourceId: e.id, details: { revocats: ids.length }, severity: "WARN", ...metaReq(req) });
  return json<AccessosRevocatsResposta>({ ok: true, revocats: ids.length });
}
