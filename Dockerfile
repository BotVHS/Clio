# ── Stage 1: Install deps ──────────────────────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

# ── Stage 2: Build ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1

# Variables dummy per al build — Prisma i NextAuth les necessiten en temps de compilació
# (els valors reals es posen al docker-compose.yml del NAS)
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
ENV NEXTAUTH_SECRET="build-time-secret-placeholder"
ENV NEXTAUTH_URL="http://localhost:3000"

# Runs: npx prisma generate + next build
RUN npm run build

# ── Stage 3: Production image ──────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# postgresql16-client: pg_dump/pg_restore/psql per a les còpies de seguretat automatitzades (lib/backup.ts)
RUN apk add --no-cache postgresql16-client

# Standalone Next.js server
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# public/ pot estar buit — el creem per si de cas
RUN mkdir -p ./public
COPY --from=builder /app/public/ ./public/

# Prisma schema + migrations (needed at startup for migrate deploy)
COPY --from=builder /app/prisma ./prisma

# Prisma runtime client
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

# Prisma CLI (needed to run `prisma migrate deploy` at startup)
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma

# Seed scripts (compiled JS)
COPY --from=builder /app/scripts ./scripts

# bcryptjs (needed by entrypoint seed script)
COPY --from=builder /app/node_modules/bcryptjs ./node_modules/bcryptjs

# pdfjs-dist (worker file not traced by Next.js standalone)
COPY --from=builder /app/node_modules/pdfjs-dist ./node_modules/pdfjs-dist

# pdf-to-img + @napi-rs/canvas (OCR local: rasteritza PDFs escanejats a imatges;
# el binari natiu de @napi-rs/canvas no és traçat correctament per next standalone)
COPY --from=builder /app/node_modules/pdf-to-img ./node_modules/pdf-to-img
COPY --from=builder /app/node_modules/@napi-rs ./node_modules/@napi-rs

# PDF cache volume mount point
RUN mkdir -p storage/pdfs

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
