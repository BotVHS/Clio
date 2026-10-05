/**
 * Composició del Parlament — part amb BD. NOMÉS servidor.
 *
 * Desa (upsert per codi extern) els grups i diputats analitzats per
 * lib/parlament-composicio.ts dins d'una transacció, per espai i legislatura.
 * Amb `simular` no escriu res: calcula el mateix resum per a la previsualització.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  esGrupPropi,
  normalitzaLegislatura,
  type DiputatImport,
  type GrupImport,
  type ResultatComposicio,
} from "./parlament-composicio";

export interface OpcionsImportacio {
  /** Marca com a baixa (actiu=false) els diputats actius de la legislatura que no surten al fitxer */
  marcarBaixes?: boolean;
  /** No escriu res; només calcula el resum */
  simular?: boolean;
}

export interface ResumImportacio {
  simulat: boolean;
  legislatura: string;
  grupsCreats: number;
  grupsActualitzats: number;
  diputatsCreats: number;
  diputatsActualitzats: number;
  diputatsDonatsDeBaixa: number;
  /** Diputats que es donarien de baixa (noms), per a la previsualització */
  baixes: string[];
  errors: string[];
  avisos: string[];
  /** Mostra de les primeres files per a la previsualització */
  mostra: {
    grups: Array<Pick<GrupImport, "codi" | "nom" | "sigles" | "color" | "tipus"> & { nou: boolean; propi: boolean }>;
    diputats: Array<Pick<DiputatImport, "codi" | "nomComplet" | "grupCodi" | "circumscripcio" | "actiu"> & { nou: boolean; grup: string | null }>;
  };
  totals: { grups: number; diputats: number };
}

const MOSTRA = 12;

