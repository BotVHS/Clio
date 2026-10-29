/**
 * Pujades de fitxers PER PARTS des de l'MCP. NOMÉS servidor.
 *
 * Els clients MCP envien els fitxers en base64 dins el JSON-RPC, i alguns no
 * poden fer peticions grans. Per a fitxers grans:
 *
 *   iniciar_pujada (nom, mida) → pujadaId
 *   pujar_part (pujadaId, index 0..n-1, dadesBase64) × n   (es pot repetir una part)
 *   estat_pujada (opcional: quines parts falten)
 *   crear_decret / penjar_junta / afegir_text_coneixement / afegir_mocio_arxiu /
 *   adjuntar_original_coneixement amb `pujadaId` en lloc de `fitxerBase64`
 *
 * Les parts es desen a DRIVE_ROOT_PATH/tmp/mcp-pujades/<id>/ i només les pot fer
 * servir l'usuari que ha iniciat la pujada. Es consumeixen (i s'esborren) quan
 * l'eina que les fa servir acaba bé; si no, es poden reutilitzar fins que caduquen.
 */

import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { ensureDir, resolvePhysicalPath } from "./drive-storage";
import { logger } from "./logger";
import { McpToolError } from "./mcp-tools";

/** Mida màxima d'un fitxer pujat per parts (les eines que el consumeixen tenen límits propis). */
export const PUJADA_MAX_BYTES = 30 * 1024 * 1024;
/** Mida màxima d'una part (bytes del fitxer, abans del base64) */
export const PART_MAX_BYTES = 8 * 1024 * 1024;
/** Mida recomanada: ~2,7 MB de base64 per petició */
export const PART_RECOMANADA_BYTES = 2 * 1024 * 1024;
const MAX_PARTS = 1000;
const CADUCITAT_MS = 24 * 60 * 60 * 1000;
const MAX_PUJADES_ACTIVES = 20;

const BASE = path.join("tmp", "mcp-pujades");
const ID_RE = /^[0-9a-f-]{36}$/;

interface Manifest {
  id: string;
  userId: string;
  nom: string;
  mida: number;
  sha256: string | null;
  creadaAt: string;
}

export interface EstatPujada {
  pujadaId: string;
  nomFitxer: string;
  mida: number;
  rebuts: number;
  partsRebudes: number[];
  completa: boolean;
  caducaAt: string;
}

const dirPujada = (id: string) => resolvePhysicalPath(path.join(BASE, id));
const fitxerPart = (id: string, index: number) => path.join(dirPujada(id), `${String(index).padStart(4, "0")}.part`);

function errorPujada(msg: string): never {
  throw new McpToolError(msg, "BAD_INPUT");
}

/** Decodifica base64 (accepta el prefix `data:...;base64,`). */
export function decodificarBase64Mcp(b64: string, camp = "fitxerBase64"): Buffer {
  const net = b64.replace(/^data:[^;,]*;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(net)) errorPujada(`\`${camp}\` no és base64 vàlid`);
  return Buffer.from(net, "base64");
}

async function llegirManifest(id: string): Promise<Manifest | null> {
  if (!ID_RE.test(id)) return null;
  try {
    return JSON.parse(await fs.readFile(path.join(dirPujada(id), "manifest.json"), "utf8")) as Manifest;
  } catch {
    return null;
  }
}

const caducada = (m: Manifest, ara = Date.now()) => ara - new Date(m.creadaAt).getTime() > CADUCITAT_MS;

/** Pujada de l'usuari (no caducada); NOT_FOUND per a la resta, sense revelar si existeix. */
async function pujadaDe(userId: string, id: string): Promise<Manifest> {
  const m = await llegirManifest(id);
  if (!m || m.userId !== userId || caducada(m)) throw new McpToolError("Pujada no trobada o caducada (24 h). Inicia'n una de nova amb `iniciar_pujada`.", "NOT_FOUND");
  return m;
}

async function parts(id: string): Promise<Array<{ index: number; mida: number }>> {
  const noms = await fs.readdir(dirPujada(id)).catch(() => [] as string[]);
  const out: Array<{ index: number; mida: number }> = [];
  for (const n of noms) {
    const m = /^(\d{4})\.part$/.exec(n);
    if (!m) continue;
    const st = await fs.stat(path.join(dirPujada(id), n)).catch(() => null);
    if (st) out.push({ index: Number(m[1]), mida: st.size });
  }
  return out.sort((a, b) => a.index - b.index);
}

