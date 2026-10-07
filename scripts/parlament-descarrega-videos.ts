/**
 * Descarrega ara TOTS els vídeos del Ple i de les comissions del Canal Parlament
 * al Drive (DRIVE_ROOT_PATH/drive/parlament/...), sense esperar la font horària
 * «videos-descarrega». Vegeu lib/parlament-videos-descarrega.ts.
 *
 * Ús (amb DATABASE_URL i DRIVE_ROOT_PATH de l'entorn; dins del contenidor):
 *   npx tsx scripts/parlament-descarrega-videos.ts               # tots els espais
 *   npx tsx scripts/parlament-descarrega-videos.ts --espai <slug>
 *   npx tsx scripts/parlament-descarrega-videos.ts --ple          # només plens
 *   npx tsx scripts/parlament-descarrega-videos.ts --comissions   # només comissions
 *   npx tsx scripts/parlament-descarrega-videos.ts --reintenta    # també els que han esgotat els intents
 *
 * Idempotent: els vídeos ja desats s'ometen. Es pot aturar amb Ctrl+C (les
 * descàrregues a mitges es reprenen a la propera execució o en arrencar Clio).
 */
import { prisma } from "../lib/prisma";
import { encuaVideos, resumDescarregues, startVideosDescarregaWorker, aturaDescarregues } from "../lib/parlament-videos-descarrega";
import { midaText } from "../lib/parlament-videos-descarrega-core";

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--espai");
  const slug = i >= 0 ? args[i + 1] : undefined;
  const ambit = args.includes("--ple") ? "PLE" : args.includes("--comissions") ? "COMISSIONS" : null;
  const espais = await prisma.espaiParlamentari.findMany({ where: slug ? { slug } : {}, select: { id: true, slug: true } });
  if (!espais.length) throw new Error(slug ? `No hi ha cap espai «${slug}»` : "No hi ha cap espai parlamentari");

  startVideosDescarregaWorker();
  for (const e of espais) {
    const r = await encuaVideos(e.id, { reintentaErrors: args.includes("--reintenta"), ambit });
    console.log(`[${e.slug}] ${r.candidats} vídeos per descarregar · ${r.encuats} encuats · ${r.reenllacats} ja desats per un altre espai`);
  }
  process.on("SIGINT", () => {
    void aturaDescarregues().then(() => process.exit(130));
  });
  for (;;) {
    await new Promise((r) => setTimeout(r, 15_000));
    const rs = await Promise.all(espais.map((e) => resumDescarregues(e.id)));
    const t = rs.reduce((a, r) => ({ c: a.c + r.completats, p: a.p + r.pendents, d: a.d + r.descarregant, e: a.e + r.errors, b: a.b + r.bytes }), { c: 0, p: 0, d: 0, e: 0, b: 0 });
    process.stdout.write(`\r  desats ${t.c} (${midaText(t.b)}) · descarregant ${t.d} · a la cua ${t.p} · errors ${t.e}     `);
    if (rs.some((r) => r.senseEspai)) {
      console.log("\nPoc espai lliure al disc (PARLAMENT_VIDEOS_MIN_LLIURE_GB): aturat.");
      break;
    }
    if (t.p === 0 && t.d === 0) break;
  }
  process.stdout.write("\n");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
