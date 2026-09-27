/**
 * Xifra en repòs els fitxers EXISTENTS del Drive que ho requereixen per la seva
 * etiqueta de confidencialitat (CONFIDENCIAL/SECRET; tots amb DRIVE_ENCRYPT_ALL=1).
 *
 * Ús (amb DATABASE_URL, DRIVE_ROOT_PATH i ENCRYPTION_KEY de l'entorn):
 *   npx tsx scripts/drive-encrypt-existing.ts            # xifra
 *   npx tsx scripts/drive-encrypt-existing.ts --dry-run  # només compta
 *   npx tsx scripts/drive-encrypt-existing.ts --node <id> # només un subarbre
 *
 * Idempotent: els fitxers ja xifrats s'ometen. Vegeu lib/drive-encryption-job.ts.
 */
import { encryptPendingNodes } from "../lib/drive-encryption-job";
import { prisma } from "../lib/prisma";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const nodeIdx = args.indexOf("--node");
  const rootIds = nodeIdx >= 0 && args[nodeIdx + 1] ? [args[nodeIdx + 1]] : undefined;

  const r = await encryptPendingNodes({
    rootIds,
    dryRun,
    onProgress: (p) => process.stdout.write(`\r  pendents ${p.pending} · xifrats ${p.encrypted} · versions ${p.versionsEncrypted} · errors ${p.errors}`),
  });
  process.stdout.write("\n");
  console.log(JSON.stringify({ dryRun, ...r }, null, 2));
  if (r.errors) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
