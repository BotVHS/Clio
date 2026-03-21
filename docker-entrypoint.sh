#!/bin/sh
set -e

echo "[clio] Executant migracions de la base de dades..."
node node_modules/prisma/build/index.js migrate deploy

echo "[clio] Iniciant l'aplicació (port ${PORT:-3000})..."
exec node server.js
