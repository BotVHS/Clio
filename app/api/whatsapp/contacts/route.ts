import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";

/** Normalitza un JID o telèfon. Si ja conté @ (lid o s.whatsapp.net), el preserva.
 *  Si és només dígits, els tracta com a telèfon i afegeix @s.whatsapp.net. */
function normalizeJid(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  // Ja és un JID complet (conté @)
  if (trimmed.includes("@")) {
    // Validem format mínim
    if (/@(s\.whatsapp\.net|lid|c\.us|g\.us)$/.test(trimmed)) return trimmed;
    return trimmed;
  }
  // Només dígits → telèfon
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  return `${digits}@s.whatsapp.net`;
}

export async function GET() {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  const items = await prisma.whatsAppContact.findMany({ orderBy: { createdAt: "desc" } });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  let body: { phone?: string; jid?: string; nom?: string; notes?: string; autoritzat?: boolean };
  try { body = await req.json(); } catch { return errorResponse("JSON invàlid", "BAD_REQUEST", 400); }

  if (!body.nom?.trim()) return errorResponse("Cal un nom", "VALIDATION_ERROR", 400);

  let jid = body.jid?.trim();
  if (!jid && body.phone) jid = normalizeJid(body.phone);
  if (!jid) return errorResponse("Cal un telèfon o JID", "VALIDATION_ERROR", 400);

  try {
    const contact = await prisma.whatsAppContact.upsert({
      where: { jid },
      create: {
        jid,
        nom: body.nom.trim(),
        notes: body.notes?.trim() || null,
        autoritzat: body.autoritzat !== false,
        afegitPer: guard.session.user.email || "",
      },
      update: {
        nom: body.nom.trim(),
        notes: body.notes?.trim() || null,
        autoritzat: body.autoritzat !== false,
      },
    });
    return NextResponse.json(contact, { status: 201 });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error creant contacte", "CREATE_ERROR", 500);
  }
}
