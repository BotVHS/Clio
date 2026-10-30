/**
 * Enviaments de TEXT llarg per parts des de l'MCP (informes, conclusions...).
 * NOMÉS servidor.
 *
 * Els clients d'IA no poden posar centenars de milers de caràcters en una sola
 * crida d'eina. L'eina accepta `part: { index, total, text, enviamentId? }`:
 * la primera part crea l'enviament i en retorna l'id; quan han arribat totes,
 * Clio les ajunta per ordre i l'eina processa el text sencer.
 *
 * Es desen a DRIVE_ROOT_PATH/tmp/mcp-enviaments/<id>/, lligats a l'usuari, a
 * l'eina i a l'objecte de destinació (p. ex. el projecte de preparació), i
 * caduquen en 24 h.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { McpToolError } from "./mcp-tools";

export const MAX_PART_TEXT = 200_000;
export const MAX_PARTS_TEXT = 100;
/** Mida màxima del text reconstruït */
export const MAX_ENVIAMENT_TEXT = 8_000_000;
const CADUCITAT_MS = 24 * 60 * 60 * 1000;
const BASE = path.join("tmp", "mcp-enviaments");
const ID_RE = /^[0-9a-f-]{36}$/;

export const zPartText = z
  .object({
    enviamentId: z.string().max(64).optional().describe("Id de l'enviament (el retorna la primera part; omet-lo a la primera)"),
    index: z.number().int().min(0).max(MAX_PARTS_TEXT - 1).describe("Número de la part, des de 0"),
    total: z.number().int().min(1).max(MAX_PARTS_TEXT).describe("Nombre total de parts"),
    text: z.string().min(1).max(MAX_PART_TEXT).describe(`Tros del contingut (fins a ${MAX_PART_TEXT} caràcters). Es concatenen tal qual, en ordre`),
  })
  .describe("Enviament PER PARTS d'un contingut llarg: talla el text (o el JSON) en trossos i envia'ls un per crida amb el mateix `total`");
export type PartText = z.infer<typeof zPartText>;

export const DESC_ENVIAMENT_PARTS = `Si el contingut és massa llarg per a una sola crida, envia'l PER PARTS amb \`part\` (en lloc de \`contingut\`): talla'l en trossos de fins a ${MAX_PART_TEXT} caràcters i fes una crida per tros amb \`index\` (0, 1, 2...) i el mateix \`total\`; la primera resposta et dona l'\`enviamentId\` per a les següents. Quan arriba l'última part, Clio ajunta el text i el processa.`;

interface Manifest {
  id: string;
  userId: string;
  eina: string;
  clau: string;
  total: number;
  creatAt: string;
}

const dir = (id: string) => resolvePhysicalPath(path.join(BASE, id));
const fitxerPart = (id: string, i: number) => path.join(dir(id), `${String(i).padStart(3, "0")}.txt`);

async function llegirManifest(id: string): Promise<Manifest | null> {
  if (!ID_RE.test(id)) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(dir(id), "manifest.json"), "utf8")) as Manifest;
  } catch {
    return null;
  }
}

async function netejarCaducats(): Promise<void> {
  const ids = await fs.readdir(resolvePhysicalPath(BASE)).catch(() => [] as string[]);
  const ara = Date.now();
  for (const id of ids) {
    if (!ID_RE.test(id)) continue;
    const st = await fs.stat(dir(id)).catch(() => null);
    if (st && ara - st.mtimeMs > CADUCITAT_MS) await fs.rm(dir(id), { recursive: true, force: true }).catch(() => null);
  }
}

export type ResultatPart =
  | { complet: false; enviamentId: string; rebudes: number[]; falten: number[]; total: number }
  | { complet: true; enviamentId: string; text: string; finalitza: () => Promise<void> };

/**
 * Desa una part. Quan hi són totes, retorna el text sencer i `finalitza`
 * (esborra l'enviament: crida-la NOMÉS quan el contingut s'ha desat bé).
 */
export async function rebrePartText(userId: string, eina: string, clau: string, p: PartText): Promise<ResultatPart> {
  if (p.index >= p.total) throw new McpToolError(`\`index\` (${p.index}) ha de ser menor que \`total\` (${p.total})`, "BAD_INPUT");
  let m: Manifest | null;
  if (p.enviamentId) {
    m = await llegirManifest(p.enviamentId);
    if (!m || m.userId !== userId || Date.now() - new Date(m.creatAt).getTime() > CADUCITAT_MS) {
      throw new McpToolError("Enviament no trobat o caducat (24 h): torna a començar per la part 0 sense `enviamentId`", "NOT_FOUND");
    }
    if (m.eina !== eina || m.clau !== clau) throw new McpToolError("Aquest `enviamentId` és d'una altra eina o d'un altre objecte", "BAD_INPUT");
    if (m.total !== p.total) throw new McpToolError(`\`total\` ha de ser el mateix a totes les parts (${m.total})`, "BAD_INPUT");
  } else {
    await netejarCaducats();
    m = { id: crypto.randomUUID(), userId, eina, clau, total: p.total, creatAt: new Date().toISOString() };
    await ensureDir(path.join(dir(m.id), "manifest.json"));
    await fs.writeFile(path.join(dir(m.id), "manifest.json"), JSON.stringify(m));
  }
  await fs.writeFile(fitxerPart(m.id, p.index), p.text, "utf8");

  const rebudes: number[] = [];
  for (let i = 0; i < m.total; i++) if (await fs.stat(fitxerPart(m.id, i)).then(() => true, () => false)) rebudes.push(i);
  if (rebudes.length < m.total) {
    return { complet: false, enviamentId: m.id, rebudes, falten: Array.from({ length: m.total }, (_, i) => i).filter((i) => !rebudes.includes(i)), total: m.total };
  }
  const trossos = await Promise.all(rebudes.map((i) => fs.readFile(fitxerPart(m!.id, i), "utf8")));
  const text = trossos.join("");
  if (text.length > MAX_ENVIAMENT_TEXT) throw new McpToolError(`El contingut reconstruït supera ${MAX_ENVIAMENT_TEXT} caràcters`, "BAD_INPUT");
  const id = m.id;
  return { complet: true, enviamentId: id, text, finalitza: () => fs.rm(dir(id), { recursive: true, force: true }).then(() => undefined, () => undefined) };
}
