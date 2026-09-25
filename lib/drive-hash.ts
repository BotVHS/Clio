/**
 * Hash SHA-256 del contingut dels fitxers del Drive (columna DriveNode.sha256),
 * per detectar duplicats a /api/drive/check-hash sense haver de llegir el disc.
 *
 * Es calcula en pujar el fitxer (lib/drive-upload-server) i, per als fitxers
 * antics (sha256 = null), de manera oportunista quan check-hash els hasheja.
 * Un trigger de BD buida el hash si canvia rutaFisica sense canviar sha256
 * (desar contingut, restaurar versió...), així que mai no queda desfasat.
 */
import crypto from "crypto";
import { prisma } from "./prisma";
import { hashFile } from "./drive-storage";

export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/** SHA-256 (hex) d'un buffer en memòria. */
export function sha256OfBuffer(buf: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Desa el hash d'un node només si encara és null i el fitxer físic no ha
 * canviat des que s'ha calculat (mateixa rutaFisica). No llença errors.
 */
export async function storeNodeHash(nodeId: string, rutaFisica: string, sha256: string): Promise<void> {
  if (!SHA256_HEX_RE.test(sha256)) return;
  // SQL directe perquè no es toqui updatedAt (@updatedAt de Prisma): calcular
  // el hash no és una modificació del fitxer i no l'ha de fer "recent".
  await prisma.$executeRaw`
    UPDATE "DriveNode" SET "sha256" = ${sha256}
    WHERE "id" = ${nodeId} AND "rutaFisica" = ${rutaFisica} AND "sha256" IS NULL`
    .catch((err) => console.warn("[drive-hash] No s'ha pogut desar el hash del node", nodeId, err));
}

/**
 * Calcula (en streaming) i desa el hash d'un fitxer ja creat. Pensat per
 * executar-se en segon pla (fitxers grans), sense bloquejar la resposta.
 */
export async function hashAndStoreNode(nodeId: string, rutaFisica: string): Promise<void> {
  try {
    const sha256 = await hashFile(rutaFisica);
    await storeNodeHash(nodeId, rutaFisica, sha256);
  } catch (err) {
    console.warn("[drive-hash] No s'ha pogut calcular el hash del node", nodeId, err);
  }
}
