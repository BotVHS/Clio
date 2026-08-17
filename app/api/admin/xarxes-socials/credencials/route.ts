import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";

// ─── GET /api/admin/xarxes-socials/credencials — estat per plataforma (sense secrets) ─
export async function GET() {
  const perm = await checkPermission("admin.xarxes-socials", "VIEW");
  if (!perm.ok) return perm.response;

  const credencials = await prisma.xarxaSocialCredencial.findMany();

  const estat = (plataforma: "TWITTER" | "TELEGRAM") => {
    const c = credencials.find((x) => x.plataforma === plataforma);
    return {
      configurat: !!c,
      actiu: c?.actiu ?? false,
      verificatOk: c?.verificatOk ?? null,
      verificatError: c?.verificatError ?? null,
      verificatAt: c?.verificatAt ?? null,
      username: plataforma === "TWITTER" && c?.usernameEnc ? "••••••••" : null,
    };
  };

  return Response.json({
    TWITTER: estat("TWITTER"),
    TELEGRAM: estat("TELEGRAM"),
  });
}
