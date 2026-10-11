# Imatge base fixada (Node + versió d'Alpine): totes les etapes comparteixen la
# mateixa musl/Mesa (el binari altaveu-gl es compila a `glbuild` i s'executa a
# `runner`). Node 20 és fora de suport des de l'abril de 2026 i la imatge
# node:20-alpine ja no rep actualitzacions: es fixa 20-alpine3.23 perquè el build
# sigui reproduïble. Node 22 (LTS) passa els tests i el build de producció
# (docs/revisio-global.md): `docker build --build-arg NODE_IMAGE=node:22-alpine3.23 .`
ARG NODE_IMAGE=node:20-alpine3.23

# ── Stage 1: Install deps ──────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci

# ── Stage 2: Build ─────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS builder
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

# El build de Next (webpack) supera el heap per defecte de Node en un projecte
# d'aquesta mida i avorta amb SIGABRT: s'amplia el límit només en aquesta etapa.
ENV NODE_OPTIONS="--max-old-space-size=4096"

# Runs: npx prisma generate + next build
RUN npm run build

# ── Stage 2b: Altaveu GL (renderitzador GLSL per CPU, paquet P6) ──────────────
# altaveu-gl executa el mateix GLSL de la previsualització amb Mesa llvmpipe (EGL
# surfaceless, GLES 3; sense GPU ni X): transicions i efectes de la biblioteca
# (docs/altaveu/biblioteca-efectes.md §4). Mateixa base que la imatge final (musl/Mesa).
FROM ${NODE_IMAGE} AS glbuild
RUN apk add --no-cache build-base mesa-dev
COPY tools/altaveu-gl/altaveu-gl.c /src/altaveu-gl.c
RUN gcc -O2 -Wall -o /src/altaveu-gl /src/altaveu-gl.c -lEGL -lGLESv2

# ── Stage 3: Production image ──────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS runner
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

# Plens municipals: yt-dlp + ffmpeg per descarregar l'àudio dels vídeos de YouTube.
# yt-dlp necessita un runtime JS per a YouTube: es fa servir el Node de la imatge.
# Per actualitzar yt-dlp (YouTube canvia sovint) n'hi ha prou de refer la imatge.
RUN apk add --no-cache ffmpeg python3
ADD https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp /usr/local/bin/yt-dlp
RUN chmod 755 /usr/local/bin/yt-dlp
ENV PLENS_YTDLP_ARGS="--js-runtimes node --remote-components ejs:github"

# Altaveu (clips dels plens): fontconfig (catàleg de fonts per a libass) + fonts de
# reserva amb cobertura àmplia. Les fonts de marca dels subtítols (Inter, Montserrat,
# Archivo Black, Atkinson Hyperlegible; OFL) són a public/fonts/altaveu (ja es copia public/).
RUN apk add --no-cache fontconfig ttf-dejavu font-noto
ENV ALTAVEU_FONTS_DIR=/app/public/fonts/altaveu

# Altaveu GL (P6): Mesa per CPU (llvmpipe; +~220 MB, gairebé tot llvm-libs) i el binari.
# Si falta o falla, el render fa un fos de reserva (lib/altaveu/render/finestres-gl.ts).
# LIBGL_ALWAYS_SOFTWARE força llvmpipe encara que el contenidor vegi /dev/dri (render determinista).
RUN apk add --no-cache mesa-egl mesa-gles mesa-dri-gallium
COPY --from=glbuild /src/altaveu-gl /usr/local/bin/altaveu-gl
ENV GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 MESA_SHADER_CACHE_DIR=/tmp/mesa-altaveu

# PDF cache volume mount point
RUN mkdir -p storage/pdfs

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
