// GET /api/drive/export-csv?parentId=X — exportar llistat de fitxers com a CSV
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkPermission } from "@/lib/api-permissions";
import { withUserStars } from "@/lib/drive-stars";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";

function escapeCsvValue(value: string): string {
  const escaped = value.replace(/"/g, '""');
  // Prevent CSV/formula injection
  if (/^[=+\-@\t\r]/.test(escaped)) return `'${escaped}`;
  return escaped;
}

export async function GET(req: NextRequest) {
  const perm = await checkPermission("drive.exportar", "VIEW");
  if (!perm.ok) return perm.response;

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "DATA_EXPORT", resource: "DriveNode",
    details: { format: "csv" }, outcome: "SUCCESS", severity: "WARN",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });
  const session = perm.session;

  // SEC-019: Rate limiting per evitar exfiltració massiva de dades — 10 exports/hora
  const rl = checkRateLimit(`export-csv:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!rl.allowed) {
    return errorResponse("Massa exportacions en poc temps. Torna-ho a intentar en una hora.", "RATE_LIMITED", 429);
  }

  const { searchParams } = new URL(req.url);
  const parentId = searchParams.get("parentId") ?? null;
  const shared = searchParams.get("shared") === "true";

  const where = shared
    ? { parentId, esCompartit: true, eliminat: false }
    : { parentId, ownerId: session.user.id, eliminat: false };

  const rawNodes = await prisma.driveNode.findMany({
    where,
    orderBy: [{ tipus: "asc" }, { nom: "asc" }],
    select: {
      id: true,
      nom: true,
      tipus: true,
      mimetype: true,
      mida: true,
      createdAt: true,
      updatedAt: true,
      tags: true,
      resumIA: true,
      esCompartit: true,
    },
  });
  // Estrelles per usuari (DriveStar)
  const nodes = await withUserStars(session.user.id, rawNodes);

  const header =
    "Nom,Tipus,Mida (bytes),Mimetype,Data creació,Darrera modificació,Etiquetat,Compartit,Tags,Resum IA\n";

  const rows = nodes
    .map((n) =>
      [
        `"${escapeCsvValue(n.nom)}"`,
        escapeCsvValue(n.tipus),
        n.mida?.toString() ?? "",
        escapeCsvValue(n.mimetype ?? ""),
        new Date(n.createdAt).toISOString(),
        new Date(n.updatedAt).toISOString(),
        n.estelat ? "Sí" : "No",
        n.esCompartit ? "Sí" : "No",
        `"${escapeCsvValue((n.tags ?? []).join(", "))}"`,
        `"${escapeCsvValue((n.resumIA ?? "").replace(/\n/g, " "))}"`,
      ].join(",")
    )
    .join("\n");

  const csv = "\uFEFF" + header + rows; // BOM for Excel compatibility

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="clio-drive-${Date.now()}.csv"`,
    },
  });
}