async function estat(m: Manifest): Promise<EstatPujada> {
  const ps = await parts(m.id);
  const rebuts = ps.reduce((s, p) => s + p.mida, 0);
  return {
    pujadaId: m.id,
    nomFitxer: m.nom,
    mida: m.mida,
    rebuts,
    partsRebudes: ps.map((p) => p.index),
    completa: rebuts === m.mida && ps.every((p, i) => p.index === i),
    caducaAt: new Date(new Date(m.creadaAt).getTime() + CADUCITAT_MS).toISOString(),
  };
}

/** Esborra les pujades caducades (de tots els usuaris) i retorna les actives de l'usuari. */
async function netejar(userId: string): Promise<number> {
  const ids = await fs.readdir(resolvePhysicalPath(BASE)).catch(() => [] as string[]);
  let actives = 0;
  const ara = Date.now();
  for (const id of ids) {
    const m = await llegirManifest(id);
    if (!m) {
      // Directori sense manifest (pujada a mitges d'iniciar): fora si és antic
      const st = await fs.stat(dirPujada(id)).catch(() => null);
      if (st && ara - st.mtimeMs > CADUCITAT_MS && ID_RE.test(id)) await fs.rm(dirPujada(id), { recursive: true, force: true }).catch(() => null);
      continue;
    }
    if (caducada(m, ara)) await fs.rm(dirPujada(id), { recursive: true, force: true }).catch(() => null);
    else if (m.userId === userId) actives++;
  }
  return actives;
}

export async function iniciarPujada(userId: string, input: { nomFitxer: string; mida: number; sha256?: string }) {
  const nom = path.basename(input.nomFitxer).replace(/[\u0000-\u001f"\\/]/g, "_").slice(0, 200);
  if (!nom || !path.extname(nom)) errorPujada("`nomFitxer` ha de tenir extensió (p. ex. informe.pdf)");
  if (!Number.isInteger(input.mida) || input.mida <= 0) errorPujada("`mida` ha de ser la mida del fitxer en bytes");
  if (input.mida > PUJADA_MAX_BYTES) errorPujada(`El fitxer supera el màxim de ${PUJADA_MAX_BYTES / 1024 / 1024} MB`);
  const sha256 = input.sha256?.trim().toLowerCase() || null;
  if (sha256 && !/^[0-9a-f]{64}$/.test(sha256)) errorPujada("`sha256` ha de ser l'empremta SHA-256 en hexadecimal (64 caràcters)");
  if ((await netejar(userId)) >= MAX_PUJADES_ACTIVES) errorPujada(`Tens ${MAX_PUJADES_ACTIVES} pujades a mitges: acaba-les o espera que caduquin (24 h)`);

  const id = crypto.randomUUID();
  const manifest: Manifest = { id, userId, nom, mida: input.mida, sha256, creadaAt: new Date().toISOString() };
  const fitxer = path.join(dirPujada(id), "manifest.json");
  await ensureDir(fitxer);
  await fs.writeFile(fitxer, JSON.stringify(manifest));
  const midaPart = Math.min(PART_RECOMANADA_BYTES, input.mida);
  return {
    pujadaId: id,
    nomFitxer: nom,
    mida: input.mida,
    midaPartRecomanada: midaPart,
    midaPartMaxima: PART_MAX_BYTES,
    partsRecomanades: Math.ceil(input.mida / midaPart),
    caducaAt: new Date(Date.now() + CADUCITAT_MS).toISOString(),
    seguent: `Envia el fitxer amb \`pujar_part\` en trossos consecutius (index 0, 1, 2...) de fins a ${midaPart} bytes cadascun abans del base64. Quan l'estat digui completa: true, fes servir \`pujadaId\` a l'eina que rep el fitxer.`,
  };
}

export async function pujarPart(userId: string, input: { pujadaId: string; index: number; dadesBase64: string }) {
  const m = await pujadaDe(userId, input.pujadaId);
  if (!Number.isInteger(input.index) || input.index < 0 || input.index >= MAX_PARTS) errorPujada(`\`index\` ha de ser un enter entre 0 i ${MAX_PARTS - 1}`);
  const dades = decodificarBase64Mcp(input.dadesBase64, "dadesBase64");
  if (!dades.length) errorPujada("La part és buida");
  if (dades.length > PART_MAX_BYTES) errorPujada(`La part supera ${PART_MAX_BYTES / 1024 / 1024} MB: divideix-la més`);
  const altres = (await parts(m.id)).filter((p) => p.index !== input.index).reduce((s, p) => s + p.mida, 0);
  if (altres + dades.length > m.mida) errorPujada(`Les parts sumen més que la mida declarada (${m.mida} bytes). Revisa els trossos o inicia una pujada nova.`);
  // Escriptura atòmica: una part repetida (reintent) substitueix l'anterior
  const desti = fitxerPart(m.id, input.index);
  const tmp = `${desti}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, dades);
  await fs.rename(tmp, desti);
  return { ...(await estat(m)), partRebuda: input.index, bytesPart: dades.length };
}

export async function estatPujada(userId: string, input: { pujadaId: string }): Promise<EstatPujada> {
  return estat(await pujadaDe(userId, input.pujadaId));
}

/**
 * Fitxer complet d'una pujada (comprova que les parts siguin consecutives, que
 * sumin la mida declarada i, si es va indicar, l'SHA-256). `finalitza` l'esborra:
 * crida-la NOMÉS quan l'eina que el fa servir ha acabat bé.
 */
export async function llegirPujada(userId: string, pujadaId: string): Promise<{ nom: string; buffer: Buffer; finalitza: () => Promise<void> }> {
  const m = await pujadaDe(userId, pujadaId);
  const ps = await parts(m.id);
  const rebuts = ps.reduce((s, p) => s + p.mida, 0);
  const forats = ps.length ? Array.from({ length: ps[ps.length - 1].index + 1 }, (_, i) => i).filter((i) => !ps.some((p) => p.index === i)) : [];
  if (!ps.length || forats.length || rebuts !== m.mida) {
    errorPujada(
      `La pujada no és completa: ${rebuts} de ${m.mida} bytes${forats.length ? `; falten les parts ${forats.slice(0, 20).join(", ")}` : ""}. Consulta \`estat_pujada\`.`
    );
  }
  const buffer = Buffer.concat(await Promise.all(ps.map((p) => fs.readFile(fitxerPart(m.id, p.index)))));
  if (m.sha256) {
    const h = crypto.createHash("sha256").update(buffer).digest("hex");
    if (h !== m.sha256) errorPujada("L'SHA-256 del fitxer reconstruït no coincideix amb el declarat: torna a enviar les parts");
  }
  return {
    nom: m.nom,
    buffer,
    finalitza: () =>
      fs.rm(dirPujada(m.id), { recursive: true, force: true }).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err), pujadaId: m.id }, "[mcp-pujades] no s'ha pogut esborrar la pujada");
      }),
  };
}

