/**
 * Dia D — importacions (NOMÉS servidor): lectura del fitxer (XLSX/CSV amb SheetJS) i
 * aplicació a la BD de meses/col·legis, persones (+ assignacions) i resultats.
 * Flux en dos passos: `previsualitza` (no desa res) i `confirma`.
 */

import type { DiaDEleccio } from "@prisma/client";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { MAX_FILES_IMPORT, textCsv, type Fila, type FilaMesa, type FilaPersona, type FilaResultat } from "./diad-import-core";
import { resolAmbitMunicipi, type AmbitMunicipi } from "./diad-territori";
import { DadaInvalida, desaRecompte, xifraDadesPersona } from "./diad";
import { terminiInterventorsTancat } from "./diad-core";
import { hashDni } from "./diad-acces-core";
import { logger } from "./logger";

const MIDA_MAXIMA = 15 * 1024 * 1024;

export type LecturaImport = { ok: true; mode: "previsualitza" | "confirma"; files: Fila[]; camps: Record<string, string> } | { ok: false; response: Response };

/**
 * Llegeix la petició d'importació: multipart (`fitxer` o `file`, `mode`, altres camps de text)
 * o JSON `{ mode, files: [...] }`.
 */
export async function llegeixImport(req: Request): Promise<LecturaImport> {
  const tipus = req.headers.get("content-type") ?? "";
  let mode = "previsualitza";
  let files: Fila[] = [];
  const camps: Record<string, string> = {};
  if (tipus.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return { ok: false, response: errorResponse("Formulari invàlid", "VALIDATION_ERROR", 400) };
    }
    const f = (form.get("fitxer") ?? form.get("file")) as File | null;
    form.forEach((v, k) => {
      if (typeof v === "string") camps[k] = v;
    });
    mode = camps.mode ?? mode;
    if (!f || typeof f === "string") return { ok: false, response: errorResponse("Falta el fitxer", "VALIDATION_ERROR", 400) };
    if (f.size > MIDA_MAXIMA) return { ok: false, response: errorResponse("El fitxer és massa gran (màx. 15 MB)", "PAYLOAD_TOO_LARGE", 413) };
    try {
      const { read, utils } = await import("xlsx");
      const bytes = new Uint8Array(await f.arrayBuffer());
      const text = textCsv(bytes);
      // CSV: es llegeix com a text (codificació detectada) i sense convertir cel·les en dates
      const wb = text != null ? read(text, { type: "string", raw: false }) : read(bytes, { type: "array", cellDates: true, raw: false });
      const full = wb.Sheets[wb.SheetNames[0]];
      files = utils.sheet_to_json<Fila>(full, { defval: "", raw: false });
    } catch {
      return { ok: false, response: errorResponse("No s'ha pogut llegir el fitxer (cal .xlsx o .csv)", "PARSE_ERROR", 400) };
    }
  } else {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return { ok: false, response: errorResponse("Cos de la petició invàlid", "VALIDATION_ERROR", 400) };
    }
    const b = body as { mode?: unknown; files?: unknown; [k: string]: unknown };
    if (!Array.isArray(b.files) || !b.files.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
      return { ok: false, response: errorResponse("Cal `files`: llista d'objectes", "VALIDATION_ERROR", 400) };
    }
    files = b.files as Fila[];
    if (typeof b.mode === "string") mode = b.mode;
    for (const [k, v] of Object.entries(b)) if (typeof v === "string") camps[k] = v;
  }
  if (mode !== "previsualitza" && mode !== "confirma") return { ok: false, response: errorResponse("mode ha de ser «previsualitza» o «confirma»", "VALIDATION_ERROR", 400) };
  if (files.length > MAX_FILES_IMPORT) return { ok: false, response: errorResponse(`El fitxer té ${files.length} files; el límit és ${MAX_FILES_IMPORT}`, "VALIDATION_ERROR", 400) };
  return { ok: true, mode, files, camps };
}

function territori(cache: Map<string, AmbitMunicipi>, ine: string): AmbitMunicipi {
  let t = cache.get(ine);
  if (!t) {
    t = resolAmbitMunicipi(ine);
    cache.set(ine, t);
  }
  return t;
}

