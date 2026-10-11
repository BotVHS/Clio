# Revisió global de Clio (branca `claude/video-editor-municipal-plens-xfm6m9`)

Data: 2026-10-11. Abast: tot Clio, amb atenció a l'impacte global dels canvis de la branca
(Altaveu, programa electoral, Base de Coneixement i mocions, vídeos del Parlament). El codi
d'Altaveu (`lib/altaveu/**`, `components/altaveu/**`, `app/api/altaveu/**`,
`app/(app)/altaveu/**`, `app/share/altaveu/**`) el revisen altres agents i aquí no s'ha tocat.

## Estat final

| Comprovació | Abans | Després |
|---|---|---|
| `npx tsc --noEmit -p .` | 21 errors | **0 errors** (a la comprovació final; durant la revisió n'hi va haver de transitoris en treball en curs d'Altaveu d'altres agents) |
| `npx vitest run` | 1 test falla (`drive-edit-encoding`), i `drive-watermark` falla de manera intermitent | 150 fitxers i 2.653 tests verds (el `drive-watermark` intermitent queda resolt, punt 20) |
| `npx next lint` | 103 errors | 0 errors (en queden avisos preexistents: `<img>`, `exhaustive-deps`, `alt-text`) |
| `npx next build` (Node 22.22, `NODE_OPTIONS=--max-old-space-size=4096`, variables dummy del Dockerfile) | — | OK (avisos preexistents de `bullmq`/`protobufjs`, inofensius) |
| Migracions | — | S'apliquen sobre l'esquema de `master` amb dades, són idempotents i `prisma migrate diff` és buit |

## Errors trobats i correccions

| # | Error | Fitxer:línia | Estat |
|---|---|---|---|
| 1 | `tsconfig.json` sense `target`: TypeScript feia servir ES5 (errors de `Set`/`Map` iterables i de funcions `async`). Next compila amb SWC, així que el `target` només afecta la comprovació de tipus | `tsconfig.json:3` (`"target": "ES2017"`) | Corregit |
| 2 | `isTokenRevoked` declarada `async` amb tipus de retorn `boolean` | `lib/token-revocation.ts:105` | Corregit (`Promise<boolean>`) |
| 3 | `RetentionStats` no tenia `retentionDays` (el test el llegia) | `lib/log-retention.ts:50` | Corregit (el camp s'omple a les tres sortides) |
| 4 | `PARSER_OPTS` tipat com a possiblement `undefined` | `lib/premsa-scraper.ts:15` | Corregit (`NonNullable<…>`) |
| 5 | Handler de `messages.upsert` de WhatsApp amb un tipus manual incompatible amb Baileys | `lib/whatsapp.ts:182` | Corregit (tipus inferit) |
| 6 | Test d'OpenAPI amb accessos a `unknown` | `__tests__/fase3-api-docs.test.ts` | Corregit amb una vista tipada mínima, sense `any` |
| 7 | **Windows-1252 descodificat com a Latin-1**: a Node 22 (camí ràpid de simdutf), `new TextDecoder("windows-1252")` retorna U+0080 en lloc de `€` (també `‘ ’ “ ” – — …`). El test tenia raó: el bug era al codi. Afectava la vista prèvia del Drive i els CSV/HTML del Parlament (SIAP, composició, sessions) | `lib/cp1252.ts` (nou), `lib/drive-preview.ts:243`, `lib/parlament-siap.ts:288`, `lib/parlament-composicio-web.ts:469`, `lib/parlament-sessions-sync.ts:964` | Corregit amb un descodificador propi que no depèn del runtime. Tests: `__tests__/cp1252.test.ts`, `drive-edit-encoding` |
| 8 | Hooks cridats condicionalment (`return null` abans de `useState`/`useEffect`) i `router.replace` durant el render. Quan es carregava la sessió d'un no-admin, React petava amb «Rendered fewer hooks than expected» | `app/(app)/admin/parlament/page.tsx:58`, `app/(app)/admin/import/page.tsx:164` | Corregit (redirecció dins d'un efecte i retorn després de tots els hooks) |
| 9 | Cerca de membres: un `fetch("/api/admin/grups")` inútil a cada tecla | `components/admin/GrupsPanel.tsx:133` | Corregit |
| 10 | Lint: 103 errors (vars i imports morts, `any`, `prefer-const`, entitats sense escapar, expressió sense efecte, `useMultiFileAuthState` pres per un hook) | diversos (`app/api/**`, `components/jovent/**`, `components/admin/**`, `lib/pdf-extract.ts`…) | Corregit. `.eslintrc.json` accepta ara el conveni `_` per a paràmetres i variables no usats |
| 11 | Auditoria: sense etiqueta per a `ALTAVEU_EXPORT_CREATE/PREVIEW/CANCEL/RETRY/DELETE/DOWNLOAD`, que sortien com a codi en brut a l'auditoria del municipi. Tampoc no tenien etiqueta els recursos `Video*` de la v3, ni els del programa electoral i de les mocions | `lib/audit-labels.ts:168`, `lib/audit-labels.ts:425` | Corregit. Test: `__tests__/audit-labels-completesa.test.ts` |
| 12 | Notificacions `ALTAVEU` amb la icona genèrica de SISTEMA | `components/ui/NotificationBell.tsx:44` | Corregit (icona `Clapperboard`, la mateixa que a la navegació) |
| 13 | `/api/dashboard`: qualsevol consulta que fallés (p. ex. una taula de mòdul sense migrar) donava un 500 i deixava l'inici sense dades. Amb Redis caigut, cada petició esperava ~1 s de reintents de la cache | `app/api/dashboard/route.ts:26`, `lib/cache.ts:20` | Corregit: cada bloc és tolerant (`parcial: true` i `blocsNoDisponibles`) i la cache se salta si Redis no està `ready`. Verificat amb el servidor de producció contra Postgres, sense Redis ni Meilisearch (200 en 1,5 s → immediat). Test: `__tests__/dashboard-tolerant.test.ts` |
| 14 | `Dockerfile`: `node:20-alpine` sense fixar. Node 20 és fora de suport des de l'abril de 2026 i aquesta etiqueta ja no s'actualitza | `Dockerfile:7` | `ARG NODE_IMAGE=node:20-alpine3.23` per a les quatre etapes (`deps`, `builder`, `glbuild`, `runner`, amb la mateixa musl/Mesa). **Proposta:** passar a Node 22: `docker build --build-arg NODE_IMAGE=node:22-alpine3.23 .` (els tests, el build i el servidor de producció s'han provat aquí amb Node 22.22.0, i el problema de Node 22 amb Windows-1252 ja està resolt, punt 7). La imatge no s'ha pogut construir aquí perquè Docker Hub limitava les baixades (`toomanyrequests`) |
| 15 | No hi havia `.dockerignore`: `COPY . .` copiava a la imatge `node_modules` i `.next` de l'amfitrió (binaris natius de glibc sobre musl), `.git` i els `.env` | `.dockerignore` (nou) | Corregit |
| 16 | `.env.example` remetia a `lib/altaveu-pipeline.ts`, que no existeix, i a `ALTAVEU_CONCURRENCIA_DESCARREGA` (ara és un àlies de `ALTAVEU_CONCURRENCIA_PREPARAR`) | `.env.example:153` | Corregit |
| 17 | El visor de plens importava estàticament els modals d'Altaveu (`ClipRapidModal`, 870 línies, i `AfegeixAProjecte`) | `components/municipi/plens/PleVisor.tsx:68` | Corregit: es carreguen amb `next/dynamic` només quan s'obren |
| 18 | `hybridSearch` retornava `any[]` (amb un `eslint-disable` mal col·locat) | `app/api/cerca-ia/route.ts:163` | Corregit (`HitCerca`) |
| 19 | `Headers.getSetCookie` amb `as any` | `lib/parlament-fetch.ts:66` | Corregit |
| 20 | **Traça de les còpies PNG que de vegades no es trobava**: el marcador anava seguit del CRC del fragment tEXt i, si el primer byte del CRC queia a `[A-Z2-7]`, la cerca en brut no reconeixia l'identificador. Passava en ~1 de cada 8 imatges, i per això el test `drive-watermark` fallava de manera intermitent | `lib/drive-watermark.ts:190` (`pngTextChunks`) | Corregit: els fragments tEXt es llegeixen per estructura (0 errors en 200 proves). Test: `__tests__/drive-watermark-png-crc.test.ts` |

## Migracions (`prisma/migrations/20261107…20261114`)

Prova feta amb PostgreSQL 16 en una instància nova (port 5510, dades a `/var/tmp/pg5510`):

- **BD amb l'esquema de `master` i dades**: `prisma db push` de l'esquema de `master` i les 96
  migracions de `master` marcades com a aplicades (equival a producció). Després s'hi han afegit
  usuaris, un espai i rols amb permisos (`plens`, `preparacio`, `coneixement`). `prisma migrate deploy`
  aplica les 8 migracions noves en ordre i sense errors. `prisma migrate diff` contra
  `schema.prisma` és **buit**. No es perd cap dada: la migració de coneixement afegeix
  `coneixement` = nivell de `preparacio` als rols que no el tenien (els que ja el tenien es respecten).
- **Idempotència**: cada `migration.sql` de la branca s'ha tornat a executar amb `psql` sobre la BD
  migrada, i també sobre una BD creada amb `db push` de l'esquema de la branca (cas de les BD de
  desenvolupament): cap error, i el diff segueix buit.
- `20261110120000_altaveu_clips` fa `DROP TABLE IF EXISTS "MunicipiClip*"`. Són restes d'una V1 que
  mai no va arribar a `master` (no hi ha pèrdua de dades a producció).
- `20261114120000_altaveu_lease_render` (afegida per un altre agent durant la revisió): verificada
  igual (aplicació, idempotència i diff buit).
- **Preexistent, no és de la branca:** l'historial complet **no** es pot aplicar sobre una BD
  totalment buida. Ja falla a `20260411000000_drivenode_rutafisica_unique_composite_idx` («DriveNode»
  no existeix) i en unes 25 migracions més de 2026-04 a 2026-09, perquè les taules base es van crear
  amb `db push` / `migrate.sql`. Les instal·lacions noves fan servir `db push` (vegeu `docker-compose.yml`).
  Cal un *baseline* (`prisma migrate diff --from-empty` → migració `0_init` i `migrate resolve --applied`)
  si es vol que `migrate deploy` funcioni des de zero.

## Integracions globals revisades (sense errors)

- **Navegació**: SideNav, BottomNav, BottomNavReduida i el layout afegeixen Altaveu amb `module: "altaveu"`. El layout el mostra
  també als membres d'espais amb `altaveu ≥ VIEW` (amb `.catch` si falla). Els comptes `municipiOnly`
  entren pel muntatge `/municipi/{slug}/altaveu`. Observació: la barra inferior clàssica (no admins)
  pot arribar a 11 elements amb tots els mòduls.
- **middleware.ts**: `/share/altaveu/` i `/api/public/altaveu/` són públiques, tenen `no-referrer`,
  `noindex` i `no-store`, i des del subdomini passen sense reescriure's. `municipiOnly` permet
  `/api/altaveu/`. Provat amb el servidor de producció: subdomini `vic.localhost`, rutes públiques
  i redirecció a `/login` dels recursos estàtics `/altaveu/*` sense sessió.
- **Permisos**: el catàleg global (`altaveu`, `.eliminar`, `.youtube`, `.organitzacio`, `.marca`,
  `.aprovar`) i el municipal (`altaveu` amb pare `plens`, `programa`, `coneixement`) són coherents
  amb `normalizeMunicipiPermisos`. Els rols de sistema reben `fullMunicipiPermisos()`.
  **Decisió pendent:** els rols no de sistema dels espais existents no reben `altaveu` ni `programa`
  (absència = NONE) i un administrador els ha d'activar. En canvi, `coneixement` sí que es va
  migrar (rols «Assessor»/«Lector» dels espais nous ja els porten). Si es vol el mateix comportament,
  cal una migració de dades com la de `coneixement`.
- **MCP**: 86 eines registrades (31 de la ruta, 16 del programa, 23 de les mocions, 16 d'Altaveu),
  sense noms repetits. Test: `__tests__/mcp-eines-uniques.test.ts`. `/api/mcp` sense token → 401.
- **instrumentation-node.ts**: els workers nous (Altaveu, descàrrega de vídeos, neteja de les mocions)
  estan dins de `try/catch`. Sense Redis fan servir cues en memòria i sense ffmpeg només fallen les
  feines. Verificat arrencant el servidor amb Redis i Meilisearch inaccessibles: cap error d'arrencada.
- **Smoke test** del build de producció (admin): `/`, `/altaveu`, `/altaveu/mitjans`,
  `/altaveu/calendari`, `/municipi/vic/{plens,altaveu,programa,coneixement,preparacio,preparacio/mocions}`,
  `/arxius`, `/parlament`, `/admin`, `/admin/permisos`, `/cerca-universal`, `/api/notificacions`,
  `/api/altaveu/projectes`, `/api/dashboard`: tots 200, sense errors al log del servidor.
- **Plens**: `extreureParaules` fa servir el mateix filtre de segments que `normalitzarSortidaRunpod`
  (els índexs coincideixen). `words` es pot desactivar amb `PLENS_WORDS=0`, i el worker de RunPod
  ja admet `words`. `YoutubePlayer` és compatible amb els usos anteriors (`seek(t)` continua reproduint).

## Observacions per als agents d'Altaveu (no tocat)

- `components/municipi/MunicipiTabs.tsx` importa `AltaveuInsignia` i `hrefAltaveuMunicipi` de
  `components/altaveu/AltaveuApp.tsx`, de manera que l'arbre d'`AltaveuApp` entra al layout de tots
  els espais municipals. Convindria moure aquests dos helpers a un mòdul petit.
- `/municipi/[slug]/altaveu/[[...ruta]]` té un First Load JS de 483 kB.
- Durant la revisió, `tsc` dona errors en treball en curs d'altres agents:
  `__tests__/altaveu-bugs-captures.test.ts` (crida amb `string` on s'espera `OpcionsEdicioV2`) i
  `components/altaveu/editor/EditorAltaveu.tsx:183-186` (`r`/`resolUrl` amb tipus `any` implícit).
- `MunicipiPleParaules` es correspon amb els segments per índex: si algun dia es poden editar o
  partir segments de la transcripció, cal invalidar-la.
