import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

const auditMock = vi.fn<(p: unknown) => Promise<undefined>>(async () => undefined);
vi.mock("@/lib/audit-logger", () => ({
  audit: (p: unknown) => auditMock(p),
  getClientIp: (req: { headers: Headers }) => req.headers.get("x-real-ip"),
  getUserAgent: (req: { headers: Headers }) => req.headers.get("user-agent"),
}));

import { auditMunicipi, campsCanviats, canvisConfig, municipiAuditDetails } from "@/lib/municipi-audit";
import {
  AUDIT_ACTION_LABELS,
  MUNICIPI_AUDIT_CATEGORIES,
  auditActionLabel,
  auditCategoryOf,
  auditRowsToCsv,
} from "@/lib/audit-labels";
import { calcularEstadistiques, dataFiltre, filtreAuditoriaWhere, llegirFiltresAuditoria } from "@/lib/municipi-auditoria";

const ESPAI = { id: "espai_1", slug: "vilanova" };

function declaredActions(): string[] {
  const src = fs.readFileSync(path.resolve(__dirname, "..", "lib", "audit-logger.ts"), "utf-8");
  const block = src.slice(src.indexOf("export type AuditAction"), src.indexOf("export interface AuditLogParams"));
  return Array.from(block.matchAll(/"([A-Z][A-Z0-9_]+)"/g)).map((m) => m[1]);
}

describe("auditMunicipi — format uniforme", () => {
  beforeEach(() => auditMock.mockClear());

  it("sempre porta espaiId i slug (no se'ls pot sobreescriure) i converteix la llista de camps a text", () => {
    const d = municipiAuditDetails(ESPAI, { espaiId: "un_altre", slug: "x", camps: ["titol", "dataPle"], buit: undefined, n: 3 });
    expect(d).toEqual({ camps: "titol,dataPle", n: 3, espaiId: "espai_1", slug: "vilanova" });
  });

  it("escriu usuari, IP, User-Agent i la columna espaiId", async () => {
    const req = new Request("http://x", { headers: { "x-real-ip": "10.0.0.1", "user-agent": "UA" } });
    await auditMunicipi({ session: { user: { id: "u1", email: "a@b.cat" } }, access: { espai: ESPAI } }, req, {
      action: "MUNICIPI_TASCA_CREATE", resource: "MunicipiTasca", resourceId: "t1", details: { numero: 4 },
    });
    expect(auditMock).toHaveBeenCalledTimes(1);
    expect(auditMock.mock.calls[0][0]).toMatchObject({
      userId: "u1", userEmail: "a@b.cat", action: "MUNICIPI_TASCA_CREATE", resource: "MunicipiTasca", resourceId: "t1",
      espaiId: "espai_1", ipAddress: "10.0.0.1", userAgent: "UA", outcome: "SUCCESS", severity: "INFO",
      details: { numero: 4, espaiId: "espai_1", slug: "vilanova" },
    });
  });

  it("una fallada sense severitat explícita és WARN; sense petició no hi ha IP", async () => {
    await auditMunicipi({ session: { user: { id: "u1" } }, access: { espai: ESPAI } }, null, {
      action: "MUNICIPI_COMPROMIS_UPDATE", resource: "MunicipiCompromis", outcome: "FAILURE",
    });
    expect(auditMock.mock.calls[0][0]).toMatchObject({ outcome: "FAILURE", severity: "WARN", ipAddress: null, userAgent: null });
  });

  it("no llança mai encara que audit() falli", async () => {
    auditMock.mockRejectedValueOnce(new Error("bd caiguda"));
    await expect(
      auditMunicipi({ session: { user: { id: "u1" } }, access: { espai: ESPAI } }, null, { action: "MUNICIPI_CERCA", resource: "Cerca" })
    ).resolves.toBeUndefined();
  });

  it("campsCanviats: noms ordenats, sense els undefined", () => {
    expect(campsCanviats({ titol: "x", estat: undefined, ajust: 1 })).toBe("ajust,titol");
    expect(campsCanviats(null)).toBe("");
  });

  it("canvisConfig: antic → nou per a enums/booleans, «canviat» per a la resta", () => {
    expect(canvisConfig({ iaProveidor: "AUTO", actiu: true, nom: "Ajuntament de Vilanova" }, { iaProveidor: "ANTHROPIC", actiu: false, nom: "Ajuntament de Vilanova i la Geltrú" }, ["iaProveidor", "actiu", "nom"]))
      .toEqual({ iaProveidor: "AUTO→ANTHROPIC", actiu: "true→false", nom: "canviat" });
    expect(canvisConfig({ estat: "PENDENT" }, { estat: "PENDENT" }, ["estat"])).toEqual({});
    expect(canvisConfig({ estat: "PENDENT" }, { estat: undefined }, ["estat"])).toEqual({});
  });
});

