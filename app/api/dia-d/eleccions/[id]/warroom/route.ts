/**
 * GET /api/dia-d/eleccions/[id]/warroom — instantània del war room (diad.warroom VIEW).
 * ?des=<ISO> limita el feed als canvis posteriors. Cache de 4 s (Redis) i ETag/304 per al
 * sondeig cada 5 s.
 */
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { checkPermission } from "@/lib/api-permissions";
import { getOrSetCache } from "@/lib/cache";
import { CAPCALERES_DIAD, carregaEleccio, noTrobat } from "@/lib/diad";
import { construeixWarRoom } from "@/lib/diad-warroom";
import type { WarRoomResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.warroom", "VIEW");
  if (!perm.ok) return perm.response;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const desRaw = req.nextUrl.searchParams.get("des");
  const des = desRaw && !Number.isNaN(Date.parse(desRaw)) ? new Date(desRaw) : null;
  const dades = await getOrSetCache<WarRoomResposta>(`diad:warroom:${e.id}:${des?.toISOString() ?? "-"}`, 4, () => construeixWarRoom(e, des));
  const { generatAt, ...resta } = dades;
  void generatAt;
  const etag = `W/"${createHash("sha1").update(JSON.stringify(resta)).digest("base64url").slice(0, 27)}"`;
  if (req.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers: { ...CAPCALERES_DIAD, ETag: etag } });
  return NextResponse.json(dades, { headers: { ...CAPCALERES_DIAD, ETag: etag } });
}
