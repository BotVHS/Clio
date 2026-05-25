import { NextResponse } from "next/server";
import { getWAStatus } from "@/lib/whatsapp";
import { requireWhatsAppAdmin } from "@/lib/whatsapp-auth";
import { errorResponse } from "@/lib/api-utils";
import QRCode from "qrcode";

export async function GET() {
  const guard = await requireWhatsAppAdmin();
  if (!guard.ok) return errorResponse(guard.error, "FORBIDDEN", guard.status);

  const status = getWAStatus();
  let qrDataUrl: string | null = null;
  if (status.qr) {
    try {
      qrDataUrl = await QRCode.toDataURL(status.qr, { width: 320, margin: 2 });
    } catch {}
  }

  return NextResponse.json({
    state: status.state,
    qrDataUrl,
    botJid: status.botJid,
    botName: status.botName,
    lastError: status.lastError,
    startedAt: status.startedAt,
  });
}
