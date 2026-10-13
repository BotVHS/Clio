#!/bin/sh
set -e

echo "[clio] Executant migracions de la base de dades..."

# Si hi ha migracions fallades (ex: CONCURRENTLY no pot córrer en transacció),
# marcar-les com a rolled-back perquè prisma migrate deploy les pugui re-aplicar.
for FAILED in \
  "20260411000000_drivenode_rutafisica_unique_composite_idx" \
  "20260412000000_intervencio_composite_index"
do
  node node_modules/prisma/build/index.js migrate resolve --rolled-back "$FAILED" 2>/dev/null || true
done

# migrate.sql (contenidor "migrate", executat abans que aquest) ja crea aquestes
# taules amb CREATE TABLE IF NOT EXISTS. Si prisma migrate deploy encara no en
# tenia constància (o la té marcada com a fallida), es marca com a aplicada
# perquè no torni a intentar el CREATE TABLE i peti amb "already exists"
# (P3018 -> migració fallida -> P3009 en tots els arrencaments següents).
for APPLIED in \
  "20260807160000_add_institucions_diputacions"
do
  node node_modules/prisma/build/index.js migrate resolve --applied "$APPLIED" 2>/dev/null || true
done

node node_modules/prisma/build/index.js migrate deploy

# Atles: catàlegs per defecte (estatuts; només s'insereixen una vegada per versió,
# mai sobreescriuen canvis) i territori oficial (947 municipis amb INE, 43 comarques,
# àmbits de l'Atles). seed-territori substitueix l'antic seed-comarques.js, que
# tornava a crear a cada arrencada entrades errònies; no esborra res referenciat.
echo "[clio] Seeding catàlegs de l'Atles..."
node scripts/seed-atles.js || echo "[clio] AVÍS: seed-atles ha fallat (es reintentarà a la propera arrencada)"

echo "[clio] Seeding territori (comarques, municipis i àmbits)..."
node scripts/seed-territori.js || echo "[clio] AVÍS: seed-territori ha fallat (es reintentarà a la propera arrencada)"

echo "[clio] Seeding diputacions..."
node scripts/seed-diputacions.js

echo "[clio] Creant usuari admin inicial si no existeix..."
node -e "
const { PrismaClient } = require('@prisma/client');
const { hash } = require('bcryptjs');
const prisma = new PrismaClient();
async function seed() {
  const existing = await prisma.user.findUnique({ where: { email: 'admin@clio.cat' } });
  if (!existing) {
    const h = await hash('admin123', 12);
    await prisma.user.create({
      data: { email: 'admin@clio.cat', name: 'Administrador', passwordHash: h, role: 'ADMIN', active: true }
    });
    console.log('[clio] Usuari admin creat.');
  } else {
    console.log('[clio] Usuari admin ja existeix.');
  }
}
seed().finally(() => prisma.\$disconnect());
"

echo "[clio] Iniciant l'aplicació (port ${PORT:-3000})..."
exec node server.js
