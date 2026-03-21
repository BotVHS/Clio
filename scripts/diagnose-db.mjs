import { readFileSync } from "fs";
import { resolve } from "path";
// Load .env.local manually
try {
  const env = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  for (const line of env.split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
  }
} catch {}
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const [tot, bySessio, byTipus, byPolitic, wGrup, wTramit, wTextResum, wMoment, wVotacio, wTon, wCons, wComp, wOrdre, wPunt, wText, wResum, sample] = await Promise.all([
  prisma.intervencio.count(),
  prisma.intervencio.groupBy({ by: ["tipusSessio"], _count: true }),
  prisma.intervencio.groupBy({ by: ["tipusIntervencio"], _count: true, orderBy: { _count: { tipusIntervencio: "desc" } } }),
  prisma.intervencio.groupBy({ by: ["politic"], _count: true }),
  prisma.intervencio.count({ where: { grup: { not: null } } }),
  prisma.intervencio.count({ where: { tramit: { not: null } } }),
  prisma.intervencio.count({ where: { textResum: { not: null } } }),
  prisma.intervencio.count({ where: { momentIntervencio: { not: null } } }),
  prisma.intervencio.count({ where: { votacio: { not: null } } }),
  prisma.intervencio.count({ where: { tonalitat: { not: null } } }),
  prisma.intervencio.count({ where: { conseilerRespon: { not: null } } }),
  prisma.intervencio.count({ where: { compareixent: { not: null } } }),
  prisma.intervencio.count({ where: { ordre: { not: null } } }),
  prisma.intervencio.count({ where: { puntOrdreId: { not: null } } }),
  prisma.intervencio.count({ where: { textComplet: { not: null } } }),
  prisma.intervencio.count({ where: { resum: { not: null } } }),
  prisma.intervencio.findMany({
    take: 3, orderBy: { data: "desc" },
    select: { politic: true, data: true, tipusSessio: true, tipusIntervencio: true, resum: true, tags: true, paginesPDF: true }
  }),
]);

console.log("=== TOTAL ===", tot);
console.log("\n=== PER TIPUS SESSIÓ ===");
bySessio.forEach(r => console.log(` ${r.tipusSessio}: ${r._count}`));
console.log("\n=== PER TIPUS INTERVENCIÓ ===");
byTipus.forEach(r => console.log(` ${r.tipusIntervencio}: ${r._count}`));
console.log("\n=== PER POLÍTIC ===");
byPolitic.forEach(r => console.log(` ${r.politic}: ${r._count}`));
console.log(`\n=== ÚS REAL DELS CAMPS (/${tot}) ===`);
console.log(` grup: ${wGrup}  tramit: ${wTramit}  textResum: ${wTextResum}  momentIntervencio: ${wMoment}`);
console.log(` votacio: ${wVotacio}  tonalitat: ${wTon}  conseilerRespon: ${wCons}  compareixent: ${wComp}`);
console.log(` ordre: ${wOrdre}  puntOrdreId: ${wPunt}`);
console.log(` textComplet: ${wText}  resum: ${wResum}`);
console.log("\n=== 3 ÚLTIMES (camps poblats) ===");
sample.forEach((i, idx) => {
  console.log(`\n[${idx+1}] ${i.politic} | ${new Date(i.data).toLocaleDateString("ca-ES")} | ${i.tipusSessio} | ${i.tipusIntervencio}`);
  console.log(`   resum: ${i.resum?.slice(0, 80) ?? "null"}`);
  console.log(`   tags: ${JSON.stringify(i.tags)}`);
  console.log(`   paginesPDF: ${i.paginesPDF?.slice(0, 80) ?? "null"}`);
});

await prisma.$disconnect();
