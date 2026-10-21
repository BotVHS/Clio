import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { cronologia, detallEntitat, enriqueixEntitat } from "@/lib/investigacio/servei";

// GET /api/investigacio/entitats/[id o slug]?investigacio=<id>&cronologia=1
export const GET = ruta("investigacio", "VIEW", async ({ req }) => {
  const id = segment(req, "entitats");
  const sp = req.nextUrl.searchParams;
  if (sp.get("cronologia") === "1") return cronologia(id);
  return detallEntitat(id, sp.get("investigacio"));
});

// POST — descarrega ara la fitxa, l'historial de càrrecs i els actes
export const POST = ruta("investigacio", "EDIT", async ({ req, body, auditar }) => {
  const id = segment(req, "entitats");
  const d = z.object({ carrecs: z.boolean().optional(), actes: z.boolean().optional(), pagines: z.number().int().min(1).max(20).optional() }).parse(body ?? {});
  const r = await enriqueixEntitat(id, d);
  await auditar("ENRIQUIR", null, { entitat: id, ...r });
  return r;
});
