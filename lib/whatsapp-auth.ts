/** Auth helper: només l'email autoritzat pot gestionar WhatsApp. */
import { auth } from "./auth";

export const WHATSAPP_ADMIN_EMAIL = "xlbert@proton.me";

export async function requireWhatsAppAdmin() {
  const session = await auth();
  if (!session?.user) return { ok: false as const, error: "No autenticat", status: 401 };
  if (session.user.email !== WHATSAPP_ADMIN_EMAIL) {
    return { ok: false as const, error: "Aquesta funcionalitat només està disponible per a l'administrador autoritzat", status: 403 };
  }
  return { ok: true as const, session };
}
