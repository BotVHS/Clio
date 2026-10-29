# Clio — Eina de Gestio Politica

Aplicacio web mobile-first per gestionar i cercar intervencions parlamentaries/municipals. Dissenyada per equips politics petits (2-5 usuaris).

## Requisits del sistema

- **Node.js** >= 20
- **Docker** i **Docker Compose** (per PostgreSQL i Meilisearch)
- **npm** >= 9

## Desenvolupament local

### 1. Clonar i instal·lar

```bash
git clone <repo-url>
cd Clio
cp .env.example .env
npm install
```

### 2. Aixecar serveis (PostgreSQL + Meilisearch)

```bash
docker compose up -d
```

Aixo arrenca:
- **PostgreSQL 16** al port 5432
- **Meilisearch** al port 7700

### 3. Configurar base de dades

```bash
npx prisma migrate dev --name init
npx prisma db seed
```

El seed crea:
- 2 usuaris: `admin@clio.cat` (pass: `admin123`) i `assessor@clio.cat` (pass: `assessor123`)
- 4 comissions (Habitatge, Economia, Educacio, Medi Ambient)
- 6 sessions dels ultims 3 mesos
- 10 intervencions de mostra en catala

### 4. Executar l'app

```bash
npm run dev
```

Obre [http://localhost:3000](http://localhost:3000) al navegador.

## Stack tecnologic

| Capa | Tecnologia |
|------|-----------|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS |
| Estat client | Zustand, TanStack Query |
| Backend | Next.js API Routes, Prisma ORM |
| Base de dades | PostgreSQL 16 |
| Cerca | Meilisearch (full-text search en temps real) |
| Autenticacio | NextAuth.js v5 (JWT httpOnly cookies) |
| Validacio | Zod |
| Desplegament | Docker Compose, Nginx, Let's Encrypt |

## MCP — Accés extern per IA (Claude)

Clio exposa el corpus d'intervencions i propostes de resolució com un servidor **MCP** (Model
Context Protocol) de només lectura a `/api/mcp`, perquè Claude Desktop, Claude Code o qualsevol
altre client MCP el pugui fer servir per redactar programes electorals, mocions, etc., sense haver
d'adjuntar centenars de documents manualment.

- Cada usuari genera la seva pròpia clau des de **MCP** al menú lateral (`/compte/mcp`). La clau en
  clar només es mostra un cop; en BD només es guarda un hash bcrypt (`lib/mcp-auth.ts`).
- Les eines (`cerca_intervencions`, `cerca_base_coneixement`, `obtenir_document`, `llistar_temes`)
  reutilitzen la mateixa cerca semàntica que "Cerca IA" (`lib/embeddings.ts`, `lib/mcp-tools.ts`) i
  respecten els permisos granulars de l'usuari propietari de la clau — cap eina escriu a la base de dades.
- Eines del **Drive** (requereixen el permís `drive`): `cerca_arxius` (cerca per paraula exacta i
  semàntica, opcionalment dins d'una carpeta amb `carpetaId`), `llistar_carpeta` (sense `carpetaId`
  retorna l'arrel: Drive propi, Espai Comú i compartits amb l'usuari) i `obtenir_document` amb
  `docType: "drive_node"`, que retorna el text extret per pàgines de 20.000 caràcters (torna a cridar
  amb `offset` = `textSeguentOffset` fins que sigui `null`). L'accés és el mateix que al web
  (`lib/drive-access.ts`: propietari, admin, Espai Comú o compartició USER/GRUP vigent, mai la
  paperera) i mai s'exposen rutes físiques, embeddings ni claus de xifratge.
- La secció **Base de Coneixement** (`/coneixement`) permet pujar programa electoral, programa marc,
  notes de premsa o qualsevol altre document de referència en PDF, imatge o text. El text s'extreu
  automàticament (amb OCR local via Ollama per a PDFs escanejats o imatges — `lib/drive-ia.ts`,
  `lib/document-coneixement.ts`) i es vectoritza per alimentar tant "Cerca IA" com l'MCP.
- Cada autenticació fallida i cada crida d'eina queda registrada a l'auditoria (`MCP_AUTH_FAILED`,
  `MCP_TOOL_CALL`, veure `/logs`). Un admin amb el permís `admin.mcp` pot veure i revocar les claus
  de qualsevol usuari des d'Administració → MCP.

