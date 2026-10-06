import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { ACCIONS, AREA_DE_FUNCIONALITAT, funcionalitatDe, type MatriuExport } from "@/lib/parlament-permisos-contracte";
import { accionsDeRol, calculaEfectius } from "@/lib/parlament-permisos-motor";
import { MEMBRE_MOTOR_SELECT, membreMotorDesDeFila } from "@/lib/parlament-permisos-db";

type Params = { params: { slug: string } };

function csvCell(v: string): string {
  // Evita la injecció de fórmules en fulls de càlcul
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * GET /api/parlament/espais/[slug]/permisos/matriu?format=csv|json — matriu de
 * permisos: accions × rols i accions × membres (efectius, amb àmbit marcat «*»).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "rols.exportar");
  if (!perm.ok) return perm.response;
  const { access } = perm;
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
  const veuContacte = potParlament(access, "membres.veure_contacte");

  const [rols, membres] = await Promise.all([
    prisma.parlamentRol.findMany({
      where: { espaiId: access.espai.id },
      select: { id: true, nom: true, sistema: true, permisos: true },
      orderBy: [{ sistema: "desc" }, { prioritat: "desc" }, { nom: "asc" }],
    }),
    prisma.parlamentMembre.findMany({
      where: { espaiId: access.espai.id },
      select: { ...MEMBRE_MOTOR_SELECT, user: { select: { name: true, email: true } } },
      orderBy: { user: { name: "asc" } },
    }),
  ]);

  const ara = new Date();
  const out: MatriuExport = {
    generat: ara.toISOString(),
    espai: { slug: access.espai.slug, nom: access.espai.nom },
    accions: ACCIONS.map((a) => ({ clau: a.clau, label: a.label, funcionalitat: funcionalitatDe(a.clau), area: AREA_DE_FUNCIONALITAT[funcionalitatDe(a.clau)] })),
    rols: rols.map((r) => ({ id: r.id, nom: r.nom, permeses: accionsDeRol(r) })),
    membres: membres.map((m) => {
      const ef = calculaEfectius({ master: false, clioAdmin: false, espaiActiu: access.espai.actiu, membre: membreMotorDesDeFila(m), ara });
      return {
        id: m.id,
        nom: m.user.name,
        email: veuContacte ? m.user.email : null,
        rols: Array.from(new Set([m.rol.nom, ...m.rols.map((a) => a.rol.nom)])),
        actiu: ef.entrar,
        permeses: Array.from(ef.permeses).sort(),
        ambits: ef.ambits,
      };
    }),
  };

  await auditParlament(perm, req, {
    action: "PARLAMENT_ROL_MATRIU_EXPORT",
    resource: "EspaiParlamentari",
    resourceId: access.espai.id,
    details: { format, rols: rols.length, membres: membres.length },
    severity: "WARN",
  });

  const nom = `permisos-${access.espai.slug}-${ara.toISOString().slice(0, 10)}`;
  if (format === "json") {
    return new NextResponse(JSON.stringify(out, null, 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}.json"`, "Cache-Control": "private, no-store" },
    });
  }
  const cap = ["Tipus", "Nom", "Rols", "Actiu", ...ACCIONS.map((a) => a.clau)];
  const files: string[][] = [
    ...out.rols.map((r) => {
      const s = new Set(r.permeses);
      return ["Rol", r.nom, "", "", ...ACCIONS.map((a) => (s.has(a.clau) ? "X" : ""))];
    }),
    ...out.membres.map((m) => {
      const s = new Set(m.permeses);
      return ["Membre", m.nom ?? m.email ?? m.id, m.rols.join(" + "), m.actiu ? "sí" : "no", ...ACCIONS.map((a) => (s.has(a.clau) ? (m.ambits[a.clau] ? "X*" : "X") : ""))];
    }),
  ];
  const csv = "﻿" + [cap, ...files].map((f) => f.map(csvCell).join(";")).join("\r\n") + "\r\n";
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}.csv"`, "Cache-Control": "private, no-store" },
  });
}
