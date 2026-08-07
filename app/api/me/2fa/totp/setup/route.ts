import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { generateTotpSecret, encryptTotpSecret } from "@/lib/two-factor";

// ─── POST /api/me/2fa/totp/setup ──────────────────────────────────────────────
// Genera un secret TOTP nou (pendent fins que /confirm el verifiqui). Si ja hi
// havia un TOTP confirmat i actiu, es manté intacte fins que /confirm verifiqui
// el nou codi — evita que un intent abandonat deixi l'usuari sense 2FA.
export async function POST() {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { secretBase32, otpauthUrl } = await generateTotpSecret(session.user.email);

  await prisma.$transaction([
    prisma.twoFactorCredential.deleteMany({ where: { userId: session.user.id, type: "TOTP", confirmed: false } }),
    prisma.twoFactorCredential.create({
      data: {
        userId: session.user.id,
        type: "TOTP",
        secretEnc: encryptTotpSecret(secretBase32),
        confirmed: false,
      },
    }),
  ]);

  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 220 });

  return NextResponse.json({ secret: secretBase32, otpauthUrl, qrDataUrl });
}
