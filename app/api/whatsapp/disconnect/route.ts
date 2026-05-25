import { NextResponse } from "next/server";
import { disconnectWhatsApp } from "@/lib/whatsapp";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";

export async function POST() {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);
  try {
    await disconnectWhatsApp();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error desconnectant", "DISCONNECT_ERROR", 500);
  }
}
