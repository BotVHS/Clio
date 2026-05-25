import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  try {
    const body = await req.json();
    const updated = await prisma.whatsAppContact.update({
      where: { id: params.id },
      data: {
        ...(body.nom !== undefined && { nom: String(body.nom) }),
        ...(body.notes !== undefined && { notes: body.notes ? String(body.notes) : null }),
        ...(body.autoritzat !== undefined && { autoritzat: !!body.autoritzat }),
      },
    });
    return NextResponse.json(updated);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error", "UPDATE_ERROR", 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);
  try {
    await prisma.whatsAppContact.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error", "DELETE_ERROR", 500);
  }
}
