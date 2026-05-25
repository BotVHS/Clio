import { NextResponse } from "next/server";
import { connectWhatsApp } from "@/lib/whatsapp";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";

export async function POST() {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  try {
    // No esperem (connectWhatsApp arranca el procés async i el QR es generarà aviat)
    connectWhatsApp().catch((e) => console.error("[whatsapp connect]", e));
    return NextResponse.json({ ok: true, msg: "Connexió iniciada. Consulta l'estat per veure el QR." });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : "Error connectant", "CONNECT_ERROR", 500);
  }
}
