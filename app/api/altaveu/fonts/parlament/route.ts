import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { canEnterParlament, getParlamentAccess, potSobreOrgan, type ParlamentAccess } from "@/lib/parlament-espai-access";
import { requireAltaveuApi } from "@/lib/altaveu/acces";
import { ID_RE, type FontParlamentResum } from "@/lib/altaveu/api";

import type { IntervencioFont } from "@/components/altaveu/mitjans/tipus";

export const dynamic = "force-dynamic";


function potVeureVideo(access: ParlamentAccess, organ: string | null | undefined): boolean {
  return potSobreOrgan(access, [organ === "46" ? "plens.veure" : "comissions.veure"], [organ ?? null]);
}

/**
 * GET /api/altaveu/fonts/parlament?q=                 → { videos: FontParlamentResum[] }
 * GET /api/altaveu/fonts/parlament?slug=&videoId=     → { video, intervencions: IntervencioFont[] }
 * Vídeos de sessions dels espais parlamentaris on l'usuari pot entrar. Només els
 * que tenen còpia local (fitxerEstat = COMPLETAT) es poden importar (MVP).
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  if (ctx.municipiOnly) return NextResponse.json({ videos: [] });
  const sp = req.nextUrl.searchParams;
  const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { mcpOnly: true } });
  const user = { id: ctx.userId, role: ctx.role, municipiOnly: ctx.municipiOnly, mcpOnly: !!u?.mcpOnly };
  const slugFiltre = sp.get("slug");
  const espais = await prisma.espaiParlamentari.findMany({ where: { actiu: true, ...(slugFiltre ? { slug: slugFiltre } : {}) }, select: { slug: true } });
  const accessos = new Map<string, ParlamentAccess>();
  for (const e of espais) {
    const a = await getParlamentAccess(user, e.slug);
    if (a && canEnterParlament(a)) accessos.set(a.espai.id, a);
  }
  if (!accessos.size) return slugFiltre ? errorResponse("No trobat", "NOT_FOUND", 404) : NextResponse.json({ videos: [] });

  const select = { id: true, espaiId: true, titol: true, data: true, duradaSeg: true, fitxerEstat: true, signes: true, sessio: { select: { organCodi: true, organNom: true } } } as const;
  const resum = (v: { id: string; espaiId: string; titol: string; data: Date; duradaSeg: number | null; fitxerEstat: string | null }): FontParlamentResum => ({
    slug: accessos.get(v.espaiId)!.espai.slug,
    videoId: v.id,
    titol: v.titol,
    data: v.data.toISOString(),
    durada: v.duradaSeg,
    disponible: v.fitxerEstat === "COMPLETAT",
  });

  const videoId = sp.get("videoId");
  if (videoId) {
    if (!ID_RE.test(videoId)) return errorResponse("Vídeo no trobat", "NOT_FOUND", 404);
    const v = await prisma.parlamentSessioVideo.findFirst({ where: { id: videoId, espaiId: { in: Array.from(accessos.keys()) } }, select });
    if (!v || !potVeureVideo(accessos.get(v.espaiId)!, v.sessio?.organCodi)) return errorResponse("Vídeo no trobat", "NOT_FOUND", 404);
    const ints = await prisma.parlamentIntervencioVideo.findMany({
      where: { videoId: v.id },
      select: { offsetSeg: true, fiSeg: true, duradaSeg: true, orador: true, grup: true, tipus: true },
      orderBy: { ordre: "asc" },
      take: 600,
    });
    return NextResponse.json({
      video: resum(v),
      intervencions: ints.map((i) => ({ inici: i.offsetSeg, fi: i.fiSeg ?? i.offsetSeg + (i.duradaSeg ?? 0), orador: i.orador, grup: i.grup, tipus: i.tipus }) satisfies IntervencioFont),
    });
  }

  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const videos = await prisma.parlamentSessioVideo.findMany({
    where: {
      espaiId: { in: Array.from(accessos.keys()) },
      signes: false,
      ...(q ? { OR: [{ titol: { contains: q, mode: "insensitive" } }, { sessio: { organNom: { contains: q, mode: "insensitive" } } }] } : {}),
    },
    select,
    orderBy: [{ fitxerEstat: "asc" }, { data: "desc" }],
    take: 80,
  });
  return NextResponse.json({
    videos: videos
      .filter((v) => potVeureVideo(accessos.get(v.espaiId)!, v.sessio?.organCodi))
      .sort((a, b) => b.data.getTime() - a.data.getTime())
      .slice(0, 40)
      .map(resum),
  });
}
