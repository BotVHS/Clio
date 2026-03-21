#!/bin/sh
set -e

echo "[clio] Executant migracions de la base de dades..."
node node_modules/prisma/build/index.js migrate deploy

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