function trossos<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Aplica la importació de meses i col·legis (upsert). */
export async function aplicaMeses(eleccio: DiaDEleccio, files: FilaMesa[]) {
  const cache = new Map<string, AmbitMunicipi>();
  // ── Col·legis ──
  const colegisNous = new Map<string, { municipiIne: string; nom: string; adreca: string | null; municipiNom: string | null }>();
  for (const f of files) if (f.colegi) colegisNous.set(`${f.municipiIne}|${f.colegi}`, { municipiIne: f.municipiIne, nom: f.colegi, adreca: f.adreca, municipiNom: f.municipiNom });
  const existents = await prisma.diaDColegi.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, municipiIne: true, nom: true, adreca: true } });
  const perClau = new Map(existents.map((c) => [`${c.municipiIne}|${c.nom}`, c]));
  const aCrear = Array.from(colegisNous.entries()).filter(([k]) => !perClau.has(k)).map(([, c]) => c);
  let colegisCreats = 0;
  for (const t of trossos(aCrear, 1000)) {
    const r = await prisma.diaDColegi.createMany({
      data: t.map((c) => {
        const a = territori(cache, c.municipiIne);
        return { eleccioId: eleccio.id, nom: c.nom, adreca: c.adreca, municipiIne: c.municipiIne, municipiNom: c.municipiNom ?? a.nom, comarcaCodi: a.comarcaCodi, vegueriaCodi: a.vegueriaCodi };
      }),
      skipDuplicates: true,
    });
    colegisCreats += r.count;
  }
  let colegisActualitzats = 0;
  for (const [k, c] of Array.from(colegisNous.entries())) {
    const e = perClau.get(k);
    if (e && c.adreca && c.adreca !== e.adreca) {
      await prisma.diaDColegi.update({ where: { id: e.id }, data: { adreca: c.adreca } });
      colegisActualitzats++;
    }
  }
  const colegiId = new Map((await prisma.diaDColegi.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, municipiIne: true, nom: true } })).map((c) => [`${c.municipiIne}|${c.nom}`, c.id]));

  // ── Meses ──
  const mesesExistents = await prisma.diaDMesa.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true, electors: true, colegiId: true, prioritaria: true } });
  const perCodi = new Map(mesesExistents.map((m) => [`${m.municipiIne}${m.districte}${m.seccio}${m.mesa}`, m]));
  const noves = files.filter((f) => !perCodi.has(`${f.municipiIne}${f.districte}${f.seccio}${f.mesa}`));
  let mesesCreades = 0;
  for (const t of trossos(noves, 1000)) {
    const r = await prisma.diaDMesa.createMany({
      data: t.map((f) => {
        const a = territori(cache, f.municipiIne);
        return {
          eleccioId: eleccio.id,
          provincia: f.provincia,
          municipiIne: f.municipiIne,
          districte: f.districte,
          seccio: f.seccio,
          mesa: f.mesa,
          electors: f.electors,
          colegiId: f.colegi ? colegiId.get(`${f.municipiIne}|${f.colegi}`) ?? null : null,
          comarcaCodi: a.comarcaCodi,
          vegueriaCodi: a.vegueriaCodi,
          prioritaria: f.prioritaria,
        };
      }),
      skipDuplicates: true,
    });
    mesesCreades += r.count;
  }
  const canvis = files
    .map((f) => {
      const m = perCodi.get(`${f.municipiIne}${f.districte}${f.seccio}${f.mesa}`);
      if (!m) return null;
      const col = f.colegi ? colegiId.get(`${f.municipiIne}|${f.colegi}`) ?? null : m.colegiId;
      const electors = f.electors ?? m.electors;
      const prioritaria = f.prioritaria || m.prioritaria;
      return electors !== m.electors || col !== m.colegiId || prioritaria !== m.prioritaria ? { id: m.id, electors, colegiId: col, prioritaria } : null;
    })
    .filter((x): x is { id: string; electors: number | null; colegiId: string | null; prioritaria: boolean } => !!x);
  for (const t of trossos(canvis, 200)) {
    await prisma.$transaction(t.map((c) => prisma.diaDMesa.update({ where: { id: c.id }, data: { electors: c.electors, colegiId: c.colegiId, prioritaria: c.prioritaria } })));
  }
  return { creats: mesesCreades, actualitzats: canvis.length, omesos: files.length - mesesCreades - canvis.length, detall: { colegisCreats, colegisActualitzats } };
}

