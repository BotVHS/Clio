/**
 * Dia D — exportacions XLSX (exceljs). NOMÉS servidor.
 *  - credencials-jez: interventors per mesa per a la Junta Electoral de Zona (Instr. JEC 2/2007:
 *    format informàtic de 4 documents idèntics que la JEZ coteja i segella). Conté DNI.
 *  - cobertura, incidencies, resultats.
 */

import type { DiaDEleccio } from "@prisma/client";
import { prisma } from "./prisma";
import { codiMesa, elegibilitatInterventor, estatCoberturaMeses, dataIso, dataLocal, horaLocal } from "./diad-core";

/** Data i hora locals: l'escrutini passa de mitjanit i l'escrutini general és dies després */
const dataHora = (d: Date) => `${dataLocal(d)} ${horaLocal(d)}`;
import { desxifra } from "./diad";
import { nomComarca, nomVegueria, resolAmbitMunicipi } from "./diad-territori";
import { DIAD_ETIQUETES } from "./diad-contracte";

type Cel = string | number | boolean | Date | null;

async function llibre(fulls: { nom: string; columnes: { titol: string; amplada?: number }[]; files: Cel[][]; nota?: string }[]): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Clio · Dia D";
  wb.created = new Date();
  for (const f of fulls) {
    const ws = wb.addWorksheet(f.nom.slice(0, 31));
    let fila = 1;
    if (f.nota) {
      ws.getCell(1, 1).value = f.nota;
      ws.getCell(1, 1).font = { italic: true, color: { argb: "FF555555" } };
      fila = 3;
    }
    const cap = ws.getRow(fila);
    f.columnes.forEach((c, i) => {
      cap.getCell(i + 1).value = c.titol;
      cap.getCell(i + 1).font = { bold: true };
      ws.getColumn(i + 1).width = c.amplada ?? Math.max(12, c.titol.length + 2);
    });
    ws.views = [{ state: "frozen", ySplit: fila }];
    f.files.forEach((r, i) => {
      const row = ws.getRow(fila + 1 + i);
      r.forEach((v, j) => (row.getCell(j + 1).value = v));
    });
    ws.autoFilter = { from: { row: fila, column: 1 }, to: { row: fila, column: f.columnes.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const nomMunicipi = (ine: string) => resolAmbitMunicipi(ine).nom ?? ine;

export async function exportaCredencials(e: DiaDEleccio): Promise<{ buffer: Buffer; persones: number }> {
  const [assignacions, propia] = await Promise.all([
    prisma.diaDAssignacio.findMany({
      where: { eleccioId: e.id, rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT", "APODERAT"] }, persona: { actiu: true } },
      include: { persona: true, mesa: true, colegi: { select: { nom: true } } },
      orderBy: [{ municipiIne: "asc" }],
    }),
    prisma.diaDCandidatura.findFirst({ where: { eleccioId: e.id, propia: true }, select: { sigles: true, nom: true } }),
  ]);
  const files = (rol: (r: string) => boolean) =>
    assignacions
      .filter((a) => rol(a.rol))
      .sort((a, b) => (a.mesa ? codiMesa(a.mesa) : a.municipiIne ?? "").localeCompare(b.mesa ? codiMesa(b.mesa) : b.municipiIne ?? ""))
      .map((a): Cel[] => {
        const ine = a.mesa?.municipiIne ?? a.municipiIne ?? "";
        const eleg = a.mesa ? elegibilitatInterventor(e.tipus, a.persona.municipiIne, a.mesa.municipiIne) : null;
        return [
          propia ? `${propia.sigles} — ${propia.nom}` : "",
          ine,
          ine ? nomMunicipi(ine) : "",
          a.mesa ? codiMesa(a.mesa) : "",
          a.mesa?.districte ?? "",
          a.mesa?.seccio ?? "",
          a.mesa?.mesa ?? "",
          a.colegi?.nom ?? "",
          DIAD_ETIQUETES.rol[a.rol],
          a.persona.nom,
          desxifra(a.persona.dniXifrat, "diad.dni") ?? "",
          a.persona.municipiIne ? `${a.persona.municipiIne} ${nomMunicipi(a.persona.municipiIne)}` : "",
          eleg?.potVotarALaMesa == null ? "" : eleg.potVotarALaMesa ? "Sí" : "No: vot per correu",
          DIAD_ETIQUETES.torn[a.torn],
          DIAD_ETIQUETES.estatAcreditacio[a.estatAcreditacio],
          a.acreditacioRef ?? "",
        ];
      });
  const columnes = [
    { titol: "Candidatura", amplada: 28 },
    { titol: "INE" },
    { titol: "Municipi", amplada: 22 },
    { titol: "Mesa (codi)", amplada: 18 },
    { titol: "Districte" },
    { titol: "Secció" },
    { titol: "Mesa" },
    { titol: "Col·legi", amplada: 28 },
    { titol: "Condició", amplada: 18 },
    { titol: "Nom i cognoms", amplada: 30 },
    { titol: "DNI/NIE", amplada: 14 },
    { titol: "Municipi d'inscripció al cens", amplada: 26 },
    { titol: "Vota a la mesa (art. 79.1)", amplada: 20 },
    { titol: "Torn" },
    { titol: "Estat acreditació", amplada: 20 },
    { titol: "Referència" },
  ];
  const interv = files((r) => r !== "APODERAT");
  const apod = files((r) => r === "APODERAT");
  const buffer = await llibre([
    {
      nom: "Interventors",
      columnes,
      files: interv,
      nota: `${e.nom} (${dataIso(e.data)}). Credencials d'interventors per a la Junta Electoral de Zona — Instr. JEC 2/2007: presentar 4 documents idèntics fins a 3 dies abans de l'elecció (art. 78 LOREG). DADES PERSONALS: ús exclusiu per a la tramitació.`,
    },
    { nom: "Apoderats", columnes, files: apod, nota: "Apoderats: poder davant notari o secretari de la JEZ/JEP (art. 76 LOREG)." },
  ]);
  return { buffer, persones: interv.length + apod.length };
}

export async function exportaCobertura(e: DiaDEleccio): Promise<Buffer> {
  const [meses, assignacions] = await Promise.all([
    prisma.diaDMesa.findMany({ where: { eleccioId: e.id }, include: { colegi: { select: { nom: true } } }, orderBy: [{ municipiIne: "asc" }, { districte: "asc" }, { seccio: "asc" }, { mesa: "asc" }] }),
    prisma.diaDAssignacio.findMany({ where: { eleccioId: e.id, rol: { not: "COORDINADOR" } }, include: { persona: { select: { nom: true } } } }),
  ]);
  const checkins = assignacions.length ? await prisma.diaDCheckin.findMany({ where: { assignacioId: { in: assignacions.map((a) => a.id) } }, select: { assignacioId: true, tipus: true, at: true } }) : [];
  const cob = estatCoberturaMeses(meses, assignacions, checkins);
  return llibre([
    {
      nom: "Cobertura",
      columnes: [{ titol: "Mesa", amplada: 18 }, { titol: "Municipi", amplada: 22 }, { titol: "Comarca", amplada: 18 }, { titol: "Vegueria", amplada: 16 }, { titol: "Col·legi", amplada: 28 }, { titol: "Electors" }, { titol: "Prioritària" }, { titol: "Estat", amplada: 22 }, { titol: "Interventors", amplada: 36 }, { titol: "Darrer check-in" }],
      files: meses.map((m) => {
        const c = cob.get(m.id);
        return [
          codiMesa(m),
          nomMunicipi(m.municipiIne),
          nomComarca(m.comarcaCodi) ?? "",
          nomVegueria(m.vegueriaCodi) ?? "",
          m.colegi?.nom ?? "",
          m.electors,
          m.prioritaria ? "Sí" : "",
          c ? DIAD_ETIQUETES.estatCobertura[c.estat] : "",
          assignacions.filter((a) => a.mesaId === m.id).map((a) => `${a.persona.nom} (${DIAD_ETIQUETES.rol[a.rol]})`).join("; "),
          c?.darrerCheckinAt ? dataHora(new Date(c.darrerCheckinAt)) : "",
        ];
      }),
    },
  ]);
}

export async function exportaIncidencies(e: DiaDEleccio): Promise<Buffer> {
  const [incs, sols] = await Promise.all([
    prisma.diaDIncidencia.findMany({ where: { eleccioId: e.id }, include: { mesa: true, _count: { select: { fitxers: true } } }, orderBy: { ocorregudaAt: "asc" } }),
    prisma.diaDSollicitud.findMany({ where: { eleccioId: e.id }, include: { mesa: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return llibre([
    {
      nom: "Incidències",
      columnes: [{ titol: "Data i hora", amplada: 17 }, { titol: "Codi", amplada: 12 }, { titol: "Títol", amplada: 40 }, { titol: "Gravetat" }, { titol: "Fase" }, { titol: "Estat" }, { titol: "Prioritat" }, { titol: "Nivell" }, { titol: "Mesa", amplada: 18 }, { titol: "Municipi", amplada: 20 }, { titol: "Protesta" }, { titol: "Consta a l'acta" }, { titol: "Reclamació JE" }, { titol: "Fotos" }, { titol: "Descripció", amplada: 60 }, { titol: "Resolució", amplada: 40 }],
      files: incs.map((i) => [
        dataHora(i.ocorregudaAt),
        i.codi,
        i.titol,
        DIAD_ETIQUETES.gravetat[i.gravetat],
        DIAD_ETIQUETES.fase[i.fase],
        DIAD_ETIQUETES.estatTriatge[i.estat],
        DIAD_ETIQUETES.prioritat[i.prioritat],
        DIAD_ETIQUETES.nivell[i.nivellActual],
        i.mesa ? codiMesa(i.mesa) : "",
        nomMunicipi(i.municipiIne),
        i.protestaFormulada ? "Sí" : "No",
        i.consignadaActa ? "Sí" : "No",
        i.reclamacioJE ? "Sí" : "No",
        i._count.fitxers,
        i.descripcio,
        i.resolucio ?? "",
      ]),
    },
    {
      nom: "Sol·licituds",
      columnes: [{ titol: "Data i hora", amplada: 17 }, { titol: "Tipus", amplada: 28 }, { titol: "Estat" }, { titol: "Prioritat" }, { titol: "Nivell" }, { titol: "Escalades" }, { titol: "Mesa", amplada: 18 }, { titol: "Municipi", amplada: 20 }, { titol: "Primera resposta (min)" }, { titol: "Descripció", amplada: 60 }],
      files: sols.map((s) => [
        dataHora(s.createdAt),
        DIAD_ETIQUETES.tipusSollicitud[s.tipus],
        DIAD_ETIQUETES.estatTriatge[s.estat],
        DIAD_ETIQUETES.prioritat[s.prioritat],
        DIAD_ETIQUETES.nivell[s.nivellActual],
        s.escalats,
        s.mesa ? codiMesa(s.mesa) : "",
        nomMunicipi(s.municipiIne),
        s.primeraRespostaAt ? Math.round((s.primeraRespostaAt.getTime() - s.createdAt.getTime()) / 6000) / 10 : null,
        s.descripcio ?? "",
      ]),
    },
  ]);
}

export async function exportaResultats(e: DiaDEleccio): Promise<Buffer> {
  const [cands, recomptes] = await Promise.all([
    prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id }, orderBy: { ordre: "asc" } }),
    prisma.diaDRecompte.findMany({ where: { mesa: { eleccioId: e.id } }, include: { mesa: true, linies: true }, orderBy: [{ mesa: { municipiIne: "asc" } }, { font: "asc" }] }),
  ]);
  return llibre([
    {
      nom: "Resultats per mesa",
      nota: "Ús intern. No difondre resultats parcials ni projeccions abans del tancament (art. 69.7 i 145 LOREG).",
      columnes: [{ titol: "Mesa", amplada: 18 }, { titol: "Municipi", amplada: 20 }, { titol: "Font", amplada: 22 }, { titol: "Electors" }, { titol: "Votants" }, { titol: "Nuls" }, { titol: "Blanc" }, ...cands.map((c) => ({ titol: c.sigles }))],
      files: recomptes.map((r) => {
        const vots = new Map(r.linies.map((l) => [l.candidaturaId, l.vots]));
        return [codiMesa(r.mesa), nomMunicipi(r.mesa.municipiIne), DIAD_ETIQUETES.fontRecompte[r.font], r.electors, r.votants, r.nuls, r.blanc, ...cands.map((c) => vots.get(c.id) ?? null)];
      }),
    },
  ]);
}
