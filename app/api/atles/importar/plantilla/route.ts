import { type NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { guarda } from "@/lib/atles-api";
import { PLANTILLES } from "@/lib/atles-import";
import type { AtlesImportTipus } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/importar/plantilla?tipus=&format=csv|xlsx — plantilla buida amb una fila d'exemple (sense dades reals). */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.importar", "EDIT");
  if (!g.ok) return g.response;
  const tipus = (req.nextUrl.searchParams.get("tipus") ?? "") as AtlesImportTipus;
  const p = PLANTILLES[tipus];
  if (!p) return errorResponse("Tipus no vàlid", "VALIDATION_ERROR", 400);
  const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const nom = `atles-plantilla-${tipus.toLowerCase()}.${format}`;
  if (format === "csv") {
    const cel = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const csv = "﻿" + [p.capcalera.map(cel).join(";"), p.exemple.map(cel).join(";")].join("\r\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}"` } });
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tipus);
  ws.addRow(p.capcalera).font = { bold: true };
  ws.addRow(p.exemple);
  const buf = await wb.xlsx.writeBuffer();
  return new Response(Buffer.from(buf as ArrayBuffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nom}"` } });
}