describe("etiquetes d'auditoria", () => {
  const declared = declaredActions();

  it("totes les accions dels espais municipals tenen etiqueta explícita", () => {
    const municipals = declared.filter((a) => a.startsWith("MUNICIPI_") || a.startsWith("ESPAI_MUNICIPAL_"));
    const sense = municipals.filter((a) => !AUDIT_ACTION_LABELS[a]);
    expect(sense, `Sense etiqueta: ${sense.join(", ")}`).toEqual([]);
  });

  it("cap etiqueta no fa referència a una acció inexistent", () => {
    const set = new Set(declared);
    expect(Object.keys(AUDIT_ACTION_LABELS).filter((a) => !set.has(a))).toEqual([]);
  });

  it("les accions municipals tenen categoria", () => {
    const sense = declared
      .filter((a) => a.startsWith("MUNICIPI_") && !["MUNICIPI_CREATE", "MUNICIPI_UPDATE", "MUNICIPI_DELETE"].includes(a))
      .filter((a) => !auditCategoryOf(a));
    expect(sense).toEqual([]);
    expect(auditCategoryOf("MUNICIPI_ROL_UPDATE")?.id).toBe("rols");
    expect(auditCategoryOf("MUNICIPI_CERCA")?.id).toBe("cerca");
    expect(auditCategoryOf("MUNICIPI_PLE_CERCA")?.id).toBe("plens");
  });

  it("compon una etiqueta per a les accions sense text explícit", () => {
    expect(auditActionLabel("DRIVE_FOLDER_CREATE")).toBe("Creació · drive folder");
    expect(auditActionLabel("WHATEVER")).toBe("Whatever");
    expect(auditActionLabel("MUNICIPI_TASCA_CREATE")).toBe("Nova targeta");
  });

  it("CSV: escapa cometes, neutralitza fórmules i duu BOM", () => {
    const csv = auditRowsToCsv([
      { id: "1", timestamp: new Date("2026-10-01T10:00:00Z"), userEmail: "=cmd|calc", action: "MUNICIPI_CERCA", resource: "Cerca", resourceId: null, outcome: "SUCCESS", severity: "INFO", ipAddress: "1.2.3.4", details: { a: 'x"y' } },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    const [, row] = csv.slice(1).split("\r\n");
    expect(row).toContain(`"'=cmd|calc"`);
    expect(row).toContain(`"Cerca universal"`);
    expect(row).toContain(`"{""a"":""x\\""y""}"`);
  });
});

describe("auditoria de l'espai — abast i filtres", () => {
  it("sense filtres, només l'espai", () => {
    expect(filtreAuditoriaWhere("e1", llegirFiltresAuditoria(new URLSearchParams()))).toEqual({ espaiId: "e1" });
  });

  it("amb filtres, l'espai sempre s'hi afegeix (cap paràmetre no el substitueix)", () => {
    const sp = new URLSearchParams({ espaiId: "e2", usuari: "u1", categoria: "rols", resultat: "FAILURE", severitat: "WARN", recurs: "MunicipiRol", q: "rol", desde: "2026-10-01", fins: "2026-10-02" });
    const w = filtreAuditoriaWhere("e1", llegirFiltresAuditoria(sp)) as { AND: Array<Record<string, unknown>> };
    expect(w.AND[w.AND.length - 1]).toEqual({ espaiId: "e1" });
    expect(JSON.stringify(w)).not.toContain("e2");
    expect(w.AND).toContainEqual({ userId: "u1" });
    expect(w.AND).toContainEqual({ outcome: "FAILURE" });
    expect(w.AND).toContainEqual({ OR: [{ action: { startsWith: "MUNICIPI_ROL_" } }] });
    expect(w.AND).toContainEqual({ timestamp: { gte: new Date("2026-10-01T00:00:00.000Z"), lte: new Date("2026-10-02T23:59:59.999Z") } });
    // La cerca lliure també troba accions per l'etiqueta («rol» → Creació de rol...)
    const or = (w.AND.find((c) => "OR" in c && JSON.stringify(c).includes("insensitive")) as { OR: Array<Record<string, unknown>> }).OR;
    expect(or.some((c) => JSON.stringify(c).includes("MUNICIPI_ROL_CREATE"))).toBe(true);
  });

  it("descarta valors no vàlids", () => {
    const f = llegirFiltresAuditoria(new URLSearchParams({ resultat: "OK", severitat: "PANIC", categoria: "res", desde: "ahir" }));
    expect(f).toMatchObject({ resultat: null, severitat: null, categoria: null, desde: null });
    expect(dataFiltre("2026-02-30x")).toBeNull();
  });

  it("totes les categories tenen prefixos", () => {
    for (const c of MUNICIPI_AUDIT_CATEGORIES) expect(c.prefixes.length).toBeGreaterThan(0);
  });

  it("estadístiques: dies buits inclosos, fallades, denegacions i usuaris més actius", () => {
    const ev = (dia: string, userId: string | null, outcome = "SUCCESS", action = "MUNICIPI_CERCA") => ({
      timestamp: new Date(`${dia}T10:00:00Z`), userId, userEmail: userId ? `${userId}@x.cat` : null, outcome, action,
    });
    const s = calcularEstadistiques(
      [ev("2026-10-01", "u1"), ev("2026-10-01", "u1"), ev("2026-10-03", "u2", "FAILURE", "MUNICIPI_ACCESS_DENIED"), ev("2026-10-03", null)],
      new Date("2026-10-01T00:00:00Z"),
      new Date("2026-10-03T20:00:00Z")
    );
    expect(s.perDia).toEqual([
      { dia: "2026-10-01", n: 2, fallades: 0 },
      { dia: "2026-10-02", n: 0, fallades: 0 },
      { dia: "2026-10-03", n: 2, fallades: 1 },
    ]);
    expect(s.total).toBe(4);
    expect(s.fallades).toBe(1);
    expect(s.denegacions).toBe(1);
    expect(s.usuarisActius).toBe(3);
    expect(s.topUsuaris[0]).toEqual({ userId: "u1", email: "u1@x.cat", n: 2 });
  });
});
