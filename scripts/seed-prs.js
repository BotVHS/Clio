// Importa el JSON estructurat directament a la BD via Prisma (sense passar per HTTP/auth)
// Ús: node scripts/seed-prs.js [--replace]
const fs = require("fs");
const path = require("path");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const REPLACE = process.argv.includes("--replace");
const IN = path.join(__dirname, "..", "tmp", "propostes-final.json");

function buildContingut(p) {
  const parts = [];
  if (p.estructura.referencia) parts.push(`Ref.: ${p.estructura.referencia}`);
  parts.push("A LA MESA DEL PARLAMENT");
  if (p.estructura.presentador) {
    const carrec = p.estructura.carrec ? `, ${p.estructura.carrec}` : "";
    const articles = p.estructura.articles ? `d'acord amb els articles ${p.estructura.articles} del Reglament del Parlament` : "";
    parts.push(`${p.estructura.presentador}${carrec}, ${articles}, presenta la següent proposta de resolució.`);
  }
  if (p.estructura.tramRelacionat) parts.push(`Tram relacionat: ${p.estructura.tramRelacionat}`);
  parts.push("");
  for (const sp of p.estructura.subpropostes) {
    if (sp.numero) parts.push(`PROPOSTA DE RESOLUCIÓ ${sp.numero}`);
    if (sp.titol) parts.push(sp.titol);
    parts.push("");
    if (sp.exposicioMotius?.length) {
      parts.push("Exposició de motius");
      parts.push("");
      sp.exposicioMotius.forEach((p) => { parts.push(p); parts.push(""); });
    }
    if (sp.acords?.length) {
      const dest = sp.destinatari || "El Parlament de Catalunya insta el Govern a";
      parts.push(`${dest}:`);
      parts.push("");
      sp.acords.forEach((a) => { parts.push(`${a.numero}. ${a.text}`); parts.push(""); });
    }
    parts.push("");
  }
  if (p.estructura.data && p.estructura.signatari) {
    parts.push(`Palau del Parlament, ${p.estructura.data}`);
    parts.push(p.estructura.signatari);
    if (p.estructura.carrec) parts.push(p.estructura.carrec);
  }
  return parts.join("\n");
}

(async () => {
  const data = JSON.parse(fs.readFileSync(IN, "utf8"));
  const propostes = data.propostes;

  // Get an admin user to use as autor
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (!admin) {
    console.error("✗ No s'ha trobat cap usuari ADMIN a la BD");
    process.exit(1);
  }
  console.log(`Usant autor: ${admin.email}`);

  let created = 0, updated = 0, skipped = 0, errors = 0;

  for (const p of propostes) {
    try {
      const dataObj = p.data ? new Date(p.data) : new Date();
      const contingut = buildContingut(p);
      const existing = await prisma.propostaResolucio.findFirst({ where: { fitxerNom: p.filename } });

      if (existing && !REPLACE) {
        console.log(`SKIP ${p.filename} (ja existeix)`);
        skipped++;
        continue;
      }

      const dataObj2 = {
        titol: p.titol,
        numero: p.numero || null,
        data: dataObj,
        resum: p.estructura.resum || null,
        contingut,
        tags: p.estructura.tags || [],
        temesPrincipals: p.estructura.temesPrincipals || [],
        estat: p.estat || "PRESENTADA",
        fitxerNom: p.filename,
        autorId: admin.id,
        estructura: p.estructura,
        processedAt: new Date(),
      };

      if (existing) {
        await prisma.propostaResolucio.update({ where: { id: existing.id }, data: dataObj2 });
        console.log(`UPDATE ${p.filename}`);
        updated++;
      } else {
        await prisma.propostaResolucio.create({ data: dataObj2 });
        console.log(`CREATE ${p.filename}`);
        created++;
      }
    } catch (err) {
      console.error(`ERROR ${p.filename}: ${err.message}`);
      errors++;
    }
  }

  console.log(`\n✓ Resultat: ${created} creades, ${updated} actualitzades, ${skipped} saltades, ${errors} errors`);
  await prisma.$disconnect();
})();