const dia = (s: string | null): Date | null => (s ? new Date(`${s}T00:00:00.000Z`) : null);
const json = (v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull => (v === null || v === undefined ? Prisma.DbNull : (v as Prisma.InputJsonValue));

/** Legislatura de treball: la del fitxer o, si no en porta, la de l'espai. */
export function legislaturaImportacio(parsed: ResultatComposicio, espai: { legislatura: string | null }): string | null {
  return parsed.legislatura ?? normalitzaLegislatura(espai.legislatura);
}

export async function importarComposicio(
  espai: { id: string; legislatura: string | null; grupPropi: string | null },
  parsed: ResultatComposicio,
  opts: OpcionsImportacio = {}
): Promise<ResumImportacio> {
  const simular = !!opts.simular;
  const errors = [...parsed.errors];
  const avisos = [...parsed.avisos];
  const legislatura = legislaturaImportacio(parsed, espai) ?? "";
  const resum: ResumImportacio = {
    simulat: simular,
    legislatura,
    grupsCreats: 0,
    grupsActualitzats: 0,
    diputatsCreats: 0,
    diputatsActualitzats: 0,
    diputatsDonatsDeBaixa: 0,
    baixes: [],
    errors,
    avisos,
    mostra: { grups: [], diputats: [] },
    totals: { grups: parsed.grups.length, diputats: parsed.diputats.length },
  };
  if (!legislatura) {
    errors.push("No se sap de quina legislatura és el fitxer: indica-la al fitxer («legislatura») o a la configuració de l'espai");
    return resum;
  }
  if (parsed.legislatura && espai.legislatura && normalitzaLegislatura(espai.legislatura) !== parsed.legislatura) {
    avisos.push(`El fitxer és de la legislatura ${parsed.legislatura} i l'espai està configurat a la ${espai.legislatura}`);
  }

  const where = { espaiId: espai.id, legislatura };
  const [grupsBd, diputatsBd] = await Promise.all([
    prisma.parlamentGrup.findMany({ where, select: { id: true, codi: true, nom: true, propi: true } }),
    prisma.parlamentDiputat.findMany({ where, select: { id: true, codi: true, nomComplet: true, actiu: true, grupId: true } }),
  ]);
  const grupBdPerCodi = new Map(grupsBd.map((g) => [g.codi, g]));
  const dipBdPerCodi = new Map(diputatsBd.map((d) => [d.codi, d]));
  const grupFitxerPerCodi = new Map(parsed.grups.map((g) => [g.codi, g]));

  // Grups referenciats pels diputats que no són ni al fitxer ni a la BD
  const orfes = new Map<string, number>();
  for (const d of parsed.diputats) {
    if (d.grupCodi && !grupFitxerPerCodi.has(d.grupCodi) && !grupBdPerCodi.has(d.grupCodi)) {
      orfes.set(d.grupCodi, (orfes.get(d.grupCodi) ?? 0) + 1);
    }
  }
  // Substitueixen l'avís provisional del parser («es buscarà entre els ja importats»)
  const treuAvis = (prefix: string) => {
    const i = avisos.findIndex((a) => a.startsWith(prefix) && a.includes("es buscarà"));
    if (i >= 0) avisos.splice(i, 1);
  };
  for (const [codi, n] of Array.from(orfes)) {
    treuAvis(`Grup ${codi} (`);
    avisos.push(`El grup ${codi} no existeix: ${n === 1 ? "1 diputat quedarà" : `${n} diputats quedaran`} sense grup`);
  }
  for (const g of parsed.grups) {
    if (g.grupPareCodi && !grupFitxerPerCodi.has(g.grupPareCodi) && !grupBdPerCodi.has(g.grupPareCodi)) {
      treuAvis(`Grup ${g.codi}: el grup pare`);
      avisos.push(`Grup ${g.codi}: el grup pare ${g.grupPareCodi} no existeix; es desa sense pare`);
    }
  }

  const propiAuto = (g: GrupImport) => esGrupPropi(g, espai.grupPropi);
  for (const g of parsed.grups) {
    if (grupBdPerCodi.has(g.codi)) resum.grupsActualitzats++;
    else resum.grupsCreats++;
  }
  for (const d of parsed.diputats) {
    if (dipBdPerCodi.has(d.codi)) resum.diputatsActualitzats++;
    else resum.diputatsCreats++;
  }
  const codisFitxer = new Set(parsed.diputats.map((d) => d.codi));
  const perBaixa = opts.marcarBaixes ? diputatsBd.filter((d) => d.actiu && !codisFitxer.has(d.codi)) : [];
  resum.diputatsDonatsDeBaixa = perBaixa.length;
  resum.baixes = perBaixa.slice(0, 50).map((d) => d.nomComplet);
  if (opts.marcarBaixes && parsed.diputats.length === 0 && diputatsBd.some((d) => d.actiu)) {
    errors.push("El fitxer no té diputats: no es pot marcar la resta com a baixa");
    resum.diputatsDonatsDeBaixa = 0;
    resum.baixes = [];
  }

  const nomGrup = (codi: string | null) => {
    if (!codi) return null;
    const g = grupFitxerPerCodi.get(codi);
    return g ? g.sigles || g.nom : grupBdPerCodi.get(codi)?.nom ?? null;
  };
  resum.mostra.grups = parsed.grups.slice(0, MOSTRA).map((g) => ({
    codi: g.codi, nom: g.nom, sigles: g.sigles, color: g.color, tipus: g.tipus,
    nou: !grupBdPerCodi.has(g.codi),
    propi: grupBdPerCodi.get(g.codi)?.propi ?? propiAuto(g),
  }));
  resum.mostra.diputats = parsed.diputats.slice(0, MOSTRA).map((d) => ({
    codi: d.codi, nomComplet: d.nomComplet, grupCodi: d.grupCodi, circumscripcio: d.circumscripcio, actiu: d.actiu,
    nou: !dipBdPerCodi.has(d.codi),
    grup: nomGrup(d.grupCodi),
  }));

  if (simular || (parsed.grups.length === 0 && parsed.diputats.length === 0)) return resum;

  await prisma.$transaction(
    async (tx) => {
      // 1) Grups (sense pare), 2) pares, 3) diputats, 4) baixes
      const idPerCodi = new Map(grupsBd.map((g) => [g.codi, { id: g.id, propi: g.propi }]));
      for (const g of parsed.grups) {
        const dades = {
          nom: g.nom,
          sigles: g.sigles,
          color: g.color,
          tipus: g.tipus,
          url: g.url,
          dataConstitucio: dia(g.dataConstitucio),
          carrecs: json(g.carrecs),
          nDiputats: g.nDiputats,
        };
        const existent = idPerCodi.get(g.codi);
        if (existent) {
          // No es toca `propi` ni `govern` (es poden haver canviat a mà); el color, només si el fitxer en porta
          const { color, ...resta } = dades;
          await tx.parlamentGrup.update({ where: { id: existent.id }, data: { ...resta, ...(color && { color }) } });
        } else {
          const creat = await tx.parlamentGrup.create({
            data: { ...dades, espaiId: espai.id, legislatura, codi: g.codi, propi: propiAuto(g) },
            select: { id: true, propi: true },
          });
          idPerCodi.set(g.codi, creat);
        }
      }
      for (const g of parsed.grups) {
        const pare = g.grupPareCodi ? idPerCodi.get(g.grupPareCodi)?.id ?? null : null;
        await tx.parlamentGrup.update({ where: { id: idPerCodi.get(g.codi)!.id }, data: { grupPareId: pare } });
      }

      for (const d of parsed.diputats) {
        const grup = d.grupCodi ? idPerCodi.get(d.grupCodi) ?? null : null;
        const dades = {
          nom: d.nom,
          cognoms: d.cognoms,
          nomComplet: d.nomComplet,
          grupId: grup?.id ?? null,
          circumscripcio: d.circumscripcio,
          partit: d.partit,
          carrecGrup: d.carrecGrup,
          carrecs: json(d.carrecs),
          dataAlta: dia(d.dataAlta),
          dataBaixa: dia(d.dataBaixa),
          actiu: d.actiu,
          email: d.email,
          web: d.web,
          xarxes: json(d.xarxes),
          foto: d.foto,
          biografia: d.biografia,
          url: d.url,
        };
        const existent = dipBdPerCodi.get(d.codi);
        if (existent) {
          await tx.parlamentDiputat.update({
            where: { id: existent.id },
            // Si canvia de grup, hereta el «propi» del grup nou; si no, es manté el manual
            data: { ...dades, ...(existent.grupId !== (grup?.id ?? null) && { propi: grup?.propi ?? false }) },
          });
        } else {
          await tx.parlamentDiputat.create({
            data: { ...dades, espaiId: espai.id, legislatura, codi: d.codi, propi: grup?.propi ?? false },
          });
        }
      }

      if (resum.diputatsDonatsDeBaixa > 0) {
        const avui = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
        const ids = perBaixa.map((d) => d.id);
        await tx.parlamentDiputat.updateMany({ where: { id: { in: ids }, dataBaixa: null }, data: { actiu: false, dataBaixa: avui } });
        await tx.parlamentDiputat.updateMany({ where: { id: { in: ids } }, data: { actiu: false } });
      }
    },
    { timeout: 60_000, maxWait: 10_000 }
  );

  return resum;
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

/** Legislatures amb composició importada a l'espai (la més recent primer). */
export async function legislaturesComposicio(espaiId: string): Promise<string[]> {
  const rows = await prisma.parlamentGrup.groupBy({ by: ["legislatura"], where: { espaiId } });
  const rowsD = await prisma.parlamentDiputat.groupBy({ by: ["legislatura"], where: { espaiId } });
  const set = new Set([...rows.map((r) => r.legislatura), ...rowsD.map((r) => r.legislatura)]);
  return Array.from(set).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0) || b.localeCompare(a));
}