Per connectar-hi **Claude Code** (suport natiu per a HTTP remot amb capçaleres, no cal cap pont):

```bash
claude mcp add --transport http clio https://el-teu-domini.com/api/mcp \
  --header "Authorization: Bearer <LA_TEVA_CLAU>"
```

Per **Claude Desktop**, via el pont [`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "clio": {
      "command": "npx",
      "args": ["mcp-remote", "https://el-teu-domini.com/api/mcp", "--header", "Authorization: Bearer <LA_TEVA_CLAU>"]
    }
  }
}
```

Per **claude.ai (navegador) → Configuració → Connectors**: afegeix un connector personalitzat amb la
URL `https://el-teu-domini.com/api/mcp`. Aquesta secció només admet connectors OAuth (no capçaleres
fixes per usuari), i Clio n'implementa el flux complet (RFC 8414/9728/7591 + PKCE S256 —
`lib/mcp-oauth.ts`, `app/api/mcp/oauth/*`, `app/.well-known/*`): claude.ai descobreix i es registra
automàticament, redirigeix a Clio per iniciar sessió si cal, i mostra una pantalla de consentiment
(`/oauth/consent`) abans d'emetre el token. Els accessos OAuth actius es veuen i es poden revocar des
de `/compte/mcp`, igual que les claus API — cada pas (registre, autorització, emissió/revocació de
token) queda auditat amb les accions `MCP_OAUTH_*`.

### Espais municipals: Junta de Govern, cercador universal i preparació del ple

- **Junta de Govern Local** (pestanya *Junta de Govern*, permís `juntes`): s'importen les actes (PDF
  d'esPublico Gestiona i similars). `lib/municipi-juntes.ts` les descompon sense IA en acords
  (expedient, títol, resultat i vots, resolució, imports, beneficiaris amb NIF i categoria) i la IA de
  l'espai n'afegeix resum, rellevància i alertes (`lib/municipi-juntes-server.ts`).
- **Cerca** (primera pestanya): cercador universal híbrid (semàntic + literal) sobre transcripcions i
  ordres del dia dels plens, decrets, acords de la JGL i compromisos, segons els permisos
  (`lib/municipi-cerca-universal*.ts`, `GET /api/municipi/{slug}/cerca`).