/**
 * Fitxer d'una eina MCP: `pujadaId` (per parts) o `fitxerBase64` + `nomFitxer`
 * (d'una sola vegada). null si no n'hi ha cap. `nomFitxer` pot rebatejar el de la pujada.
 */
export async function fitxerEinaMcp(
  userId: string,
  args: { fitxerBase64?: string; nomFitxer?: string; pujadaId?: string },
  maxBytes: number
): Promise<{ nom: string; buffer: Buffer; finalitza: () => Promise<void> } | null> {
  if (args.pujadaId && args.fitxerBase64) errorPujada("Envia `pujadaId` o `fitxerBase64`, no tots dos");
  let r: { nom: string; buffer: Buffer; finalitza: () => Promise<void> } | null = null;
  if (args.pujadaId) {
    r = await llegirPujada(userId, args.pujadaId);
    if (args.nomFitxer?.trim()) r = { ...r, nom: path.basename(args.nomFitxer.trim()) };
  } else if (args.fitxerBase64) {
    if (!args.nomFitxer?.trim()) errorPujada("Cal `nomFitxer` (amb l'extensió) amb `fitxerBase64`");
    r = { nom: path.basename(args.nomFitxer.trim()), buffer: decodificarBase64Mcp(args.fitxerBase64), finalitza: async () => undefined };
  }
  if (!r) return null;
  if (!r.buffer.length) errorPujada("El fitxer és buit");
  if (r.buffer.length > maxBytes) errorPujada(`El fitxer supera el màxim d'aquesta eina (${Math.round(maxBytes / 1024 / 1024)} MB)`);
  return r;
}

/** Text per a les descripcions de les eines que reben fitxers. */
export const DESC_PUJADA_PARTS =
  "Si el fitxer és gran (o el client no pot enviar peticions grans), puja'l per parts amb `iniciar_pujada` + `pujar_part` i passa aquí el `pujadaId` en lloc de `fitxerBase64`.";
