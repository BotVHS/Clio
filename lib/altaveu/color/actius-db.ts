/**
 * B4/B10 (i E3/E11): actius d'Altaveu a la BD (VideoActiu) — validació dels
 * fitxers pujats i resum per a l'API. NOMÉS servidor. Les rutes són a
 * app/api/altaveu/actius/**. Fitxers: altaveu/actius/<id>/<nom> (DRIVE_ROOT_PATH).
 */

import type { VideoActiu, EspaiMunicipal } from "@prisma/client";
import { MIDA_MAX_ACTIU, type ActiuResum, type TipusActiu } from "../api-v3";
import type { ContextAltaveu } from "../acces";
import { potEditarPlantillaOMarca } from "../db";
import { llegeixCube, mostraCube } from "./cube";
import { urlFitxerActiu } from "./actius";

export const TIPUS_ACTIU: TipusActiu[] = ["LUT", "FONT", "LOTTIE", "PREDEFINIT_COLOR", "PLANTILLA_GRAFIC", "ATRIBUTS"];
export const esTipusActiu = (x: unknown): x is TipusActiu => typeof x === "string" && (TIPUS_ACTIU as string[]).includes(x);
/** Tipus que necessiten fitxer (la resta només són dades JSON) */
export const AMB_FITXER: TipusActiu[] = ["LUT", "FONT", "LOTTIE"];

export type ResultatValidacio = { ok: true; nomFitxer: string; mime: string; dades: Record<string, unknown> } | { ok: false; error: string };

/** Valida el contingut d'un fitxer pujat segons el tipus */
export function validaFitxerActiu(tipus: TipusActiu, buf: Buffer, nomOriginal: string): ResultatValidacio {
  if (buf.length > MIDA_MAX_ACTIU[tipus]) return { ok: false, error: `El fitxer supera ${Math.round(MIDA_MAX_ACTIU[tipus] / 1024 / 1024)} MB` };
  if (!buf.length) return { ok: false, error: "El fitxer és buit" };
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(nomOriginal)?.[1] ?? "").toLowerCase();
  if (tipus === "LUT") {
    if (ext && ext !== "cube") return { ok: false, error: "La LUT ha de ser un fitxer .cube" };
    const r = llegeixCube(buf.toString("utf8"));
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, nomFitxer: "lut.cube", mime: "text/plain", dades: { mida: r.cube.mida, titol: r.cube.titol, mostra: mostraCube(r.cube) } };
  }
  if (tipus === "FONT") {
    const magic = buf.subarray(0, 4).toString("latin1");
    const format = magic === "wOF2" ? "woff2" : magic === "wOFF" ? "woff" : magic === "OTTO" ? "otf" : buf.readUInt32BE(0) === 0x00010000 || magic === "true" ? "ttf" : null;
    if (!format) return { ok: false, error: "La font ha de ser TTF, OTF, WOFF o WOFF2" };
    return { ok: true, nomFitxer: `font.${format}`, mime: `font/${format}`, dades: { format } };
  }
  if (tipus === "LOTTIE") {
    try {
      const j = JSON.parse(buf.toString("utf8")) as Record<string, unknown>;
      if (!j || typeof j !== "object" || !Array.isArray(j.layers)) return { ok: false, error: "No és una animació Lottie (falten les capes)" };
      return { ok: true, nomFitxer: "lottie.json", mime: "application/json", dades: { w: Number(j.w) || null, h: Number(j.h) || null, fr: Number(j.fr) || null } };
    } catch {
      return { ok: false, error: "El fitxer Lottie no és JSON vàlid" };
    }
  }
  return { ok: false, error: "Aquest tipus d'actiu no admet fitxer" };
}

/** Dades JSON d'un actiu sense fitxer (predefinits, atributs, plantilles): mida màxima */
export function validaDadesActiu(tipus: TipusActiu, dades: unknown): { ok: true } | { ok: false; error: string } {
  if (!dades || typeof dades !== "object" || Array.isArray(dades)) return { ok: false, error: "Falten les dades" };
  if (JSON.stringify(dades).length > MIDA_MAX_ACTIU[tipus]) return { ok: false, error: "Les dades són massa grans" };
  if (tipus === "PREDEFINIT_COLOR" || tipus === "ATRIBUTS") {
    const d = dades as { efectes?: unknown };
    if (tipus === "PREDEFINIT_COLOR" && !Array.isArray(d.efectes)) return { ok: false, error: "El predefinit no té efectes" };
  }
  return { ok: true };
}

export function actiuResum(row: VideoActiu & { espaiMunicipal?: Pick<EspaiMunicipal, "id" | "slug"> | null }, ctx: ContextAltaveu): ActiuResum {
  return {
    id: row.id,
    tipus: row.tipus as TipusActiu,
    nom: row.nom,
    global: row.global,
    ambit: row.espaiMunicipal ? { espaiMunicipalId: row.espaiMunicipal.id, slug: row.espaiMunicipal.slug } : null,
    marcaId: row.marcaId,
    fitxerUrl: row.fitxerPath ? urlFitxerActiu(row.id) : null,
    mime: row.mime,
    mida: row.mida,
    dades: (row.dades as Record<string, unknown> | null) ?? null,
    llicencia: row.llicencia,
    autor: row.autor,
    editable: potEditarPlantillaOMarca(ctx, row),
  };
}
