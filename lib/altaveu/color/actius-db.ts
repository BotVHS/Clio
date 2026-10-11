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
import { validaFontActiu, validaLottieActiu } from "../grafics/actius-validacio";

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
  // E3/E11 (P5): validació completa de fonts (TTF/OTF/WOFF2, família i mètriques) i Lottie (reproductor lleuger)
  if (tipus === "FONT") return validaFontActiu(buf);
  if (tipus === "LOTTIE") return validaLottieActiu(buf);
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
