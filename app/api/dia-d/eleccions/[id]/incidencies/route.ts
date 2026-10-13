/**
 * GET /api/dia-d/eleccions/[id]/incidencies — incidències i sol·licituds de tota l'elecció
 * (diad.incidencies VIEW) amb el mateix format que la cua de coordinació.
 * Filtres: kind=INCIDENCIA|SOLLICITUD, estat=OBERTA,PRESA…, oberts=1, des=<ISO>, mesaId, municipiIne.
 * El triatge es fa amb PATCH /api/public/dia-d/coord/[entitat]/[id]?eleccio=<id>.
 */
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { carregaEleccio, json, noTrobat } from "@/lib/diad";
import { actorDeClio } from "@/lib/diad-acces";
import { carregaElements, resumCua } from "@/lib/diad-triatge";
import { DIAD_ENUMS, type CuaResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.incidencies", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const actor = actorDeClio(user, e, await hasPermission(user.id, user.role, "diad.incidencies", "EDIT"));
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("kind");
  const estats = (sp.get("estat") ?? "").split(",").filter((x): x is (typeof DIAD_ENUMS.estatTriatge)[number] => (DIAD_ENUMS.estatTriatge as readonly string[]).includes(x));
  const desRaw = sp.get("des");
  let items = await carregaElements(actor, {
    kind: kind === "INCIDENCIA" || kind === "SOLLICITUD" ? kind : undefined,
    nomesOberts: sp.get("oberts") === "1",
    estat: estats,
    des: desRaw && !Number.isNaN(Date.parse(desRaw)) ? new Date(desRaw) : null,
    limit: 1000,
  });
  const mesaId = sp.get("mesaId");
  const ine = sp.get("municipiIne");
  if (mesaId) items = items.filter((i) => i.mesaId === mesaId);
  if (ine) items = items.filter((i) => i.municipiIne === ine);
  return json<CuaResposta>({ generatAt: new Date().toISOString(), items, resum: resumCua(items, actor), ambits: [{ nivell: "NACIONAL", etiqueta: "Catalunya" }] });
}
