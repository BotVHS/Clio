// GET /api/drive/plantilles — plantilles visibles per a l'usuari + opcions del formulari
// (diputats, comissions, legislatura i grup per defecte) per a "Nou des de plantilla".
import { checkPermission } from "@/lib/api-permissions";
import { prisma } from "@/lib/prisma";
import { llistarPlantilles } from "@/lib/drive-plantilles";
import { LEGISLATURA_DEFECTE } from "@/lib/drive-tramit-core";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const [plantilles, diputats, comissions] = await Promise.all([
    llistarPlantilles(session.user),
    prisma.parlamentPerson.findMany({ where: { actiu: true }, orderBy: { nom: "asc" }, select: { codiPersona: true, nom: true } }),
    prisma.comissio.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true } }),
  ]);

  return Response.json({
    plantilles,
    diputats: diputats.map((d) => ({ codi: d.codiPersona, nom: d.nom })),
    comissions,
    legislatura: process.env.PARLAMENT_LEGISLATURA || LEGISLATURA_DEFECTE,
    grup: process.env.GRUP_PARLAMENTARI || "",
  });
}
