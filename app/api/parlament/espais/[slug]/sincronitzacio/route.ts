import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament, canvisConfig } from "@/lib/parlament-espai-audit";
import { estatFonts, historialSync, llancaSync } from "@/lib/parlament-sync";
import { aturaCarrega, estatCarrega, iniciaCarrega } from "@/lib/parlament-sync-carrega";
import { fontSync } from "@/lib/parlament-sync-fonts";
import { TERMINIS_AUTO, llegeixConfigSync } from "@/lib/parlament-sync-tipus";

type Params = { params: { slug: string } };

/**
 * GET /api/parlament/espais/[slug]/sincronitzacio[?font=&limit=] — fonts
 * registrades amb el seu estat, configuració i historial d'execucions.
 * També el pot consultar qui veu les iniciatives (per a l'estat de l'Inici).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["sincronitzacio.veure", "iniciatives.veure", "composicio.veure"]);
  if (!perm.ok) return perm.response;
  const espai = perm.access.espai;
  const sp = req.nextUrl.searchParams;
  const font = sp.get("font");
  const [fonts, historial, carrega] = await Promise.all([
    estatFonts(espai.id),
    historialSync(espai.id, { font: font && fontSync(font) ? font : null, limit: parseInt(sp.get("limit") ?? "30", 10) || 30 }),
    estatCarrega(espai.id).catch(() => null),
  ]);
  return NextResponse.json({ legislatura: espai.legislatura, config: llegeixConfigSync(espai.syncConfig), fonts, historial, carrega });
}

const postSchema = z.object({
  font: z.string().min(1).max(64).optional(),
  /**
   * "historic" = «Recarrega l'històric» (reinicia els cursors i recorre tota la legislatura);
   * "carrega" = «Càrrega completa» (totes les fonts, en paral·lel i contínuament, fins que les cues són buides);
   * "atura-carrega" = atura la càrrega completa en curs.
   */
  mode: z.enum(["incremental", "historic", "carrega", "atura-carrega"]).optional(),
});

/**
 * POST { font, mode? } — «Sincronitza ara» (mode incremental, per defecte) o
 * «Recarrega l'històric» (mode "historic", només per a les fonts que l'admeten):
 * llança la font en segon pla (202).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.executar");
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espai = perm.access.espai;
  if (parsed.data.mode === "carrega") {
    const c = await iniciaCarrega(espai.id, { disparadaPer: perm.session.user.id, motiu: "MANUAL" });
    if (!c.ok) {
      return errorResponse(c.motiu === "SENSE_LEGISLATURA" ? "Configura la legislatura de l'espai abans de sincronitzar" : "Espai no trobat", "VALIDATION_ERROR", 400);
    }
    if (c.jaEnCurs) return NextResponse.json({ error: "La càrrega completa ja està en curs", code: "EN_CURS" }, { status: 409 });
    await auditParlament(perm, req, { action: "PARLAMENT_SYNC_CARREGA", resource: "EspaiParlamentari", resourceId: espai.id, details: { mode: "CARREGA" } });
    return NextResponse.json({ ok: true }, { status: 202 });
  }
  if (parsed.data.mode === "atura-carrega") {
    const ok = await aturaCarrega(espai.id);
    if (!ok) return errorResponse("No hi ha cap càrrega completa en curs", "NOT_FOUND", 404);
    await auditParlament(perm, req, { action: "PARLAMENT_SYNC_CARREGA_ATURA", resource: "EspaiParlamentari", resourceId: espai.id, details: { mode: "CARREGA" } });
    return NextResponse.json({ ok: true });
  }
  if (!parsed.data.font || !fontSync(parsed.data.font)) return errorResponse("Font de sincronització desconeguda", "VALIDATION_ERROR", 400);
  const historic = parsed.data.mode === "historic";
  if (historic && !fontSync(parsed.data.font)?.historic) {
    return errorResponse("Aquesta font no té càrrega de l'històric", "VALIDATION_ERROR", 400);
  }
  const font = parsed.data.font;
  const r = await llancaSync(espai.id, font, { disparadaPer: perm.session.user.id, mode: historic ? "HISTORIC" : "INCREMENTAL" });
  if (!r.ok) {
    const missatges = {
      EN_CURS: "Aquesta font ja s'està sincronitzant",
      SENSE_LEGISLATURA: "Configura la legislatura de l'espai abans de sincronitzar",
      ESPAI_NO_TROBAT: "Espai no trobat",
      FONT_DESCONEGUDA: "Font de sincronització desconeguda",
    } as const;
    return NextResponse.json({ error: missatges[r.motiu], code: r.motiu, id: r.id ?? null }, { status: r.motiu === "EN_CURS" ? 409 : 400 });
  }
  r.promesa.catch(() => null);
  await auditParlament(perm, req, {
    action: historic ? "PARLAMENT_SYNC_HISTORIC" : "PARLAMENT_SYNC_RUN", resource: "ParlamentSincronitzacio", resourceId: r.id,
    details: { font, mode: historic ? "HISTORIC" : "INCREMENTAL" },
  });
  return NextResponse.json({ ok: true, id: r.id }, { status: 202 });
}

const patchSchema = z
  .object({ auto: z.boolean().optional(), terminis: z.enum(TERMINIS_AUTO).optional() })
  .refine((b) => b.auto !== undefined || b.terminis !== undefined, { message: "Res a actualitzar" });

/** PATCH { auto?, terminis? } — configuració de la sincronització de l'espai. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "sincronitzacio.configurar");
  if (!perm.ok) return perm.response;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espai = perm.access.espai;
  const abans = llegeixConfigSync(espai.syncConfig);
  const despres = { ...abans, ...parsed.data };
  await prisma.espaiParlamentari.update({ where: { id: espai.id }, data: { syncConfig: despres as unknown as Prisma.InputJsonValue } });
  await auditParlament(perm, req, {
    action: "PARLAMENT_SYNC_CONFIG_UPDATE", resource: "EspaiParlamentari", resourceId: espai.id,
    details: canvisConfig(abans as unknown as Record<string, unknown>, despres as unknown as Record<string, unknown>, ["auto", "terminis"]),
  });
  return NextResponse.json({ ok: true, config: despres });
}