/** Aplica la importació de persones i, si porten mesa o col·legi, les assignacions. */
export async function aplicaPersones(eleccio: DiaDEleccio, files: FilaPersona[], creatPerId: string) {
  let creats = 0;
  let actualitzats = 0;
  let omesos = 0;
  let assignacions = 0;
  const avisos: { fila: number; missatge: string }[] = [];
  const meses = new Map(
    (await prisma.diaDMesa.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true, colegiId: true } })).map((m) => [`${m.municipiIne}${m.districte}${m.seccio}${m.mesa}`, m])
  );
  const colegis = await prisma.diaDColegi.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, nom: true, municipiIne: true } });
  const tancat = terminiInterventorsTancat(eleccio.data, new Date());
  for (const f of files) {
    let xifrat;
    try {
      xifrat = xifraDadesPersona({ dni: f.dni ?? undefined, telefon: f.telefon ?? undefined, email: f.email ?? undefined });
    } catch (err) {
      if (err instanceof DadaInvalida) {
        avisos.push({ fila: f.fila, missatge: err.message });
        omesos++;
        continue;
      }
      throw err;
    }
    const existent = f.dni ? await prisma.diaDPersona.findFirst({ where: { eleccioId: eleccio.id, dniHash: hashDni(f.dni) }, select: { id: true } }) : null;
    let personaId: string;
    if (existent) {
      await prisma.diaDPersona.update({ where: { id: existent.id }, data: { nom: f.nom, ...(f.municipiIne ? { municipiIne: f.municipiIne } : {}), ...(f.telefon ? { telefonXifrat: xifrat.telefonXifrat, telefonHash: xifrat.telefonHash } : {}), ...(f.email ? { emailXifrat: xifrat.emailXifrat } : {}) } });
      personaId = existent.id;
      actualitzats++;
    } else {
      const p = await prisma.diaDPersona.create({ data: { eleccioId: eleccio.id, nom: f.nom, rolPrincipal: f.rol, municipiIne: f.municipiIne, creatPerId, ...xifrat } });
      personaId = p.id;
      creats++;
    }
    // Assignació
    const mesa = f.mesa ? meses.get(`${f.mesa.municipiIne}${f.mesa.districte}${f.mesa.seccio}${f.mesa.mesa}`) : null;
    if (f.mesa && !mesa) {
      avisos.push({ fila: f.fila, missatge: `Mesa ${f.mesa.codi} no trobada: persona importada sense assignació` });
      continue;
    }
    const colegi = !mesa && f.colegi ? colegis.find((c) => c.nom.toLowerCase() === f.colegi!.toLowerCase()) : null;
    if (!mesa && !colegi) continue;
    const esInterventor = f.rol === "INTERVENTOR" || f.rol === "INTERVENTOR_SUPLENT";
    if (esInterventor && tancat) {
      if (mesa) await prisma.diaDPersona.update({ where: { id: personaId }, data: { mesaPreferidaId: mesa.id } });
      avisos.push({ fila: f.fila, missatge: "Termini d'interventors tancat (art. 78.1): no s'ha creat l'assignació (la mesa queda com a preferida per a l'assignació massiva)" });
      continue;
    }
    const ja = await prisma.diaDAssignacio.findFirst({ where: { personaId, mesaId: mesa?.id ?? null, colegiId: mesa ? undefined : colegi!.id }, select: { id: true } });
    if (ja) continue;
    if (esInterventor && mesa) {
      const n = await prisma.diaDAssignacio.count({ where: { mesaId: mesa.id, rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT"] } } });
      if (n >= 2) {
        avisos.push({ fila: f.fila, missatge: "La mesa ja té 2 interventors: no s'ha creat l'assignació" });
        continue;
      }
    }
    await prisma.diaDAssignacio.create({
      data: { eleccioId: eleccio.id, personaId, rol: f.rol, mesaId: mesa?.id ?? null, colegiId: mesa?.colegiId ?? colegi?.id ?? null, municipiIne: mesa?.municipiIne ?? colegi?.municipiIne ?? null, torn: f.torn },
    });
    assignacions++;
  }
  return { resultat: { creats, actualitzats, omesos, detall: { assignacions } }, avisos };
}

/** Aplica resultats provisionals/oficials per mesa i recalcula les comparacions de les actes. */
export async function aplicaResultats(eleccio: DiaDEleccio, files: FilaResultat[], font: "PROVISIONAL" | "OFICIAL", userId: string) {
  const meses = new Map(
    (await prisma.diaDMesa.findMany({ where: { eleccioId: eleccio.id }, select: { id: true, municipiIne: true, districte: true, seccio: true, mesa: true } })).map((m) => [`${m.municipiIne}${m.districte}${m.seccio}${m.mesa}`, m.id])
  );
  let creats = 0;
  let omesos = 0;
  const avisos: { fila: number; missatge: string }[] = [];
  const mesesAfectades: string[] = [];
  for (const f of files) {
    const mesaId = meses.get(`${f.mesa.municipiIne}${f.mesa.districte}${f.mesa.seccio}${f.mesa.mesa}`);
    if (!mesaId) {
      avisos.push({ fila: f.fila, missatge: `Mesa ${f.mesa.codi} no és a l'elecció` });
      omesos++;
      continue;
    }
    await desaRecompte(mesaId, font, { electors: f.electors, votants: f.votants, nuls: f.nuls, blanc: f.blanc, valids: f.valids, linies: f.linies }, { userId });
    mesesAfectades.push(mesaId);
    creats++;
  }
  // Recalcula C-06 en segon pla per a les actes d'aquestes meses
  if (font === "PROVISIONAL" && mesesAfectades.length) {
    void (async () => {
      const { analitzaActa } = await import("./diad-acta-ia");
      const actes = await prisma.diaDActa.findMany({ where: { mesaId: { in: mesesAfectades }, estat: { not: "REBUTJADA" } }, orderBy: { createdAt: "desc" }, select: { id: true, mesaId: true, estat: true } });
      const vistes = new Set<string>();
      for (const a of actes) {
        if (vistes.has(a.mesaId)) continue;
        vistes.add(a.mesaId);
        const r = await prisma.diaDRecompte.findFirst({ where: { mesaId: a.mesaId, font: { in: ["ACTA_VALIDADA", "ACTA_IA"] } }, orderBy: { font: "desc" }, include: { linies: true } });
        if (!r) continue;
        await analitzaActa(a.id, { electors: r.electors, certificacions: r.certificacions, votants: r.votants, nuls: r.nuls, blanc: r.blanc, valids: r.valids, linies: r.linies }, { noCanviarEstat: true }).catch((err) => logger.warn({ err: String(err) }, "[diad] Error recalculant C-06"));
      }
    })();
  }
  return { resultat: { creats, actualitzats: 0, omesos }, avisos };
}
