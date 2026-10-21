import { ruta, segment } from "@/lib/investigacio/api";
import { grafACsv, grafAGexf, obtenirGraf, obtenirInvestigacio } from "@/lib/investigacio/servei";

// GET /api/investigacio/[id]/graf — ?fusionar=0 per veure les entitats sense agrupar
// ?format=csv-nodes | csv-arestes | gexf per descarregar
export const GET = ruta("investigacio", "VIEW", async ({ req, auditar }) => {
  const id = segment(req, "investigacio");
  const sp = req.nextUrl.searchParams;
  const g = await obtenirGraf(id, { fusionar: sp.get("fusionar") !== "0" });
  const format = sp.get("format");
  if (!format) return g;
  const inv = await obtenirInvestigacio(id);
  const nomFitxer = inv.nom.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "investigacio";
  await auditar("EXPORT", id, { format, nodes: g.nodes.length });
  if (format === "gexf") {
    return new Response(grafAGexf(g, inv.nom), { headers: { "content-type": "application/gexf+xml; charset=utf-8", "content-disposition": `attachment; filename="${nomFitxer}.gexf"` } });
  }
  const csv = grafACsv(g);
  const cos = format === "csv-arestes" ? csv.arestes : csv.nodes;
  return new Response("﻿" + cos, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${nomFitxer}-${format === "csv-arestes" ? "vincles" : "nodes"}.csv"` } });
});
