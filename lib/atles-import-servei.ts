/**
 * Atles — importació: lectura de fitxers (CSV/XLSX) i aplicació a la BD (servidor).
 * Mode PREVISUALITZA: calcula el diff (nous, actualitzacions, sense canvis, errors) sense
 * escriure res. Mode APLICA: escriu les files vàlides. Sempre dins l'abast d'edició.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { normalitza } from "./atles-noms";
import {
  aBoolea,
  aData,
  aNumero,
  aPrioritat,
  aSexe,
  filesAObjectes,
  llegeixCsv,
  mapaColumnes,
  MAX_FILES_IMPORT,
  OBLIGATORIES,
  resolAmbitFila,
  resolCataleg,
  type FilaImport,
} from "./atles-import";
import { construeixIndex } from "./atles-noms";
import { MUNICIPIS, resolComarcaCodi } from "./territori-catalunya";
import { sinonimsBd } from "./atles-integracions";
import { arbreAtles } from "./atles-access";
import { potEditar, type AbastAtles } from "./atles-ambits";
import { desxifraContacte, xifraContacte } from "./atles-contacte";
import { potEditarNivell, type PermisosAtlesEfectius } from "./atles-privacitat";
import { TIPUS_RECOMPTE } from "./atles-schemas";
import type { AtlesImportFila, AtlesImportResultat, AtlesImportTipus } from "./atles-contracte";

export async function llegeixFitxer(nom: string, buf: Buffer): Promise<{ capcalera: string[]; files: string[][] }> {
  if (/\.xlsx$/i.test(nom)) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) return { capcalera: [], files: [] };
    const valor = (c: unknown): string => {
      if (c === null || c === undefined) return "";
      if (c instanceof Date) return c.toISOString().slice(0, 10);
      if (typeof c === "object") {
        const o = c as { text?: string; result?: unknown; richText?: Array<{ text: string }> };
        if (o.richText) return o.richText.map((r) => r.text).join("");
        if (o.text !== undefined) return String(o.text);
        if (o.result !== undefined) return valor(o.result);
        return "";
      }
      return String(c);
    };
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      if (rows.length > MAX_FILES_IMPORT) return;
      const vals = (row.values as unknown[]).slice(1).map(valor);
      rows.push(vals);
    });
    const [capcalera = [], ...files] = rows;
    return { capcalera: capcalera.map((c) => c.trim()), files };
  }
  return llegeixCsv(buf.toString("utf8"));
}

interface Opcions {
  tipus: AtlesImportTipus;
  aplica: boolean;
  capcalera: string[];
  files: string[][];
  eleccioId: string | null;
  perm: PermisosAtlesEfectius;
  abast: AbastAtles;
  userId: string;
}

const nomClau = (nom: string, cognoms?: string | null) => normalitza(`${nom} ${cognoms ?? ""}`);

export async function importa(o: Opcions): Promise<{ resultat: AtlesImportResultat; afectats: string[] }> {
  const mapa = mapaColumnes(o.tipus, o.capcalera);
  const objectes = filesAObjectes(o.capcalera, o.files, mapa);
  const idx = construeixIndex(MUNICIPIS.map((m) => ({ ine: m.ine, nom: m.nom, comarca: m.comarca, pob: m.pob ?? undefined, idescat: m.idescat })), await sinonimsBd());
  const { arbre } = await arbreAtles();
  const files: AtlesImportFila[] = [];
  const afectats = new Set<string>();
  const camps = new Set(Object.values(mapa));
  const faltaColumna = OBLIGATORIES[o.tipus].filter((c) => !camps.has(c));
  const resultat = (): AtlesImportResultat => {
    const t = { files: files.length, nous: 0, actualitzacions: 0, senseCanvis: 0, errors: 0 };
    for (const f of files) {
      if (f.accio === "NOU") t.nous++;
      else if (f.accio === "ACTUALITZA") t.actualitzacions++;
      else if (f.accio === "SENSE_CANVIS") t.senseCanvis++;
      else t.errors++;
    }
    return { tipus: o.tipus, mode: o.aplica ? "APLICA" : "PREVISUALITZA", totals: t, files, columnes: mapa, aplicat: o.aplica };
  };
  if (faltaColumna.length) {
    files.push({ fila: 1, accio: "ERROR", ambitId: null, ambitNom: null, resolucio: null, canvis: {}, errors: [`Falten columnes obligatòries: ${faltaColumna.join(", ")}`], candidats: [] });
    return { resultat: { ...resultat(), aplicat: false }, afectats: [] };
  }

  const resol = (f: FilaImport, i: number, requereixAmbit = true) => {
    const r = resolAmbitFila(f, idx, { ambitExisteix: (id) => arbre.nodes.has(id), comarcaCodi: resolComarcaCodi });
    const fila: AtlesImportFila = { fila: i + 2, accio: "ERROR", ambitId: r.ambitId, ambitNom: r.ambitId ? arbre.nodes.get(r.ambitId)?.nom ?? null : null, resolucio: r.resolucio, canvis: {}, errors: [], candidats: r.candidats };
    if (r.error && (requereixAmbit || f.ine || f.municipi || f.ambit)) fila.errors.push(r.error);
    if (r.ambitId && !potEditar(o.abast, r.ambitId)) fila.errors.push("Fora del teu abast d'edició");
    return fila;
  };
  const canvi = (fila: AtlesImportFila, camp: string, abans: unknown, despres: unknown) => {
    if (despres === undefined) return;
    const a = abans instanceof Date ? abans.toISOString().slice(0, 10) : abans;
    if (JSON.stringify(a ?? null) !== JSON.stringify(despres ?? null)) fila.canvis[camp] = { abans: a ?? null, despres };
  };

  switch (o.tipus) {
    case "ESTATS": {
      if (!potEditarNivell(o.perm.atles)) throw new Error("FORBIDDEN");
      const estats = await prisma.atlesEstatImplantacio.findMany({ where: { actiu: true } });
      const impl = new Map((await prisma.atlesImplantacio.findMany({ include: { estatManual: { select: { clau: true } } } })).map((x) => [x.ambitId, x]));
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const estat = f.estat ? resolCataleg(estats, f.estat) : null;
        if (f.estat && !estat) fila.errors.push(`Estat desconegut: ${f.estat}`);
        const prioritat = aPrioritat(f.prioritat);
        if (f.prioritat && prioritat === undefined) fila.errors.push(`Prioritat no vàlida: ${f.prioritat}`);
        if (!fila.errors.length && fila.ambitId) {
          const ara = impl.get(fila.ambitId);
          canvi(fila, "estatManual", ara?.estatManual?.clau ?? null, estat ? estat.clau : undefined);
          canvi(fila, "prioritat", ara?.prioritat ?? null, prioritat);
          const etiquetes = f.etiquetes !== undefined ? f.etiquetes.split(/[,;|]/).map((e) => e.trim().toUpperCase()).filter(Boolean) : undefined;
          canvi(fila, "etiquetes", ara?.etiquetes ?? [], etiquetes);
          canvi(fila, "resum", ara?.resum ?? null, f.resum);
          fila.accio = Object.keys(fila.canvis).length ? (ara ? "ACTUALITZA" : "NOU") : "SENSE_CANVIS";
          if (o.aplica && fila.accio !== "SENSE_CANVIS") {
            const data = {
              ...(estat ? { estatManualId: estat.id, motiuManual: f.motiu || "Importació" } : {}),
              ...(prioritat !== undefined ? { prioritat } : {}),
              ...(etiquetes !== undefined ? { etiquetes } : {}),
              ...(f.resum !== undefined ? { resum: f.resum } : {}),
              actualitzatPerId: o.userId,
            };
            await prisma.atlesImplantacio.upsert({ where: { ambitId: fila.ambitId }, update: { ...data, revisio: { increment: 1 } }, create: { ambitId: fila.ambitId, ...data } });
            afectats.add(fila.ambitId);
          }
        }
        files.push(fila);
      }
      break;
    }
    case "RESULTATS": {
      if (!o.eleccioId || !(await prisma.atlesEleccio.findUnique({ where: { id: o.eleccioId }, select: { id: true } }))) {
        files.push({ fila: 1, accio: "ERROR", ambitId: null, ambitNom: null, resolucio: null, canvis: {}, errors: ["Cal indicar l'elecció dels resultats"], candidats: [] });
        break;
      }
      const ara = new Map((await prisma.atlesResultat.findMany({ where: { eleccioId: o.eleccioId } })).map((r) => [r.ambitId, r]));
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const vots = aNumero(f.vots);
        if (vots === null || vots < 0) fila.errors.push("Vots no vàlids");
        const valids = aNumero(f.votsValids);
        let pct = aNumero(f.percentatge);
        if (pct === null && vots !== null && valids) pct = Math.round((vots / valids) * 10000) / 100;
        if (pct !== null && (pct < 0 || pct > 100)) fila.errors.push("Percentatge fora de rang");
        if (!fila.errors.length && fila.ambitId) {
          const r = ara.get(fila.ambitId);
          const nou = { vots: Math.round(vots!), percentatge: pct, regidors: aNumero(f.regidors), cens: aNumero(f.cens), votants: aNumero(f.votants), votsValids: valids, posicio: aNumero(f.posicio) };
          for (const [k, v] of Object.entries(nou)) canvi(fila, k, r ? (r as unknown as Record<string, unknown>)[k] : null, v);
          fila.accio = Object.keys(fila.canvis).length ? (r ? "ACTUALITZA" : "NOU") : "SENSE_CANVIS";
          if (o.aplica && fila.accio !== "SENSE_CANVIS") {
            const data = { vots: nou.vots, percentatge: nou.percentatge, regidors: nou.regidors === null ? null : Math.round(nou.regidors), cens: nou.cens === null ? null : Math.round(nou.cens), votants: nou.votants === null ? null : Math.round(nou.votants), votsValids: nou.votsValids === null ? null : Math.round(nou.votsValids), posicio: nou.posicio === null ? null : Math.round(nou.posicio) };
            await prisma.atlesResultat.upsert({ where: { eleccioId_ambitId: { eleccioId: o.eleccioId, ambitId: fila.ambitId } }, update: data, create: { eleccioId: o.eleccioId, ambitId: fila.ambitId, ...data } });
            afectats.add(fila.ambitId);
          }
        }
        files.push(fila);
      }
      break;
    }
    case "RECOMPTES": {
      if (!potEditarNivell(o.perm.atles)) throw new Error("FORBIDDEN");
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const tipus = (f.tipus ?? "AFILIATS").toUpperCase();
        if (!(TIPUS_RECOMPTE as readonly string[]).includes(tipus)) fila.errors.push(`Tipus de recompte no vàlid: ${f.tipus}`);
        const valor = aNumero(f.valor);
        if (valor === null || valor < 0) fila.errors.push("Valor no vàlid");
        const data = aData(f.data) ?? new Date().toISOString().slice(0, 10);
        if (!fila.errors.length && fila.ambitId) {
          const d = new Date(`${data}T00:00:00Z`);
          const ara = await prisma.atlesRecompte.findUnique({ where: { ambitId_tipus_data: { ambitId: fila.ambitId, tipus, data: d } } });
          canvi(fila, `${tipus.toLowerCase()} ${data}`, ara?.valor ?? null, Math.round(valor!));
          fila.accio = Object.keys(fila.canvis).length ? (ara ? "ACTUALITZA" : "NOU") : "SENSE_CANVIS";
          if (o.aplica && fila.accio !== "SENSE_CANVIS") {
            await prisma.atlesRecompte.upsert({ where: { ambitId_tipus_data: { ambitId: fila.ambitId, tipus, data: d } }, update: { valor: Math.round(valor!), font: f.font ?? null }, create: { ambitId: fila.ambitId, tipus, data: d, valor: Math.round(valor!), font: f.font ?? "Importació" } });
            afectats.add(fila.ambitId);
          }
        }
        files.push(fila);
      }
      break;
    }
    case "PERSONES": {
      if (!potEditarNivell(o.perm.persones)) throw new Error("FORBIDDEN");
      const existents = await prisma.atlesPersona.findMany({ where: { anonimitzada: false }, select: { id: true, nom: true, cognoms: true, ambitId: true, sexe: true, telefon: true, email: true, afiliat: true, dataAfiliacio: true, quotaAlDia: true } });
      // El contacte es compara en clar (a la BD és xifrat: lib/atles-contacte.ts)
      const perClau = new Map(existents.map((p) => [`${nomClau(p.nom, p.cognoms)}|${p.ambitId ?? ""}`, { ...p, telefon: desxifraContacte(p.telefon, "telefon"), email: desxifraContacte(p.email, "email") }]));
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i, false);
        if (!fila.ambitId && !o.abast.total) fila.errors.push("Cal el municipi de la persona");
        const sexe = f.sexe ? aSexe(f.sexe) : undefined;
        if (f.sexe && !sexe) fila.errors.push(`Sexe no vàlid: ${f.sexe} (D, H o X)`);
        if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) fila.errors.push("Correu no vàlid");
        if (!fila.errors.length) {
          const ara = perClau.get(`${nomClau(f.nom, f.cognoms)}|${fila.ambitId ?? ""}`);
          const nou = { sexe, telefon: f.telefon, email: f.email, afiliat: aBoolea(f.afiliat) ?? undefined, dataAfiliacio: f.dataAfiliacio ? aData(f.dataAfiliacio) : undefined, quotaAlDia: f.quotaAlDia !== undefined ? aBoolea(f.quotaAlDia) : undefined };
          if (!ara) canvi(fila, "nom", null, `${f.nom} ${f.cognoms ?? ""}`.trim());
          for (const [k, v] of Object.entries(nou)) canvi(fila, k, ara ? (ara as unknown as Record<string, unknown>)[k] : null, v);
          // Les dades de contacte no s'ensenyen al diff
          for (const k of ["telefon", "email"]) if (fila.canvis[k]) fila.canvis[k] = { abans: fila.canvis[k].abans ? "•••" : null, despres: "•••" };
          fila.accio = ara ? (Object.keys(fila.canvis).length ? "ACTUALITZA" : "SENSE_CANVIS") : "NOU";
          if (o.aplica && fila.accio !== "SENSE_CANVIS") {
            const data = {
              ...(nou.sexe !== undefined ? { sexe: nou.sexe } : {}),
              ...(nou.telefon !== undefined ? { telefon: xifraContacte(nou.telefon, "telefon") } : {}),
              ...(nou.email !== undefined ? { email: xifraContacte(nou.email, "email") } : {}),
              ...(nou.afiliat !== undefined ? { afiliat: nou.afiliat } : {}),
              ...(nou.dataAfiliacio ? { dataAfiliacio: new Date(`${nou.dataAfiliacio}T00:00:00Z`) } : {}),
              ...(nou.quotaAlDia !== undefined && nou.quotaAlDia !== null ? { quotaAlDia: nou.quotaAlDia } : {}),
            };
            if (ara) await prisma.atlesPersona.update({ where: { id: ara.id }, data });
            else {
              const p = await prisma.atlesPersona.create({ data: { nom: f.nom, cognoms: f.cognoms ?? null, ambitId: fila.ambitId, ...data, baseLegal: data.afiliat ? "ART_9_2_D" : null, creatPerId: o.userId } });
              perClau.set(`${nomClau(f.nom, f.cognoms)}|${fila.ambitId ?? ""}`, { ...p, telefon: nou.telefon ?? null, email: nou.email ?? null });
            }
            if (fila.ambitId) afectats.add(fila.ambitId);
          }
        }
        files.push(fila);
      }
      break;
    }
    case "CANDIDATS": {
      if (!potEditarNivell(o.perm.candidatures)) throw new Error("FORBIDDEN");
      const eleccio = o.eleccioId ? await prisma.atlesEleccio.findUnique({ where: { id: o.eleccioId } }) : await prisma.atlesEleccio.findFirst({ where: { activa: true }, orderBy: { data: "asc" } });
      if (!eleccio) {
        files.push({ fila: 1, accio: "ERROR", ambitId: null, ambitNom: null, resolucio: null, canvis: {}, errors: ["No hi ha cap elecció activa"], candidats: [] });
        break;
      }
      const estatInicial = (await prisma.atlesEstatCandidatura.findFirst({ where: { clau: "ESBORRANY", actiu: true } })) ?? (await prisma.atlesEstatCandidatura.findFirst({ where: { actiu: true }, orderBy: { ordre: "asc" } }));
      const grups = new Map<string, Array<{ fila: AtlesImportFila; f: FilaImport }>>();
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const ordre = aNumero(f.ordre);
        if (!ordre || ordre < 1 || !Number.isInteger(ordre)) fila.errors.push("Ordre no vàlid");
        if (f.sexe && !aSexe(f.sexe)) fila.errors.push(`Sexe no vàlid: ${f.sexe}`);
        files.push(fila);
        if (!fila.errors.length && fila.ambitId) grups.set(fila.ambitId, [...(grups.get(fila.ambitId) ?? []), { fila, f }]);
      }
      for (const [ambitId, llista] of grups) {
        const persones = await prisma.atlesPersona.findMany({ where: { ambitId, anonimitzada: false }, select: { id: true, nom: true, cognoms: true } });
        const perNom = new Map(persones.map((p) => [nomClau(p.nom, p.cognoms), p.id]));
        const cand = await prisma.atlesCandidatura.findUnique({ where: { eleccioId_ambitId: { eleccioId: eleccio.id, ambitId } }, include: { candidats: true } });
        const nousCandidats: Prisma.AtlesCandidatCreateManyInput[] = [];
        for (const { fila, f } of llista) {
          const suplent = aBoolea(f.suplent) ?? /^s/i.test(f.suplent ?? "");
          let personaId = perNom.get(nomClau(f.nom, f.cognoms));
          fila.accio = personaId ? "ACTUALITZA" : "NOU";
          fila.canvis[`${suplent ? "suplent" : "titular"} ${f.ordre}`] = { abans: null, despres: `${f.nom} ${f.cognoms ?? ""}`.trim() };
          if (o.aplica) {
            if (!personaId) {
              personaId = (await prisma.atlesPersona.create({ data: { nom: f.nom, cognoms: f.cognoms ?? null, sexe: aSexe(f.sexe), ambitId, creatPerId: o.userId } })).id;
              perNom.set(nomClau(f.nom, f.cognoms), personaId);
            } else if (f.sexe) await prisma.atlesPersona.update({ where: { id: personaId }, data: { sexe: aSexe(f.sexe) } });
            nousCandidats.push({ candidaturaId: "", personaId, ordre: Number(f.ordre), suplent, estat: "PROPOSAT" });
          }
        }
        if (o.aplica && estatInicial) {
          await prisma.$transaction(async (tx) => {
            const c = cand ?? (await tx.atlesCandidatura.create({ data: { eleccioId: eleccio.id, ambitId, estatId: estatInicial.id, marca: "Aliança Catalana", historial: { create: { estatNou: estatInicial.clau, motiu: "Importació", autorId: o.userId } } } }));
            await tx.atlesCandidat.deleteMany({ where: { candidaturaId: c.id } });
            const vist = new Set<string>();
            const unics = nousCandidats.filter((x) => {
              const k = `${x.suplent ? "S" : "T"}${x.ordre}`;
              if (vist.has(k)) return false;
              vist.add(k);
              return true;
            });
            await tx.atlesCandidat.createMany({ data: unics.map((x) => ({ ...x, candidaturaId: c.id })) });
            await tx.atlesCandidatura.update({ where: { id: c.id }, data: { revisio: { increment: 1 } } });
          });
          afectats.add(ambitId);
        }
      }
      break;
    }
    case "CARRECS": {
      if (!potEditarNivell(o.perm.organs)) throw new Error("FORBIDDEN");
      const [tipusOrgan, tipusCarrec] = await Promise.all([prisma.atlesTipusOrgan.findMany({ where: { actiu: true } }), prisma.atlesTipusCarrec.findMany({ where: { actiu: true } })]);
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const to = resolCataleg(tipusOrgan, f.organ);
        const tc = resolCataleg(tipusCarrec, f.carrec);
        if (!to) fila.errors.push(`Tipus d'òrgan desconegut: ${f.organ}`);
        if (!tc) fila.errors.push(`Càrrec desconegut: ${f.carrec}`);
        if (to && tc && !(await prisma.atlesQuadreMinim.findUnique({ where: { tipusOrganId_tipusCarrecId: { tipusOrganId: to.id, tipusCarrecId: tc.id } } }))) fila.errors.push(`«${tc.nom}» no forma part del quadre de «${to.nom}»`);
        if (!fila.errors.length && fila.ambitId && to && tc) {
          const organ = await prisma.atlesOrgan.findFirst({ where: { ambitId: fila.ambitId, tipusId: to.id, estat: { not: "DISSOLT" } } });
          const persona = f.nom ? await prisma.atlesPersona.findFirst({ where: { ambitId: fila.ambitId, anonimitzada: false, nom: { equals: f.nom, mode: "insensitive" }, cognoms: f.cognoms ? { equals: f.cognoms, mode: "insensitive" } : null } }) : null;
          const ja = organ && persona ? await prisma.atlesCarrec.findFirst({ where: { organId: organ.id, tipusCarrecId: tc.id, personaId: persona.id, dataFi: null } }) : null;
          if (ja) fila.accio = "SENSE_CANVIS";
          else {
            fila.accio = organ ? "ACTUALITZA" : "NOU";
            if (!organ) fila.canvis.organ = { abans: null, despres: to.nom };
            fila.canvis[tc.nom] = { abans: null, despres: f.nom ? `${f.nom} ${f.cognoms ?? ""}`.trim() : "Vacant" };
            if (o.aplica) {
              const og = organ ?? (await prisma.atlesOrgan.create({ data: { tipusId: to.id, ambitId: fila.ambitId, nom: `${to.nom} — ${fila.ambitNom ?? fila.ambitId}`, estat: "CONSTITUIT", creatPerId: o.userId } }));
              const p = persona ?? (f.nom ? await prisma.atlesPersona.create({ data: { nom: f.nom, cognoms: f.cognoms ?? null, sexe: aSexe(f.sexe), ambitId: fila.ambitId, afiliat: true, baseLegal: "ART_9_2_D", creatPerId: o.userId } }) : null);
              const vacant = await prisma.atlesCarrec.findFirst({ where: { organId: og.id, tipusCarrecId: tc.id, dataFi: null, personaId: null } });
              const dataInici = aData(f.dataInici);
              const data = { personaId: p?.id ?? null, estat: p ? ("OCUPAT" as const) : ("VACANT" as const), dataInici: dataInici ? new Date(`${dataInici}T00:00:00Z`) : null, origen: "ELECCIO" };
              if (vacant) await prisma.atlesCarrec.update({ where: { id: vacant.id }, data });
              else await prisma.atlesCarrec.create({ data: { ...data, organId: og.id, tipusCarrecId: tc.id } });
              afectats.add(fila.ambitId);
            }
          }
        }
        files.push(fila);
      }
      break;
    }
    case "REGIDORS": {
      if (!potEditarNivell(o.perm.atles)) throw new Error("FORBIDDEN");
      const tipusCarrec = await prisma.atlesTipusCarrec.findMany({ where: { actiu: true, categoria: "INSTITUCIONAL" } });
      const regidor = tipusCarrec.find((t) => t.clau === "REGIDOR") ?? null;
      for (const [i, f] of objectes.entries()) {
        const fila = resol(f, i);
        const tc = f.carrec ? resolCataleg(tipusCarrec, f.carrec) : regidor;
        if (f.carrec && !tc) fila.errors.push(`Càrrec institucional desconegut: ${f.carrec}`);
        if (!fila.errors.length && fila.ambitId) {
          const existents = await prisma.atlesRegidor.findMany({ where: { ambitId: fila.ambitId, estat: { not: "BAIXA" } } });
          const ara = existents.find((r) => normalitza(r.nom) === normalitza(f.nom));
          const nou = { tipusCarrecId: tc?.id ?? null, govern: aBoolea(f.govern) ?? undefined, mandatNum: aNumero(f.mandat) ?? undefined };
          for (const [k, v] of Object.entries(nou)) canvi(fila, k, ara ? (ara as unknown as Record<string, unknown>)[k] : null, v);
          fila.accio = ara ? (Object.keys(fila.canvis).length ? "ACTUALITZA" : "SENSE_CANVIS") : "NOU";
          if (o.aplica && fila.accio !== "SENSE_CANVIS") {
            const data = { tipusCarrecId: nou.tipusCarrecId, ...(nou.govern !== undefined ? { govern: nou.govern } : {}), ...(nou.mandatNum !== undefined ? { mandatNum: Math.round(nou.mandatNum) } : {}) };
            if (ara) await prisma.atlesRegidor.update({ where: { id: ara.id }, data });
            else await prisma.atlesRegidor.create({ data: { ambitId: fila.ambitId, nom: f.nom, ...data, eleccioId: o.eleccioId } });
            afectats.add(fila.ambitId);
          }
        }
        files.push(fila);
      }
      break;
    }
  }
  for (const f of files) if (f.errors.length) f.accio = "ERROR";
  return { resultat: resultat(), afectats: [...afectats] };
}
