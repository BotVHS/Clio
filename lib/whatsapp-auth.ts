/** Auth helper: gestionar WhatsApp requereix el permís delegable admin.xarxes-socials (EDIT). */
import { auth } from "./auth";
import { hasPermission } from "./permissions";

export async function requireWhatsAppAdmin() {
  const session = await auth();
  if (!session?.user) return { ok: false as const, error: "No autenticat", status: 401 };
  const allowed = await hasPermission(session.user.id, session.user.role, "admin.xarxes-socials", "EDIT");
  if (!allowed) {
    return { ok: false as const, error: "No tens permís per gestionar les integracions de Xarxes Socials", status: 403 };
  }
  return { ok: true as const, session };
}