export async function carregaComposicio(espai: { id: string; legislatura: string | null }, legislaturaDemanada?: string | null) {
  const legislatures = await legislaturesComposicio(espai.id);
  const preferida = normalitzaLegislatura(legislaturaDemanada) ?? normalitzaLegislatura(espai.legislatura);
  const legislatura = preferida && legislatures.includes(preferida) ? preferida : legislatures[0] ?? preferida ?? null;
  if (!legislatura) return { legislatura: null, legislatures, grups: [], diputats: [] };

  const where = { espaiId: espai.id, legislatura };
  const [grups, diputats] = await Promise.all([
    prisma.parlamentGrup.findMany({
      where,
      orderBy: [{ nom: "asc" }],
      select: {
        id: true, codi: true, nom: true, sigles: true, color: true, tipus: true, grupPareId: true, propi: true, govern: true,
        url: true, dataConstitucio: true, carrecs: true, nDiputats: true, notes: true, updatedAt: true,
      },
    }),
    prisma.parlamentDiputat.findMany({
      where,
      orderBy: [{ cognoms: "asc" }, { nomComplet: "asc" }],
      select: {
        id: true, codi: true, nom: true, cognoms: true, nomComplet: true, grupId: true, circumscripcio: true, partit: true,
        carrecGrup: true, carrecs: true, dataAlta: true, dataBaixa: true, actiu: true, propi: true, email: true, web: true,
        xarxes: true, foto: true, biografia: true, url: true, notes: true, updatedAt: true,
      },
    }),
  ]);
  return { legislatura, legislatures, grups, diputats };
}