- **Preparar el ple** (segona pestanya, permís `preparacio`): projectes amb l'ordre del dia, mocions
  d'altres grups (amb el grup que les presenta), decrets i acords de la JGL seleccionats. El dossier
  (`lib/municipi-preparacio-server.ts`) hi afegeix qui som (grup/regidors propis d'Aliança Catalana),
  els compromisos validats (complerts, parcials i incomplerts —amb avís perquè l'usuari comprovi que
  realment estan incomplerts—), l'anàlisi transversal acceptada i el posicionament del partit (corpus
  de Clio: intervencions, propostes i Base de Coneixement; mai per a comptes exclusius de municipi).
  La IA triada a *Configuració → Model d'IA → Preparació del ple* genera un informe estructurat molt
  complet (esquema a `lib/municipi-preparacio.ts`: vots recomanats, fiscalització, preguntes, precs,
  sol·licituds d'informació, argumentari, riscos, comunicació...) i hi ha un xat per fer anàlisis
  ràpides sobre el dossier.
- Eines MCP noves: `llistar_juntes`, `obtenir_junta`, `cerca_municipal`, `llistar_preparacions`,
  `obtenir_preparacio` (dossier + guia + esquema JSON de l'informe) i `enviar_preparacio` (desa una
  versió nova de l'informe estructurat; requereix permís d'edició de la preparació).
- **Decrets i Junta de Govern per MCP** (`lib/mcp-municipis-escriptura.ts`): `crear_decret` (text o
  fitxer PDF/DOCX/TXT en base64, sense duplicats) i `actualitzar_decret` (permís `decrets` EDIT);
  `enviar_analisi_decret` desa la fitxa IA feta pel client MCP amb el mateix esquema que el model de
  Clio (permís `decrets.analisi`); `penjar_junta` (acta en fitxer o text, es descompon en acords),
  `actualitzar_junta` (sessió, acords existents i acords nous) i `enviar_analisi_junta` (permís
  `juntes` EDIT); `analitzar_ia_clio` encua l'anàlisi amb el model propi de l'espai. `obtenir_decret`
  i `obtenir_junta` amb `ambGuia: true` retornen la guia i les instruccions d'anàlisi.
- **Originals a la Base de Coneixement per MCP**: `afegir_text_coneixement` i `afegir_mocio_arxiu`
  accepten el fitxer original (`fitxerBase64` + `nomFitxer`, PDF/DOCX/TXT/MD, màx. 25 MB), que es desa
  i es pot descarregar des de Clio; `adjuntar_original_coneixement` l'afegeix (o el substitueix) a un
  text o moció que ja existeix sense tocar-ne el text. nginx admet fins a 40 MB a `/api/mcp`.
- **Pujades per parts per MCP** (`lib/mcp-pujades.ts`): per a fitxers grans, `iniciar_pujada` (nom i
  mida, SHA-256 opcional) → `pujar_part` (trossos de fins a 8 MB, recomanat 2 MB; es poden reenviar) →
  `estat_pujada`, i el `pujadaId` es passa a `crear_decret`, `penjar_junta`, `afegir_text_coneixement`,
  `afegir_mocio_arxiu` o `adjuntar_original_coneixement` en lloc de `fitxerBase64`. Les parts es desen a
  `DRIVE_ROOT_PATH/tmp/mcp-pujades`, només les fa servir qui les ha pujat i caduquen en 24 h.
- **Permisos per clau MCP i OAuth** (`lib/mcp-permisos.ts`, `lib/mcp-cataleg.ts`): cada clau i cada accés
  OAuth té un abast (àmbits amb LECTURA/ESCRIPTURA i, opcionalment, municipis) i una caducitat. Es tria a
  la pàgina dedicada `/compte/mcp/nova` (edició a `/compte/mcp/claus/[id]` i `/compte/mcp/oauth/[id]`) i a
  la pantalla de consentiment OAuth (scopes `clio:<àmbit>:read|write` i `clio:municipi:<slug>`). Les claus
  anteriors conserven l'accés complet fins que se'n restringeixen els permisos.
- **Embolcall comú de les eines MCP** (`lib/mcp-registre.ts`): anotacions des del catàleg, eines amagades
  segons l'abast i els permisos de l'usuari, control de l'abast a cada crida, límits a Redis, errors amb
  codi i pista, `structuredContent`, mètriques per eina (Administració → MCP) i prompts i recursos
  `clio://` filtrats. Servidor a `lib/mcp-servidor.ts`; catàleg generat a `docs/mcp-eines.md`
  (`npm run mcp:cataleg`, un test comprova que és al dia).
- **Cerca semàntica** (`lib/cerca-vectorial.ts`): amb pgvector si l'extensió `vector` està disponible a
  PostgreSQL (la imatge `postgres:16-alpine` no la porta); si no, cache de vectors en memòria. Sempre filtra
  pel model i la dimensió de l'embedding.
- **Conclusions del ple** (segona pàgina de cada projecte de preparació, mateix permís `preparacio`):
  un cop celebrat el ple s'hi adjunta l'acta, la transcripció, el resultat de les votacions, notes i
  premsa (documents amb `fase = CONCLUSIONS`) i/o es vincula el ple de Clio transcrit. La IA de l'app
  o una d'externa compara el ple amb l'informe de preparació (previsions), avalua l'actuació dels
  nostres regidors i proposa el seguiment (esquema a `lib/municipi-conclusions.ts`, servidor a
  `lib/municipi-conclusions-server.ts`). Eines MCP: `obtenir_conclusions` (dossier + guia + esquema;
  amb `documentId`, el text complet d'un document) i `enviar_conclusions` (desa una versió nova).

### Espais parlamentaris: anàlisi IA de les sessions (plens i comissions)

- **Automàtica**: quan la transcripció pròpia d'una sessió (WhisperX) passa a `COMPLETAT` —i, si s'hi
  ha encuat la revisió amb Qwen, quan aquesta acaba—, Clio encua l'anàlisi de la sessió amb el model
  d'IA de l'espai (*Configuració → Model d'IA → Anàlisi*: RunPod/Qwen, Anthropic, DeepSeek o Ollama).
  Ple i comissions activats per defecte (configurable per espai, amb límit diari
  `PARLAMENT_ANALISI_MAX_DIA`, 40). Màquina d'estats i prompts: `lib/parlament-plens-ia-pipeline.ts`;
  cua i feines: `lib/parlament-plens-ia-worker.ts`.
- **Dossier** (`lib/parlament-plens-dossier*.ts`): transcripció pròpia per intervencions (ids `S<n>`,
  segon i font del vídeo), preferint la revisada amb Qwen; la del Parlament («aparcada») només si no
  n'hi ha cap de pròpia, i es marca. Hi afegeix ordre del dia, acords i vots publicats, iniciatives,
  grups, persones (diputats, Govern, presidència), compromisos anteriors i el temps de paraula.
- **Esquemes** (`lib/parlament-plens-ia.ts`): `SESSIO` (resum, punts amb el que s'ha debatut i decidit i
  el vot de cada grup, intervencions clau amb cites i enllaç al minut del visor `?t=&v=`,
  posicionament per grup, atacs i al·lusions al nostre grup, compromisos del Govern amb conseller/a i
  termini, contradiccions, oportunitats —preguntes, mocions, iniciatives a registrar—, alertes,
  temes), `MULTI` (transversal: evolució de posicions, aliances, compromisos incomplerts, temes
  recurrents) i `SEGUIMENT` (verificació de compromisos). Normalitzador tolerant (enums, temps,
  escales, elements invàlids descartats amb avís) i validació de referències.
- **Quarantena**: tot queda com a `ParlamentAnalisiProposta` PENDENT fins que algú amb el permís
  `plens.analitzar` / `comissions.analitzar` (nivell Gestionar) l'accepta (sessió → *Anàlisi IA*, o
  pestanya *Anàlisi IA*). En acceptar-la, els compromisos passen a `ParlamentCompromis` i l'anàlisi
  entra al cercador (fragments `ANALISI`). Configuració → *Anàlisi IA*: «Analitza tots els plens
  transcrits», «Analitza les comissions», «Anàlisi transversal (MULTI)» i «Seguiment de compromisos».
- **Eines MCP** (`lib/mcp-parlament.ts`): `parlament_llistar_espais`, `parlament_llistar_sessions_transcrites`,
  `parlament_obtenir_sessio_analisi` (dossier paginat + GUIA amb els esquemes JSON),
  `parlament_obtenir_analisis` (anàlisis acceptades i propostes pendents), `parlament_obtenir_transversal`
  (anàlisis acceptades + indicadors calculats per Clio), `parlament_obtenir_seguiment` (compromisos
  pendents) i `parlament_enviar_analisi` (desa una proposta en quarantena; requereix el permís
  «Analitzar amb IA» sobre l'òrgan; retorna els avisos de validació). Mateixos permisos que l'app
  (membre de l'espai, àmbit d'òrgan) i cada crida queda auditada (`MCP_TOOL_CALL`).

### Altaveu (editor de vídeo): edició i propostes de vídeos via MCP

Guia completa amb exemples: [`docs/altaveu/mcp.md`](docs/altaveu/mcp.md). Eines (`lib/mcp-tools-altaveu.ts`,
lògica a `lib/altaveu/mcp/`):

- **Lectura** (permís `altaveu` ≥ VIEW, global o de l'espai): `llistar_projectes_altaveu`,
  `obtenir_projecte_altaveu` (resum llegible de l'edició: pistes, clips amb temps, textos, subtítols,
  efectes, àudio, avisos de manipulació; opcionalment l'edició JSON i les paraules numerades),
  `llistar_recursos_altaveu`, `cataleg_altaveu` (efectes, transicions, biblioteca, gràfics,
  plantilles, presets i la guia de les operacions), `transcripcio_altaveu` (d'un mitjà o d'un rang
  d'un ple), `cercar_paraula_altaveu` (A6), `cercar_moments_plens_altaveu` (semàntica),
  `suggerir_clips_ple` (candidats a partir de l'anàlisi IA d'un ple, sense crear res),
  `estat_exportacions_altaveu` (amb l'enllaç de descàrrega) i `llistar_propostes_altaveu`.
- **Edició** (`altaveu` EDIT): `editar_projecte_altaveu` (≈75 operacions tipades que es tradueixen
  als reducers de l'editor: clips, ripple, transicions, efectes, fotogrames clau, textos i capes,
  subtítols, àudio, color, enquadrament, marcadors, seqüències, eliminar paraules, silencis i
  crosses, muntatge de cites…; atòmic i amb `simula`), `aplicar_edicio_altaveu` (edició JSON
  completa validada), `crear_projecte_altaveu`, `afegir_recurs_altaveu` (ple, Parlament, Drive,
  YouTube, sons) i `exportar_projecte_altaveu` (respecta l'aprovació G2: si cal aprovació, no exporta).
  Concurrència optimista amb `revisio`; mai no es barregen mitjans de dos municipis.
- **Propostes**: `proposar_video_altaveu` crea projectes ja muntats en estat de proposta
  (`VideoProjecte.propostaEstat = PENDENT`, origen `MCP`) que l'equip veu a Altaveu amb la insígnia
  «Proposta (MCP)» i la pestanya *Propostes (MCP)*, i que una persona accepta (passa a esborrany) o
  descarta (s'arxiva) — `POST /api/altaveu/projectes/[id]/proposta`. Una proposta pendent no s'exporta.
- Auditoria: `MCP_TOOL_CALL` a cada crida i `ALTAVEU_MCP_*` (edició, creació, mitjans, exportació,
  proposta) i `ALTAVEU_PROPOSTA_ACCEPT/DISCARD`, visibles també a l'auditoria de l'espai.

### Arxius: editors ofimàtics (Word, Excel, PowerPoint) i detector de faltes

Els documents del Drive s'editen al navegador (`/arxius/{id}/editar`) i cada format es desa en el seu
format real (mai bytes DOCX dins un `.odt`). Es poden crear documents en blanc des del menú «Nou»,
el clic dret o el botó flotant del mòbil (`POST /api/drive/nodes/nou-document`) i desar-ne una còpia
en un altre format (`POST /api/drive/nodes/[id]/desar-com`).

| Editor | Formats | Codi |
| --- | --- | --- |
| Document | DOCX, ODT (lectura i escriptura) | `lib/office/docx`, `components/office/word` |
| Full de càlcul | XLSX (formats complets, ExcelJS), ODS, XLS (valors i fórmules, SheetJS) | `lib/office/sheet`, `components/office/sheet` |
| Presentació | PPTX (lectura i escriptura), ODP (lectura; es desa com a còpia PPTX) | `lib/office/slides`, `components/office/slides` |

- **Document**: pàgines reals (mida, marges, capçalera i peu amb número de pàgina), estils, taules
  amb combinacions, imatges, notes al peu, índex, cercar i reemplaçar, exportació a PDF/HTML/Markdown.
- **Full de càlcul**: graella virtualitzada, motor de fórmules propi (227 funcions, referències entre
  fulls), formats de número en català, format condicional, filtres, ordenació, gràfics, immobilitzar panells.
- **Presentació**: disseny fidel (patrons i dissenys heretats, formes, taules, gràfics i SmartArt
  conservats), temes, transicions i animacions d'entrada, mode presentació i vista del presentador.
- Previsualització al Drive, a les comparticions i a l'historial de versions amb el mateix aspecte.
- Kit d'UI comú (cinta d'opcions, colors, diàlegs): `components/office/common`. Desat: `lib/office/save.ts`.

**Detector de faltes** (ortografia, gramàtica, estil i tipografia; **català per defecte**, també
valencià, castellà i anglès): `POST /api/drive/ortografia`. Motor: [LanguageTool](https://languagetool.org)
autoallotjat (servei `languagetool` dels docker-compose, variable `LANGUAGETOOL_URL`); el text dels
documents no surt del servidor. Si no hi és, s'apliquen regles bàsiques locals (`lib/office/ortografia-core.ts`).
`LANGUAGETOOL_PUBLIC_API=1` permet fer servir l'API pública (el text surt del servidor; desactivat per defecte).
El diccionari personal es desa al navegador.

## Seguretat de compte i operacions

- **Verificació en dos passos** (`/compte/seguretat`): TOTP (app d'autenticador) i/o passkeys
  (WebAuthn), amb codis de recuperació d'un sol ús. Qualsevol usuari se la pot activar; per als
  **ADMIN és obligatòria** — si no la tenen configurada, en iniciar sessió els apareix un avís no
  tancable fins que la configuren. Les passkeys requereixen un context segur (HTTPS o localhost).
  Es pot marcar "Recorda aquest dispositiu" al segon pas del login (cookie httpOnly de 30 dies,
  gestionable des de `/compte/seguretat`) perquè no torni a demanar el segon factor en aquell
  navegador concret.
- **Contrasenya**: cada usuari la pot canviar des de `/compte` (contrasenya actual + política de
  `lib/password-policy.ts`). Si l'oblida, "Has oblidat la contrasenya?" al login envia un enllaç
  d'un sol ús per correu via [Resend](https://resend.com) (`/oblidat-contrasenya`, requereix
  `RESEND_API_KEY` a `.env`) — limitat a 3
  sol·licituds per usuari i mes natural. Tant el canvi com el restabliment tanquen totes les
  sessions actives per seguretat.
- **Sessions actives** (`/compte/sessions`): cada login queda registrat amb dispositiu/IP i es pot
  revocar individualment (o totes excepte l'actual) sense esperar que caduqui el JWT (efectiu en
  ≤60s gràcies a la revalidació periòdica de sessió).
- **Còpies de seguretat** automatitzades: dump xifrat (AES-256-GCM) de PostgreSQL cada dia a les
  02:30, amb verificació automàtica (`pg_restore --list`) i un simulacre real de restauració el dia
  1 de cada mes. Es guarden 7 dies de backups diaris i una còpia mensual que dura un mes, a
  `BACKUP_DIR` i a cada directori de `BACKUP_MIRROR_DIRS` (al `docker-compose.yml`, el disc USB:
  `/app/storage/.backups`). Configuració a `.env` (`BACKUP_ENABLED`, `BACKUP_DIR`,
  `BACKUP_MIRROR_DIRS`, `BACKUP_RETENTION_DAYS`, `BACKUP_MONTHLY_RETENTION_DAYS`); estat,
  llançament manual, importació d'un fitxer de backup i restauració des d'Administració → Sistema.
- **Cerca universal**: `Ctrl/⌘+K` obre una paleta de cerca semàntica sobre intervencions,
  propostes, municipi, Base de Coneixement i Arxius alhora (respectant els permisos de l'usuari a
  cada font); també disponible com a pàgina completa a `/cerca-universal`.
- **Espais municipals compartimentats**: cada municipi és un espai tancat (decrets d'alcaldia i
  Analista del partit) al qual només entren els usuaris afegits expressament — ni tan sols els
  administradors de Clio en veuen el contingut si no en són membres. Des d'Administració →
  Municipis es creen municipis, comptes exclusius (sense accés a Clio) i s'hi afegeixen usuaris de
  Clio. Cada municipi té els seus rols (Administrador, Assessor, Consulta i els que es creïn) amb
  una matriu de permisos pròpia. Accés per `{municipi}.localhost:3000` (o el domini de
  `MUNICIPI_BASE_HOSTS`) o per `/municipi`, amb pantalla de login pròpia.
- **Tauler kanban dels municipis**: cada espai municipal té un tauler amb columnes configurables
  (colors, límits WIP, columnes finals), targetes numerades (tipus, prioritat, punts, etiquetes,
  data límit, persones assignades, subtasques i comentaris), backlog amb planificació de sprints
  per arrossegar i deixar anar, carrils per persona o prioritat, filtres i informes (burndown,
  velocitat i càrrega per persona). Permisos propis al rol: `tauler` i `tauler.sprints`.
- **Categoria MASTER i impersonació**: per sobre d'ADMIN hi ha la categoria `MASTER`
  (`lib/roles.ts`): accés a tot (mòduls, administració, tots els espais municipals i parlamentaris
  encara que no en sigui membre, MCP), navegació amb tema "control" i **Consola Master** (`/master`:
  usuaris amb cerca, rol, darrer accés i estat; xifres del sistema; auditoria recent). A la sessió un
  MASTER es presenta com `role: "ADMIN"` + `session.user.master = true`, de manera que tota
  comprovació d'admin existent el deixa passar; quan el rol ve de la BD cal `esAdminOMaster()`.
  Només un MASTER pot concedir/retirar MASTER o modificar un compte MASTER (els admins el veuen com
  a "Admin"). Assignació: la migració `20261021100100_master_bootstrap` fa MASTER
  `xlbert@proton.me` (idempotent; si l'usuari no existeix no fa res) i, opcionalment,
  `MASTER_EMAILS` (llista separada per comes a `.env`) promou aquests comptes en iniciar sessió
  (auditat com a `USER_ROLE_CHANGE`). Des de la consola, un MASTER pot **impersonar** qualsevol
  usuari no MASTER per veure Clio exactament com ell: l'estat es desa a la `UserSession` del MASTER
  i al JWT (revalidat contra la BD), totes les comprovacions usen l'usuari efectiu, un avís
  persistent "Estàs veient Clio com a …" permet sortir-ne, caduca als 60 minuts, s'audita
  (`MASTER_IMPERSONACIO_INICI`/`_FI`, i cada acció feta porta `impersonatorId` als detalls) i
  bloqueja les accions sensibles (contrasenya, 2FA, claus/grants MCP, rols i membres, alta
  d'usuaris, tornar a impersonar) — vegeu `lib/impersonacio.ts`.

## Estructura del projecte

```
/
├── app/
│   ├── (auth)/login/        ← Pagina de login
│   ├── (app)/               ← Layout amb bottom nav
│   │   ├── page.tsx         ← Dashboard
│   │   ├── agenda/          ← Calendari mensual
│   │   ├── cerca/           ← Cerca en temps real
│   │   ├── nova/            ← Formulari nova intervencio (3 passos)
│   │   └── intervencio/[id] ← Fitxa de detall
│   └── api/                 ← API Routes
├── components/ui/           ← Components reutilitzables
├── lib/                     ← Prisma, Meilisearch, auth, validacions
├── prisma/                  ← Schema i seed
└── docker-compose*.yml      ← Configuracio Docker
```

## Desplegament al VPS (produccio)

### 1. Preparar el servidor

```bash
# Instal·lar Docker
curl -fsSL https://get.docker.com | sh

# Instal·lar Docker Compose
sudo apt install docker-compose-plugin
```

### 2. Configurar variables d'entorn

```bash
cp .env.example .env
# Editar .env amb valors de produccio:
# - NEXTAUTH_SECRET: openssl rand -base64 32
# - POSTGRES_PASSWORD: contrasenya segura
# - MEILISEARCH_API_KEY: clau segura
# - NEXTAUTH_URL: https://el-teu-domini.com
# - NEXT_PUBLIC_APP_URL: https://el-teu-domini.com
```

### 3. Configurar Nginx

Editar `nginx.conf` i substituir `${DOMAIN}` pel teu domini real.

### 4. Obtenir certificat SSL amb Certbot

```bash
# Primer, comentar el bloc HTTPS a nginx.conf temporalment
# i descomentar-lo despres d'obtenir el certificat

# Aixecar nomes nginx
docker compose -f docker-compose.prod.yml up -d nginx

# Obtenir certificat
docker compose -f docker-compose.prod.yml run --rm certbot \
  certonly --webroot -w /var/www/certbot \
  -d el-teu-domini.com --email admin@el-teu-domini.com --agree-tos

# Descomentar bloc HTTPS a nginx.conf
# Reiniciar
docker compose -f docker-compose.prod.yml restart nginx
```

### 5. Desplegar

```bash
docker compose -f docker-compose.prod.yml up -d --build

# Executar migracions
docker compose -f docker-compose.prod.yml exec app npx prisma migrate deploy

# Seed (nomes primera vegada)
docker compose -f docker-compose.prod.yml exec app npx prisma db seed
```

### 6. Renovacio automatica de certificats

El servei `certbot` al docker-compose.prod.yml renova automaticament cada 12 hores.

## Copies de seguretat de PostgreSQL

### Backup manual

```bash
docker compose exec postgres pg_dump -U clio gestio_politica > backup_$(date +%Y%m%d).sql
```

### Restaurar backup

```bash
docker compose exec -T postgres psql -U clio gestio_politica < backup_20260310.sql
```

### Backup automatic (cron)

```bash
# Afegir al crontab (crontab -e)
0 3 * * * cd /path/to/clio && docker compose exec -T postgres pg_dump -U clio gestio_politica | gzip > /backups/clio_$(date +\%Y\%m\%d).sql.gz
```

## Scripts disponibles

| Comanda | Descripcio |
|---------|-----------|
| `npm run dev` | Servidor de desenvolupament |
| `npm run build` | Build de produccio |
| `npm run start` | Executar build de produccio |
| `npm run db:migrate` | Executar migracions Prisma |
| `npm run db:seed` | Executar seed |
| `npm run db:studio` | Obrir Prisma Studio |
| `npm run lint` | Executar ESLint |

## Usuaris de prova

| Email | Contrasenya | Rol |
|-------|-------------|-----|
| admin@clio.cat | admin123 | ADMIN |
| assessor@clio.cat | assessor123 | ASSESSOR |
