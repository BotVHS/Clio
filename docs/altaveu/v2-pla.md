# Altaveu v2: editor de vídeo professional i secció global de Clio

> Pla d'arquitectura i producte (sense codi de producció). Substitueix les seccions d'arquitectura de `docs/altaveu/analisi-editor.md` allà on es contradiguin. Es manté el que diu `docs/altaveu/disseny.md` sobre el «mode estudi», la tipografia i els principis visuals.
> **v3:** el contracte per a la següent iteració (model `versio: 3`, registres i repartiment en 7 paquets) és a `docs/altaveu/v3-contracte.md`.
> Data: 2026-10-11 · Destí: `docs/altaveu/v2-pla.md`

---

## 0. Resum executiu

Altaveu deixa de ser una pestanya de l'espai municipal amb **un sol vídeo font per clip** i passa a ser una **secció global de Clio** (`/altaveu`) amb **projectes** que combinen **recursos** de qualsevol origen: plens municipals, plens del Parlament, Drive, pujades, YouTube i gravacions de veu. L'editor passa a ser **multipista** (vídeo, àudio, text i gràfics), amb efectes, transicions, fotogrames clau, marca i plantilles. Tot es renderitza al servidor amb ffmpeg.

Decisions clau:

1. **Un projecte, molts recursos.** `VideoProjecte` conté una `EdicioV2` (JSON versionat) que referencia `VideoRecurs` per `recursId`. Els recursos es preparen un cop: mezzanine CFR, proxys, sprite, ona, transcripció. Diversos projectes els poden reutilitzar.
2. **El temps del recurs és el temps de l'origen.** Per a un tros de ple, `entrada` i `sortida` són segons del ple (com a la V1). El fitxer té un `fitxerOffset`. Així, ampliar el tros descarregat no invalida cap edició. Per a pujades i YouTube sencers, l'offset és 0.
3. **Model CapCut per a l'estructura.** Hi ha una **pista principal magnètica** (seqüencial, sense forats, amb transicions `xfade`) i **pistes de superposició** lliures (PiP, imatges, adhesius, textos). Pistes d'àudio amb rols: veu, música i efectes. Aquest model és el que fa viable i robust el graf d'ffmpeg.
4. **Una sola avaluació d'escena compartida.** `lib/altaveu/escena.ts` és una funció pura `avaluaEscena(edicio, t, format)` que fan servir alhora la previsualització (WebGL2) i el planificador del render (ffmpeg). Les interpolacions de fotogrames clau, els encaixos i les transformacions es calculen amb el mateix codi a tots dos costats. A més, cada entrada del catàleg d'efectes i transicions té una implementació GLSL i una d'ffmpeg, amb test de cobertura.
5. **Ducking determinista.** El ducking automàtic es calcula com una **corba de guany explícita** a partir dels intervals de veu, no amb `sidechaincompress` en temps de render. Així la previsualització i el render sonen igual, i l'usuari pot retocar la corba. `sidechaincompress` queda com a mode «dinàmic» per a la Fase 2.
6. **Accés sense filtracions.** Un projecte que conté material d'un espai municipal queda **lligat a aquell espai** (`espaiMunicipalId`) i només el veu qui en té accés. No es poden barrejar recursos de dos municipis en un mateix projecte. Els comptes `municipiOnly` entren per un **muntatge acotat** (`/municipi/[slug]/altaveu/**`), que és el mateix component global amb l'àmbit fixat. Això ja funciona amb la reescriptura de subdominis del middleware.
7. **Les taules V1 es reescriuen** (la migració no s'ha desplegat): fora `MunicipiClip` i `MunicipiClipExport`; es conserven `MunicipiPleParaules` (la fa servir el pipeline de plens) i el valor `ALTAVEU` de `NotificacioTipus`.
8. **Paral·lelisme.** Primer una **Fase 0 (contracte)**, d'un sol agent: esquema Prisma, tipus i zod de l'EdicioV2, catàleg com a dades, escena i temps purs, DTO de l'API, accés i *fixtures*. Després, quatre paquets en paral·lel amb fitxers propis: A (secció global, API de projectes, permisos), B (cua i render), C (editor i motor de previsualització) i D (mitjans, fonts i integracions).

---

## 1. Punt de partida: què es reaprofita i què es llença

| Peça actual | Destí a la v2 |
|---|---|
| `lib/altaveu.ts` (formats, fonts, `EstilText`, plantilles de subtítols, `generarLinies`, `paraulesDelRang`, `geometriaRetall/Encaixat`, `nomFitxerExport`, `canonic`) | Es **mou** a `lib/altaveu/base.ts` (Fase 0). Desapareixen `EdicioClipV1` i els tipus d'API V1 (`ClipResum`, `ClipDetall`…), que passen a `lib/altaveu/edicio.ts` i `lib/altaveu/api.ts`. |
| `lib/altaveu-ass.ts` | Es mou a `lib/altaveu/render/ass.ts` (B) i s'amplia amb clips de text, animacions i subtítols mapats a la línia de temps. |
| `lib/altaveu-ffmpeg.ts` | La part de **preparació** (yt-dlp, `argsPreparacio`, sprite, ona, plans, pòster) va a `lib/altaveu/preparacio/ffmpeg.ts` (D). La de **render** (`construeixRender`) es reescriu a `lib/altaveu/render/*` (B). |
| `lib/altaveu-pipeline.ts` | Es parteix en `lib/altaveu/cua.ts` (B: BullMQ i cues en memòria, semàfors, recuperació, neteja), `lib/altaveu/preparacio/*` (D) i `lib/altaveu/render/feina.ts` (B). |
| `lib/altaveu-db.ts` | La lògica de consistori i regidors (`carregarConsistori`, `regidorsRetol`, `segmentsContext`) va a `lib/altaveu/fonts/ple-municipal.ts` (D). La serialització passa a `lib/altaveu/db.ts` (A). |
| `app/api/municipi/[slug]/altaveu/**` | **S'elimina**. Tot passa a `/api/altaveu/**`. |
| `components/municipi/altaveu/**` | Es mou a `components/altaveu/**`. L'editor (`editor/**`) el reescriu C reaprofitant `useEdicio` (historial i autodesat), `useDreceres`, `TranscripcioSync`, `Transport`, la imantació d'`util.ts`, `capes.tsx` (overlay de text en DOM) i els panells de subtítols. La cua i la biblioteca les adapta A. El modal ràpid (`rapid/**`) l'adapta D. |
| Rutes `app/(app)/municipi/[slug]/altaveu/**` | Es substitueixen per un muntatge acotat que reutilitza les pàgines globals (§3.6). |
| Tests `__tests__/altaveu*.test.ts` | Es conserven els de `base`. Els d'ASS i ffmpeg els adapta B. |

---

## 2. Benchmark i priorització

| Eina | Què en prenem | Què no |
|---|---|---|
| **CapCut** (referència principal) | Pista principal magnètica + superposicions; galeria d'efectes i transicions amb miniatura en directe; animacions d'entrada/sortida de text; adhesius; plantilles; fotogrames clau amb el botó ◆ al capçal; UX mòbil (barra contextual segons la selecció, capçal fix al centre, pinça) | Efectes de bellesa, música de tendències, IA generativa d'imatge |
| **Descript** | Edició per text (ja la tenim a la transcripció), gravació de veu al navegador, disposicions («scenes») per a pantalla dividida, *Studio Sound* | Clonació de veu (èticament inacceptable en política) |
| **Premiere Pro** | Eines de retall (ripple, roll, slip, slide) i dreceres JKL/I/O; carrils de fotogrames clau sota el clip; *Essential Sound* (rol del clip → ducking automàtic); plantilles gràfiques | Gestió de bins complexa, multicàmera, proxys gestionats a mà |
| **DaVinci Resolve** | LUTs (`.cube`) amb intensitat; ajustos de color bàsics; mesclador per pistes | Nodes de color, Fusion i Fairlight complets |

Prioritat de producte (ordre d'impacte per a comunicació política):

1. Combinar talls de diferents plens i fonts (compilats, «abans/després»).
2. Pantalla dividida per a rèpliques i PiP.
3. Música amb ducking.
4. Imatges (titulars, documents, logos) amb Ken Burns.
5. Marca i plantilles (consistència i velocitat).
6. Transicions sòbries i textos animats.
7. Ajustos de color i LUTs.
8. Censura i difuminat de zones (protecció de dades de públic i menors).
9. Velocitat i congelar fotograma.
10. Estabilització (Fase 2).

---

## 3. Secció global, propietat, permisos i accés

### 3.1 Rutes de pàgina

| Ruta | Contingut | Propietari |
|---|---|---|
| `/altaveu` | **Projectes**: graella o llista amb pòster, durada, àmbit (insígnia del municipi), estat de preparació i darrera exportació. Filtres: àmbit (Meus · Compartits amb mi · Organització · Municipi X), origen, estat i text. Botó «Nou projecte»: buit · des de plantilla · puja fitxers · enganxa enllaç de YouTube. | A |
| `/altaveu/mitjans` | **Biblioteca de mitjans** (recursos): estat de preparació, ús en projectes, filtres per tipus i origen, pujada i importació. | D |
| `/altaveu/exportacions` | **Cua d'exportacions** (abans «Cua»): renders en curs i fets, descàrrega, compartir, SRT. | A |
| `/altaveu/marca` | Kits de marca i plantilles de projecte. | A |
| `/altaveu/p/[id]` | **Editor** a pantalla completa. | C |

`app/(app)/altaveu/layout.tsx` (A) mostra les subpestanyes, excepte a `/altaveu/p/*`, que té una carcassa a pantalla completa com l'editor actual.

### 3.2 Navegació

- `components/ui/SideNav.tsx`: `{ href: "/altaveu", icon: Clapperboard, label: "Altaveu", module: "altaveu" }` després de «Xarxes Socials».
- `components/ui/BottomNav.tsx` i `BottomNavReduida.tsx`: la mateixa entrada (etiqueta «Altaveu»), seguint el patró de filtratge per `module`.
- `app/(app)/layout.tsx`: a més del permís global, s'afegeix `"altaveu"` a `visibleModules` si l'usuari és membre d'algun espai municipal actiu amb `altaveu ≥ VIEW` (el mateix patró que amb `municipi` i `parlament`).
- Insígnia de feines actives (`GET /api/altaveu/estat`), com fa ara `AltaveuInsignia`.

### 3.3 Permisos

**Globals** (`lib/permissions-catalog.ts`, grup nou `altaveu`):

| Clau | Nivells | Per defecte | Descripció |
|---|---|---|---|
| `altaveu` (section) | NONE/VIEW/EDIT | **NONE** | Secció Altaveu. VIEW: veure projectes compartits i descarregar exportacions. EDIT: crear projectes, importar i exportar. Per defecte NONE perquè consumeix CPU i disc del servidor; l'admin el delega. |
| `altaveu.eliminar` | NONE/EDIT | NONE | Eliminar projectes i recursos d'altres. |
| `altaveu.youtube` | NONE/EDIT | NONE | Importar vídeos arbitraris de YouTube (no plens). Implica riscos de drets i de bloqueig de yt-dlp. |
| `altaveu.organitzacio` | NONE/VIEW/EDIT | VIEW | VIEW: veure projectes i recursos amb visibilitat «Organització». EDIT: publicar-hi. |
| `altaveu.marca` | NONE/EDIT | NONE | Gestionar marques i plantilles globals. |

**Municipals** (`lib/municipi-permissions.ts`): es conserven `altaveu` (VIEW/EDIT) i `altaveu.eliminar`, i s'afegeix `altaveu.marca` (EDIT: kit de marca i plantilles de l'espai). Canvia la descripció de `altaveu`: «Veure i editar els projectes d'Altaveu d'aquest espai i enviar-hi talls dels plens».

### 3.4 Propietat i visibilitat

- **Propietari**: l'usuari que crea el projecte o el recurs (`propietariId`). Pot canviar la visibilitat, compartir, eliminar i transferir.
- **Àmbit** (opcional): `espaiMunicipalId`. Un projecte amb àmbit «pertany» també a l'espai: hi accedeixen els membres amb `altaveu` municipal, i si el propietari en surt, el projecte segueix a l'espai.
- **Visibilitat** (`visibilitat`):
  - `PRIVAT`: propietari + membres explícits (`VideoProjecteMembre`, rol `EDITOR` | `LECTOR`).
  - `ESPAI`: només si hi ha `espaiMunicipalId`. Tots els membres de l'espai amb `altaveu ≥ VIEW` (EDIT per editar). **És el valor per defecte dels projectes creats des d'un ple municipal**: es conserva el comportament de cua compartida de la V1.
  - `ORGANITZACIO`: només per a projectes **sense** àmbit municipal. Tots els usuaris amb global `altaveu ≥ VIEW` i `altaveu.organitzacio ≥ VIEW`.
- Els **recursos** tenen els mateixos camps (`propietariId`, `espaiMunicipalId`, `visibilitat`). Un recurs és visible si ho és per ell mateix **o** si és dins d'un projecte que l'usuari pot veure (només per a la reproducció dins d'aquell projecte; no apareix a la seva biblioteca).

### 3.5 Regles d'accés i antifiltració (`lib/altaveu/acces.ts`)

```ts
export type NivellAltaveu = "NONE" | "VIEW" | "EDIT";

export interface ContextAltaveu {
  userId: string;
  role: Role;
  municipiOnly: boolean;
  /** Nivell del permís global (NONE per als municipiOnly) */
  global: NivellAltaveu;
  globalOrganitzacio: NivellAltaveu;
  globalYoutube: boolean;
  globalEliminar: boolean;
  /** espaiId → nivell del permís municipal `altaveu` (només espais actius dels quals és membre; MASTER: tots) */
  espais: Map<string, { slug: string; nivell: NivellAltaveu; eliminar: boolean; marca: boolean }>;
}

export async function contextAltaveu(session: Session): Promise<ContextAltaveu>;
export function nivellProjecte(ctx: ContextAltaveu, p: ProjecteAcces): NivellAltaveu; // ProjecteAcces = { propietariId, espaiMunicipalId, visibilitat, membres: {userId, rol}[] }
export function nivellRecurs(ctx: ContextAltaveu, r: RecursAcces): NivellAltaveu;
export function filtreProjectesVisibles(ctx: ContextAltaveu): Prisma.VideoProjecteWhereInput;
export function filtreRecursosVisibles(ctx: ContextAltaveu): Prisma.VideoRecursWhereInput;
/** Guard de les rutes /api/altaveu/**: 401 / 404 (mai 403 si no el pot veure, per no revelar-ne l'existència) */
export async function requireAltaveuApi(min?: NivellAltaveu): Promise<{ ok: true; ctx: ContextAltaveu; session: Session } | { ok: false; response: Response }>;
export async function requireProjecte(id: string, min: NivellAltaveu): Promise<...>;
export async function requireRecurs(id: string, min: NivellAltaveu): Promise<...>;
```

Regles:

1. **Entrada a l'API.** Cal global `altaveu ≥ VIEW` **o** ser membre d'algun espai amb municipal `altaveu ≥ VIEW`. Els `municipiOnly` sempre tenen `global = NONE`, i només els valen les regles d'espai.
2. **Projecte amb `espaiMunicipalId = E`.** Per veure'l cal accés a E (municipal `altaveu ≥ VIEW`) **i** a més (PRIVAT: propietari o membre explícit; ESPAI: res més). Per editar-lo cal municipal `altaveu = EDIT` (i, si és PRIVAT, ser propietari o EDITOR). Si l'usuari perd l'accés a E, perd l'accés al projecte encara que en sigui propietari: les comprovacions són en viu.
3. **Invariant de no-barreja**, validada al servidor a cada PATCH de l'edició i en afegir un recurs: tots els recursos amb `espaiMunicipalId` d'un projecte han de tenir **el mateix** espai que el projecte. Si un projecte sense àmbit rep el primer recurs municipal, **adopta l'àmbit** (i la visibilitat `ORGANITZACIO` passa a `ESPAI`, amb avís a la UI). Es rebutja amb 422 `{ codi: "AMBIT_INCOMPATIBLE" }` afegir recursos de dos municipis.
4. **Compartir** (`VideoProjecteMembre`). Si el projecte té àmbit E, només es pot compartir amb membres d'E amb `altaveu ≥ VIEW` (la llista de candidats ve de l'espai).
5. **Duplicar o desar com a plantilla** conserva l'àmbit. Les plantilles amb àmbit no es poden fer globals si contenen recursos amb àmbit; les **ranures** buides sí.
6. **Importar.** Ple municipal: municipal `altaveu = EDIT` a l'espai, i el recurs hereta `espaiMunicipalId`. Ple del Parlament: `getParlamentAccess(slug)` amb VIEW. La retransmissió és pública, així que el recurs **no** queda restringit a l'espai parlamentari; només es desa `espaiParlamentId` per filtrar. Drive: `getNodeAccess(view)` + global `drive.exportar ≥ VIEW`; el recurs és una còpia independent, com una descàrrega. YouTube: `altaveu.youtube`, excepte els plens municipals, que van pel camí del ple.
7. **Exportacions i fitxers**: heretaten l'accés del projecte. Els fitxers dels recursos s'autoritzen pel recurs (regla de §3.4).
8. **Auditoria**: les accions sobre projectes amb àmbit també s'escriuen a l'auditoria municipal, com ara.

### 3.6 Comptes `municipiOnly`, subdominis i la pestanya del municipi

- **Middleware.** `MUNICIPI_ONLY_ALLOWED_PREFIXES = ["/municipi", "/api/municipi/", "/api/altaveu/", "/api/me/password"]`. **No** s'hi afegeix `/altaveu` com a pàgina. Els comptes `municipiOnly` fan servir el muntatge acotat. Al subdomini d'un municipi, `municipiHostPath` ja reescriu `/altaveu/...` a `/municipi/{slug}/altaveu/...`, i `/api/` passa tal qual.
- **Muntatge acotat.** `app/(app)/municipi/[slug]/altaveu/[[...ruta]]/page.tsx` (A) renderitza el mateix `<AltaveuApp ambit={{ espaiSlug }} ruta={...} />` que les pàgines globals, amb:
  - el filtre d'àmbit fixat (només projectes i recursos de l'espai);
  - la creació forçada amb `espaiMunicipalId` i visibilitat `ESPAI` per defecte;
  - les fonts disponibles limitades a plens d'aquest municipi, pujades, gravació i YouTube (només si té global `altaveu.youtube`, que un `municipiOnly` no té);
  - els enllaços interns generats per `rutaAltaveu(ambit, "/p/" + id)`.
  
  La regla de §3.5 ja garanteix a l'API que un `municipiOnly` no veu res fora dels seus espais.
- **Pestanya «Altaveu» a `MunicipiTabs`.** Es manté, però amb un sol component:
  - Al domini principal i per a usuaris no `municipiOnly`, enllaça a `/altaveu?ambit=mun:<slug>` (secció global filtrada). L'editor és a pantalla completa igualment, i això porta l'usuari a la secció pròpia.
  - Per a `municipiOnly` o al subdomini, enllaça al muntatge acotat `/municipi/<slug>/altaveu`.
  - La lògica és a `hrefAltaveuMunicipi(slug, municipiOnly, esSubdomini)`.
- **Notificacions.** `urlProjecte(projecte, destinatari)` tria entre `/altaveu/p/<id>` i `/municipi/<slug>/altaveu/p/<id>` segons el compte del destinatari.

---

## 4. Model de dades (Prisma)

Es **reescriu** `prisma/migrations/20261110120000_altaveu_clips/migration.sql` (mateix nom, per conservar l'ordre; no s'ha desplegat). Qui tingui una BD local amb la versió antiga ha de fer `prisma migrate reset` o esborrar les taules i la fila de `_prisma_migrations`. La migració conserva `ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'ALTAVEU'` i `MunicipiPleParaules`, i elimina `MunicipiClip` i `MunicipiClipExport` del `schema.prisma`. Els camps d'estat són `String`, com a la resta del repo.

```prisma
/// Projecte de vídeo d'Altaveu (lib/altaveu/edicio.ts: EdicioV2)
model VideoProjecte {
  id               String   @id @default(cuid())
  titol            String
  descripcio       String?
  propietariId     String?
  propietari       User?           @relation("VideoProjectePropietari", fields: [propietariId], references: [id], onDelete: SetNull)
  /// Àmbit municipal (§3.5). Tots els recursos municipals del projecte són d'aquest espai.
  espaiMunicipalId String?
  espaiMunicipal   EspaiMunicipal? @relation(fields: [espaiMunicipalId], references: [id], onDelete: Cascade)
  /// PRIVAT | ESPAI | ORGANITZACIO
  visibilitat      String   @default("PRIVAT")
  /// ESBORRANY | ARXIVAT
  estat            String   @default("ESBORRANY")
  /// TORN | SELECCIO | MOMENT_IA | CERCA | MANUAL | PLANTILLA | PARLAMENT | DRIVE | PUJADA | YOUTUBE
  origenTipus      String   @default("MANUAL")
  origenRef        String?
  /// Filtres i nom de fitxer (projectes nascuts d'un ple municipal)
  pleId            String?
  ple              MunicipiPle?    @relation(fields: [pleId], references: [id], onDelete: SetNull)
  regidorId        String?

  edicio           Json
  revisio          Int      @default(0)
  editorId         String?
  editatAt         DateTime?
  /// Desnormalitzats de l'edició (llista)
  formatPrincipal  String   @default("9:16")
  duradaSegons     Float    @default(0)
  posterPath       String?
  marcaId          String?
  marca            VideoMarca?     @relation(fields: [marcaId], references: [id], onDelete: SetNull)
  plantillaId      String?
  /// Exportacions a encuar quan tots els recursos estiguin LLEST: [{ format, preset }]
  exportarEnLlest  Json?

  membres          VideoProjecteMembre[]
  recursos         VideoProjecteRecurs[]
  exportacions     VideoExport[]
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  @@index([propietariId, updatedAt])
  @@index([espaiMunicipalId, updatedAt])
  @@index([visibilitat, updatedAt])
  @@index([pleId])
}

model VideoProjecteMembre {
  projecteId String
  projecte   VideoProjecte @relation(fields: [projecteId], references: [id], onDelete: Cascade)
  userId     String
  user       User          @relation("VideoProjecteMembre", fields: [userId], references: [id], onDelete: Cascade)
  /// EDITOR | LECTOR
  rol        String        @default("EDITOR")
  afegitPerId String?
  createdAt  DateTime      @default(now())
  @@id([projecteId, userId])
  @@index([userId])
}

/// Recursos referenciats per l'edició (es recalcula a cada desat). Impedeix esborrar recursos en ús.
model VideoProjecteRecurs {
  projecteId String
  projecte   VideoProjecte @relation(fields: [projecteId], references: [id], onDelete: Cascade)
  recursId   String
  recurs     VideoRecurs   @relation(fields: [recursId], references: [id], onDelete: Restrict)
  @@id([projecteId, recursId])
  @@index([recursId])
}

/// Mitjà preparat per editar: vídeo, àudio o imatge
model VideoRecurs {
  id               String   @id @default(cuid())
  /// VIDEO | AUDIO | IMATGE
  tipus            String
  nom              String
  propietariId     String?
  propietari       User?           @relation("VideoRecursPropietari", fields: [propietariId], references: [id], onDelete: SetNull)
  espaiMunicipalId String?
  espaiMunicipal   EspaiMunicipal? @relation(fields: [espaiMunicipalId], references: [id], onDelete: Cascade)
  espaiParlamentId String?
  /// PRIVAT | ESPAI | ORGANITZACIO
  visibilitat      String   @default("PRIVAT")

  /// PLE_MUNICIPAL | PLE_PARLAMENT | DRIVE | PUJADA | YOUTUBE | GRAVACIO | BIBLIOTECA | DERIVAT
  origenTipus      String
  /// pleId | ParlamentSessioVideo.id | DriveNode.id | URL | recursId (DERIVAT) | clau de biblioteca
  origenRef        String?
  /// Interval descarregat de l'origen (temps del recurs = temps de l'origen)
  origenInici      Float?
  origenFi         Float?
  /// Títol i data del ple, youtubeId, driveVersionId, atribució/llicència, regidors...
  origenMeta       Json?
  pleId            String?
  ple              MunicipiPle?    @relation(fields: [pleId], references: [id], onDelete: SetNull)
  sessioVideoId    String?
  /// Deduplicació: sha1(origen + interval) o sha256 del fitxer pujat
  hashOrigen       String?

  /// PENDENT | DESCARREGANT | PREPARANT | LLEST | AMPLIANT | ERROR | CANCELLAT | ARXIVAT
  estat            String   @default("PENDENT")
  progres          Int      @default(0)
  fase             String?
  error            String?
  intents          Int      @default(0)

  durada           Float?
  amplada          Int?
  alcada           Int?
  fps              Float?
  teVideo          Boolean  @default(false)
  teAudio          Boolean  @default(false)
  /// Temps del recurs que correspon al segon 0 del fitxer (= origenInici o 0)
  fitxerOffset     Float    @default(0)
  /// S'incrementa quan canvien els fitxers (ampliar, reemplaçar): invalida exportacions
  fitxerRevisio    Int      @default(0)
  fontPath         String?   /// mezzanine (vídeo/àudio) o imatge normalitzada
  proxyPath        String?   /// 540p (escriptori)
  proxyMobilPath   String?   /// 360p (mòbil)
  spritePath       String?
  spriteMeta       Json?
  onaPath          String?
  posterPath       String?
  /// Canvis de pla (temps del recurs)
  plans            Json?
  /// Intervals amb veu [[a,b],...] (temps del recurs): ducking i imantació
  parla            Json?
  /// SegmentContext[] en temps del recurs (amb paraules i parlants) per als subtítols
  transcripcio     Json?
  mida             BigInt?
  usatAt           DateTime?

  projectes        VideoProjecteRecurs[]
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  @@index([propietariId, createdAt])
  @@index([espaiMunicipalId, createdAt])
  @@index([estat, updatedAt])
  @@index([origenTipus, origenRef])
  @@index([hashOrigen])
}

model VideoExport {
  id          String   @id @default(cuid())
  projecteId  String
  projecte    VideoProjecte @relation(fields: [projecteId], references: [id], onDelete: Cascade)
  autorId     String?
  autor       User?    @relation("VideoExportAutor", fields: [autorId], references: [id], onDelete: SetNull)
  format      String   /// "9:16" | "1:1" | "4:5" | "16:9"
  preset      String   /// cataleg PRESETS_EXPORT (p. ex. "instagram-reel")
  /// FINAL | PREVISUALITZACIO (360p, ultrafast, no es llista a la cua)
  tipus       String   @default("FINAL")
  estat       String   @default("PENDENT") /// PENDENT | RENDERITZANT | COMPLETAT | ERROR | CANCELLAT
  progres     Int      @default(0)
  fase        String?
  error       String?
  intents     Int      @default(0)
  edicioHash  String
  edicio      Json
  /// { [recursId]: fitxerRevisio } en el moment del render
  recursosRevisio Json
  path        String?
  srtPath     String?
  posterPath  String?
  capitols    Json?
  mida        Int?
  durada      Float?
  amplada     Int?
  alcada      Int?
  renderMs    Int?
  descarregues Int     @default(0)
  createdAt   DateTime @default(now())
  completatAt DateTime?
  @@index([projecteId, format])
  @@index([estat, createdAt])
}

model VideoMarca {
  id               String   @id @default(cuid())
  nom              String
  propietariId     String?
  espaiMunicipalId String?
  espaiMunicipal   EspaiMunicipal? @relation(fields: [espaiMunicipalId], references: [id], onDelete: Cascade)
  /// Visible a tota l'organització (altaveu.marca)
  global           Boolean  @default(false)
  /// MarcaV2 (lib/altaveu/edicio.ts): logo, colors, fonts, intro/outro, plantilla de subtítols
  dades            Json
  projectes        VideoProjecte[]
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([espaiMunicipalId])
}

model VideoPlantilla {
  id               String   @id @default(cuid())
  nom              String
  descripcio       String?
  propietariId     String?
  espaiMunicipalId String?
  espaiMunicipal   EspaiMunicipal? @relation(fields: [espaiMunicipalId], references: [id], onDelete: Cascade)
  global           Boolean  @default(false)
  formatPrincipal  String
  /// EdicioV2 amb clips «ranura» (sense recursId)
  edicio           Json
  posterPath       String?
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([espaiMunicipalId])
}
```

Relacions inverses noves:
- `User`: `videoProjectes`, `videoProjecteMembres`, `videoRecursos`, `videoExports`.
- `EspaiMunicipal`: `videoProjectes`, `videoRecursos`, `videoMarques`, `videoPlantilles`.
- `MunicipiPle`: `videoProjectes`, `videoRecursos`.
- Es treuen les relacions de `MunicipiClip`.

**Fitxers** (relatius a `DRIVE_ROOT_PATH`, fora del Drive d'usuari):

```
altaveu/recursos/<recursId>/{font.mp4|font.m4a|imatge.png, proxy.mp4, proxy-360.mp4, sprite.jpg, ona.json, poster.jpg}
altaveu/recursos/<recursId>/tmp/…
altaveu/projectes/<projecteId>/exports/<exportId>.{mp4,srt,jpg}
altaveu/projectes/<projecteId>/tmp/…   (ASS, sendcmd, fotogrames)
altaveu/pujades/<uploadId>/…            (sessions de pujada per trossos)
public/altaveu/luts/*.cube · public/altaveu/adhesius/*.png · public/altaveu/so/*.m4a (biblioteca lliure de drets)
```

**Quotes**: `ALTAVEU_MAX_GB_USUARI` (20) per a recursos sense àmbit i `ALTAVEU_MAX_GB_ESPAI` (50) per espai. Es manté `ALTAVEU_MIN_LLIURE_GB`. **Retenció**: es fa servir `usatAt` (darrera obertura d'un projecte que l'usa). Els fitxers d'un recurs sense ús durant `ALTAVEU_FONT_RETENCIO_DIES` es purguen (estat `ARXIVAT`, restaurable si l'origen és reproduïble). **Les pujades i les gravacions no es purguen** mentre algun projecte les referenciï.

---

## 5. Esquema `EdicioV2` (`lib/altaveu/edicio.ts`, Fase 0)

### 5.1 Principis

- **Temps de la línia de temps** (`inici`, `durada`, `t` dels fotogrames clau): segons de la sortida, amb 3 decimals. El projecte té un `fps` fix (25 o 30) i la UI encaixa els valors al fotograma.
- **Temps del recurs** (`entrada`, `sortida`, `tRecurs`): temps de l'**origen** (segons del ple per als trossos de ple). Fitxer = `tRecurs − recurs.fitxerOffset`.
- **Durada a la línia de temps** d'un clip de mitjà: `(sortida − entrada) / velocitat`.
- **Fotogrames clau**: temps **relatiu a l'inici del clip** (moure el clip els arrossega).
- **Posicions**: normalitzades 0-1 del quadre de sortida (centre). Mides tipogràfiques en px sobre el costat curt de 1080 (`escalaFormat`, com a la V1).
- **Multiformat** (model Premiere Rush): el projecte té un format principal i n'admet d'altres. L'encaix dels clips de la pista principal és per format. Les transformacions de les superposicions admeten una sobreescriptura per format.
- **Pista principal magnètica**: els clips són consecutius. `inici` es **deriva** (`normalitzaEdicio` el recalcula: suma de durades − durades de transició). Les altres pistes són lliures; dins d'una pista no hi pot haver solapaments.
- **Ordre de capes**: `pistes` en ordre de baix a dalt. La pista principal és sempre la primera visual. Text, rètols i subtítols es dibuixen per sobre de tot, en l'ordre de les pistes de text, amb els subtítols a dalt de tot.

### 5.2 Tipus

```ts
import type { FormatClip, EstilText, PlantillaSubtitolsId, BarraProgres, FontId } from "./base";
import type { EfecteId, TransicioId, AnimacioTextId, InterpolacioId, LutId, PresetExportId } from "./cataleg";

export type Segons = number;
export type ValorParam = number | string | boolean;

// ── Fotogrames clau ───────────────────────────────────────────────────────────
export type Interpolacio = "lineal" | "suau" | "entrada" | "sortida" | "constant"; // = InterpolacioId
export interface Keyframe {
  /** segons relatius a l'inici del clip a la línia de temps */
  t: Segons;
  v: number;
  /** interpolació cap al fotograma SEGÜENT */
  interp: Interpolacio;
}
/**
 * Propietats animables:
 *   transform:   "x" | "y" | "escala" | "rotacio" | "opacitat"
 *   àudio:       "volum" (dB)
 *   efectes:     `fx:${efecteInstanciaId}:${paramId}` (només paràmetres numèrics amb animable=true)
 *   màscares:    `mask:${mascaraId}:${"cx"|"cy"|"w"|"h"|"rotacio"}`
 */
export type PropAnimable = string;
export type Keyframes = Record<PropAnimable, Keyframe[]>; // cada llista ordenada per t, ≥ 1 element

// ── Geometria ─────────────────────────────────────────────────────────────────
export interface Transform {
  /** centre normalitzat a la sortida */
  x: number;                 // defecte 0.5
  y: number;                 // defecte 0.5
  /** multiplicador sobre la mida base (encaix o ajust) */
  escala: number;            // 0.05..8
  rotacio: number;           // graus
  opacitat: number;          // 0..1
  /** retall de la FONT en fraccions (abans d'encaixar) */
  retall: { dalt: number; baix: number; esquerra: number; dreta: number };
  mirallH: boolean;
  mirallV: boolean;
}

/** Encaix d'un clip de la pista principal en un format (= Enquadre V1) */
export interface Encaix {
  mode: "retall" | "encaixat" | "difuminat";
  cx: number; cy: number;    // centre del retall a la font (0-1)
  zoom: number;              // 1..3
  fons?: string;             // #rrggbb (encaixat)
}

/** Superposicions: com es dimensiona la base abans de la transformació */
export type Ajust = "contenir" | "cobrir" | "original";

export interface Mascara {
  id: string;
  forma: "rectangle" | "el·lipse";
  cx: number; cy: number; w: number; h: number; // normalitzats a la SORTIDA
  rotacio: number;
  /** px de sortida de vora suau */
  ploma: number;
  efecte: "difuminat" | "pixelat" | "negre" | "color";
  intensitat: number;        // sigma (difuminat) o mida del bloc (pixelat)
  color?: string;
  invertida: boolean;
}

export interface EfecteAplicat {
  /** id d'instància (clau per als fotogrames clau fx:…) */
  id: string;
  efecte: EfecteId;
  params: Record<string, ValorParam>;
  actiu: boolean;
}

// ── Clips ─────────────────────────────────────────────────────────────────────
interface ClipBase {
  id: string;
  /** inici a la línia de temps (derivat a la pista principal) */
  inici: Segons;
  nom?: string;
  /** clips enllaçats (vídeo + àudio separat): es mouen i es tallen junts */
  grupId?: string | null;
  /** Plantilles: espai buit que l'usuari omple («Rèplica», «Logo»...) */
  ranura?: string | null;
  keyframes?: Keyframes;
}

interface ClipMedia extends ClipBase {
  /** null només si `ranura` */
  recursId: string | null;
  entrada: Segons;           // temps del recurs
  sortida: Segons;
  velocitat: number;         // 0.25..4 (constant per clip; rampes: Fase 2)
}

export interface AudioDeClip {
  silenciat: boolean;
  volum: number;             // dB −60..+12 (animable: "volum")
  fosaEntrada: Segons;
  fosaSortida: Segons;
  /** rol per al ducking i el mesclador */
  rol: "veu" | "musica" | "efectes";
  /** filtres d'àudio del catàleg (highpass, veu clara, reducció de soroll a la Fase 2) */
  efectes: EfecteAplicat[];
}

export interface ClipVideo extends ClipMedia {
  tipus: "video";
  transform: Transform;
  transformPerFormat?: Partial<Record<FormatClip, Partial<Pick<Transform, "x" | "y" | "escala">>>>;
  /** pista principal */
  encaix?: Partial<Record<FormatClip, Encaix>>;
  /** superposicions */
  ajust?: Ajust;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
  audio: AudioDeClip;
  /** animacions d'entrada/sortida (superposicions; a la principal hi ha transicions) */
  animEntrada?: { id: AnimacioTextId; durada: Segons } | null;
  animSortida?: { id: AnimacioTextId; durada: Segons } | null;
}

export interface ClipImatge extends ClipBase {
  tipus: "imatge";
  recursId: string | null;
  durada: Segons;
  transform: Transform;
  transformPerFormat?: ClipVideo["transformPerFormat"];
  encaix?: Partial<Record<FormatClip, Encaix>>;
  ajust?: Ajust;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
  /** Ken Burns: s'expandeix a fotogrames clau d'escala/x/y en aplicar-lo (no és un tipus a part al render) */
  kenBurns?: { de: { x: number; y: number; escala: number }; a: { x: number; y: number; escala: number }; interp: Interpolacio } | null;
  animEntrada?: ClipVideo["animEntrada"];
  animSortida?: ClipVideo["animSortida"];
}

/** Congelar fotograma: un instant d'un vídeo mostrat com a imatge */
export interface ClipFotograma extends ClipBase {
  tipus: "fotograma";
  recursId: string;
  tRecurs: Segons;
  durada: Segons;
  transform: Transform;
  encaix?: Partial<Record<FormatClip, Encaix>>;
  efectes: EfecteAplicat[];
  mascares: Mascara[];
}

export interface ClipColor extends ClipBase {
  tipus: "color";
  durada: Segons;
  color: string;
  /** degradat opcional */
  color2?: string | null;
}

export interface ClipAudio extends ClipMedia {
  tipus: "audio";
  audio: AudioDeClip;
}

export interface ClipText extends ClipBase {
  tipus: "text";
  durada: Segons;
  text: string;                          // «\n» = salt explícit
  /** "ganxo" | "titol" | "cita" | "lliure" | "capitol" */
  funcio: "ganxo" | "titol" | "cita" | "lliure" | "capitol";
  estil: EstilText;
  /** fracció de l'amplada útil */
  ampladaMax: number;
  transform: Pick<Transform, "x" | "y" | "escala" | "rotacio" | "opacitat">;
  transformPerFormat?: ClipVideo["transformPerFormat"];
  animEntrada: { id: AnimacioTextId; durada: Segons } | null;
  animSortida: { id: AnimacioTextId; durada: Segons } | null;
  animContinua?: { id: "batec" | "flota" | null } | null;
}

export interface ClipRetol extends ClipBase {
  tipus: "retol";
  durada: Segons;
  regidorId?: string | null;             // o diputatCodi
  nom: string;
  linia2?: string;
  color: string;
  plantilla: "barra" | "targeta";
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
}

export interface ClipAdhesiu extends ClipBase {
  tipus: "adhesiu";
  durada: Segons;
  /** emoji (es renderitza amb el PNG de public/altaveu/adhesius) o recurs d'imatge */
  emoji?: string | null;
  recursId?: string | null;
  transform: Transform;
  animEntrada?: ClipVideo["animEntrada"];
  animSortida?: ClipVideo["animSortida"];
  animContinua?: ClipText["animContinua"];
}

export type ClipVisual = ClipVideo | ClipImatge | ClipFotograma | ClipColor;
export type ClipGrafic = ClipText | ClipRetol | ClipAdhesiu;
export type Clip = ClipVisual | ClipAudio | ClipGrafic;

// ── Pistes ────────────────────────────────────────────────────────────────────
interface PistaBase { id: string; nom: string; oculta?: boolean; bloquejada?: boolean; }
export interface PistaVideo extends PistaBase {
  tipus: "video";
  /** exactament una pista principal (magnètica) */
  principal: boolean;
  clips: ClipVisual[];
}
export interface PistaAudio extends PistaBase {
  tipus: "audio";
  rol: "veu" | "musica" | "efectes";
  volum: number;          // dB del bus de la pista
  silenciada?: boolean;
  solo?: boolean;
  clips: ClipAudio[];
}
export interface PistaGrafics extends PistaBase {
  tipus: "grafics";
  clips: ClipGrafic[];
}
export type Pista = PistaVideo | PistaAudio | PistaGrafics;

/** Transició entre dos clips consecutius de la pista principal */
export interface Transicio {
  id: string;
  /** clip de sortida; el d'entrada és el següent de la pista principal */
  clipA: string;
  clipB: string;
  tipus: TransicioId;
  /** segons; B comença `durada` abans que acabi A (solapament) */
  durada: Segons;
  params?: Record<string, ValorParam>;
}

// ── Subtítols ─────────────────────────────────────────────────────────────────
export interface LiniaSubtitolV2 {
  id: string;
  /** Si hi ha clipId: temps del RECURS d'aquell clip (segueix el clip si es mou o retalla).
   *  Si no: temps de la línia de temps. */
  clipId?: string | null;
  inici: Segons;
  fi: Segons;
  text: string;
  paraules?: Array<{ t: string; inici: Segons; fi: Segons }>;
  parlant?: string | null;
  manual?: boolean;
}
export interface SubtitolsV2 {
  activat: boolean;
  plantilla: PlantillaSubtitolsId;
  estil: EstilText;
  posicioY: Partial<Record<FormatClip, number>>;
  maxCaractersLinia: number;
  maxLinies: 1 | 2 | 3;
  paraulesPerGrup?: number;
  colorPerParlant?: Record<string, string>;
  linies: LiniaSubtitolV2[];
}

// ── Àudio global, ducking i marca ─────────────────────────────────────────────
export interface Ducking {
  activat: boolean;
  /** dB de reducció de la música quan hi ha veu */
  reduccio: number;          // −30..0 (defecte −14)
  atac: Segons;              // 0.15
  alliberament: Segons;      // 0.5
  /** ajustos manuals sobre la corba automàtica: [t, dB] (temps de línia de temps) */
  ajustos?: Array<{ t: Segons; db: number }>;
}
export interface AudioMaster {
  normalitzar: boolean;
  lufs: -14 | -16 | -23;
  limitador: boolean;
}
export interface Marcador {
  id: string;
  t: Segons;
  nom: string;
  color: string;
  /** «capitol» s'exporta com a capítol de l'MP4 i com a text per a YouTube */
  tipus: "nota" | "capitol";
}
export interface MarcaV2 {
  logoRecursId?: string | null;
  logoPosicio: Partial<Record<FormatClip, { x: number; y: number; escala: number }>>;
  logoOpacitat: number;
  colors: { primari: string; secundari: string; text: string; fons: string };
  fontTitols: FontId;
  fontText: FontId;
  plantillaSubtitols: PlantillaSubtitolsId;
  introRecursId?: string | null;
  outroRecursId?: string | null;
}

// ── Edició ───────────────────────────────────────────────────────────────────
export interface EdicioV2 {
  versio: 2;
  fps: 25 | 30;
  formatPrincipal: FormatClip;
  formats: FormatClip[];
  fons: string;                       // color del llenç
  pistes: Pista[];
  transicions: Transicio[];
  subtitols: SubtitolsV2;
  ducking: Ducking;
  audioMaster: AudioMaster;
  barraProgres: BarraProgres;
  marcadors: Marcador[];
  /** quins elements de la marca del projecte s'apliquen (el logo es renderitza com una capa més) */
  marca: { logo: boolean; intro: boolean; outro: boolean };
  publicacio?: { text: string; enllacAlMoment: boolean };
}
```

### 5.3 Funcions de la Fase 0 (purament de dades i testejables)

A `lib/altaveu/edicio.ts`:
- `edicioV2Schema` (zod 4) amb límits: ≤ 10 pistes de vídeo, ≤ 6 d'àudio, ≤ 6 de gràfics, ≤ 400 clips, ≤ 60 recursos diferents, ≤ 50 fotogrames clau per propietat, ≤ 3000 línies de subtítol, durada total ≤ `ALTAVEU_MAX_DURADA` (600 s), JSON ≤ 2 MB.
- `normalitzaEdicio(e)`: ordena, recalcula els `inici` de la pista principal, retalla solapaments, elimina transicions òrfenes o més llargues que `min(durA, durB)/2`, i expandeix `kenBurns` a fotogrames clau.
- `validaEdicio(e, recursos)`: comprova que `entrada/sortida` siguin dins de `[origenInici, origenFi]` del recurs (si no, error `{ cal: "ampliar", recursId, inici, fi }`, com a la V1), que no hi hagi recursos inexistents i que l'àmbit sigui coherent.
- `edicioPerDefecte(opcions)`: projecte buit, des de tros de ple (una pista principal amb un `ClipVideo`, subtítols generats, rètols automàtics i ganxo opcional) o des de plantilla (omple ranures).
- `migrarV1aV2(v1, recursId)`: per a esborranys locals antics. Cada tram es converteix en un `ClipVideo` de la pista principal amb `entrada/sortida = tram` (els temps del ple ja són temps del recurs). `enquadres` passa a `encaix` de cada clip. `retols` i `textos` passen a una pista de gràfics, amb temps convertits amb `pleASortida`. Les línies de subtítol s'assignen al clip que les conté (`clipId`). L'àudio passa a `AudioDeClip` del primer clip i a `audioMaster`.
- `recursosDe(e): string[]` (per a `VideoProjecteRecurs`).
- `clauRenderV2(e, format, recursosRevisio)`: serialització canònica de la part que afecta el render (es reaprofita `canonic`).

A `lib/altaveu/temps.ts`:
- `duradaClip(c)`, `fiClip(c)`, `duradaProjecte(e)`.
- `tRecursDe(clip, tLinia)` i `tLiniaDe(clip, tRecurs)`.
- `avaluaKeyframes(kfs, tRel, valorBase)` i `easing(interp, p)`. Les corbes són fixes, i les mateixes al GLSL i a les expressions d'ffmpeg: `suau` = smoothstep `p*p*(3-2p)`, `entrada` = `p*p`, `sortida` = `1-(1-p)^2`, `constant` = 0 fins a p = 1.
- `liniesALaLiniaDeTemps(e)`: projecta les línies amb `clipId` (s'amaguen si cauen fora d'`entrada/sortida` i s'escalen per la velocitat).
- `corbaDucking(e, recursos): Array<{ t, db }>`: a partir dels intervals `parla` dels recursos dels clips amb rol «veu» (i de les pistes de rol «veu»), aplica atac i alliberament i fusiona buits de menys de 0,4 s.

---

## 6. Catàleg d'efectes, transicions i animacions (`lib/altaveu/cataleg.ts`, Fase 0)

El catàleg és **només dades** (importable al client). Les implementacions són a dos mapes separats:
- `lib/altaveu/render/efectes-ffmpeg.ts` (B): `id → (params, ctx) => string` (cadena de filtre).
- `components/altaveu/motor/shaders/efectes.ts` (C): `id → { glsl, uniforms(params) }`.

El test `__tests__/altaveu-cataleg.test.ts` (Fase 0, en vermell fins que B i C l'omplin) verifica que **cada id té totes dues implementacions** i que cada paràmetre té rang i valor per defecte.

```ts
export interface ParamDef {
  id: string; nom: string;
  tipus: "numero" | "color" | "opcio" | "booleà" | "lut";
  min?: number; max?: number; pas?: number; defecte: ValorParam;
  opcions?: Array<{ id: string; nom: string }>;
  animable?: boolean;
  unitat?: "%" | "px" | "°" | "dB" | "K" | "s" | "×";
}
export interface EfecteDef {
  id: EfecteId; nom: string;
  categoria: "color" | "estil" | "desenfocament" | "geometria" | "temps" | "audio";
  aplicaA: Array<"video" | "imatge" | "fotograma" | "audio">;
  params: ParamDef[];
  /** cost relatiu al render (1 = barat): per al pressupost de rendiment */
  cost: 1 | 2 | 3 | 5;
  /** equivalència orientativa per a la UI de reserva (Canvas2D sense WebGL2) */
  cssReserva?: (p: Record<string, ValorParam>) => string;
  fase: "mvp" | "2";
}
```

### 6.1 Efectes de vídeo i imatge

| id | Nom | Paràmetres (rang, defecte) | ffmpeg (render) | Previsualització (GLSL WebGL2) | Fase |
|---|---|---|---|---|---|
| `ajustos` | Ajustos bàsics | brillantor −1..1 (0, anim), contrast 0..3 (1, anim), saturacio 0..3 (1, anim), gamma 0.1..3 (1) | `eq=brightness=B:contrast=C:saturation=S:gamma=G` | Shader que replica la fórmula d'`eq` sobre YUV: `Y'=(Y-0.5)*C+0.5+B`, crominància ×S, gamma sobre Y'. **No** CSS `brightness()` (multiplicatiu). | MVP |
| `temperatura` | Temperatura | kelvin 1000..40000 (6500), barreja 0..1 (1) | `colortemperature=temperature=K:mix=M` | Port de la taula de `vf_colortemperature.c` | MVP |
| `lut` | LUT | lut (opció: `calid`, `fred`, `cinema`, `noticiari`, `vintage`), intensitat 0..1 (1) | `split[a][b];[b]lut3d=file='…/luts/X.cube':interp=tetrahedral[l];[a][l]blend=all_mode=normal:all_opacity=I` | Textura 3D (33³) des del `.cube`, interpolació trilineal i barreja | MVP |
| `bn` | Blanc i negre | intensitat 0..1 (1) | `hue=s=1-I` | `mix(rgb, vec3(luma709), I)` | MVP |
| `sepia` | Sèpia | intensitat 0..1 (1) | `colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131` + barreja | Mateixa matriu | MVP |
| `desenfocament` | Desenfocament | sigma 0..40 (8, anim) | `gblur=sigma=S` (si S > 10: reduir ×4, `gblur=S/4`, escalar) | Gaussià separable en dues passades, amb la mateixa reducció | MVP |
| `vinyeta` | Vinyeta | angle 0..1.5 (π/5), x0, y0 | `vignette=angle=A:x0=w*X:y0=h*Y` | Port de la fórmula de `vf_vignette` (cos⁴ de la distància) | MVP |
| `nitidesa` | Nitidesa | quantitat 0..3 (1) | `unsharp=5:5:Q` | Màscara de desenfocament 5×5 | MVP |
| `soroll` | Gra de pel·lícula | quantitat 0..60 (12) | `noise=alls=Q:allf=t` | Soroll hash per fotograma (no idèntic píxel a píxel: s'accepta) | MVP |
| `rgbshift` | Desplaçament RGB (glitch) | px 0..30 (6, anim) | `rgbashift=rh=P:bh=-P` | Mostreig desplaçat per canal | MVP |
| `zoom-digital` | Zoom digital | (no és un efecte: es fa amb `escala` i `x/y` de la transformació i fotogrames clau) | — | — | MVP |
| `velocitat` | Velocitat | (és el camp `velocitat` del clip) | `setpts=PTS/V` + cadena `atempo` (0.5..2 per instància) | `video.playbackRate=V`, `preservesPitch=true` | MVP |
| `congela` | Congelar fotograma | (és el clip `fotograma`) | `-ss T -i font -frames:v 1` → `loop=loop=-1:size=1,trim=duration=D` | Vídeo aturat a T | MVP |
| `censura` | Difuminar o pixelar una zona | (és una `Mascara` amb fotogrames clau `mask:*`) | `split[o][c];[c]crop=w:h:x='X(t)':y='Y(t)',gblur=sigma=S\|pixelize=w=B:h=B[z];[o][z]overlay=x='X(t)':y='Y(t)'`; el·lipse: `alphamerge` amb una màscara generada un cop | Passada de màscara al shader | MVP |
| `estabilitza` | Estabilització | suavitat 1..60 (15), zoom 0..20 (5) | Feina `derivar`: `vidstabdetect` → `vidstabtransform`. Genera un recurs DERIVAT que substitueix el `recursId` del clip | El proxy del derivat | 2 |
| `corbes` | Corbes | punts RGB | `curves=` | LUT 1D | 2 |
| `croma` | Clau de color | color, similitud, suavitat | `chromakey` | Shader | 2 |

**Efectes d'àudio** (`aplicaA: ["audio"]`):

| id | ffmpeg | WebAudio | Fase |
|---|---|---|---|
| `passa-alts` | `highpass=f=F` | `BiquadFilterNode` highpass | MVP |
| `veu-clara` | `highpass=80,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=-20dB:ratio=3` | Biquad + `DynamicsCompressorNode` (aproximat) | MVP |
| `soroll` | `afftdn=nr=12` | — (només render; avís «s'aplica a l'exportació») | 2 |

### 6.2 Transicions (pista principal, `xfade` + `acrossfade`)

```ts
export interface TransicioDef {
  id: TransicioId; nom: string;
  xfade: string;              // nom de la transició d'xfade o "custom"
  expr?: string;              // expressió custom d'xfade (idèntica a la funció GLSL)
  duradaDefecte: number; duradaMin: number; duradaMax: number;
  audio: "acrossfade" | "tall";
  fase: "mvp" | "2";
}
```

| id | Nom | xfade | Notes |
|---|---|---|---|
| `fos` | Fos encadenat | `fade` | defecte 0,5 s |
| `fos-negre` | Fos a negre | `fadeblack` | |
| `fos-blanc` | Fos a blanc (flaix) | `fadewhite` | útil per marcar talls de context |
| `llisca-e`, `llisca-d`, `llisca-a`, `llisca-b` | Lliscament | `slideleft/right/up/down` | |
| `cortina-e`, `cortina-d`, `cortina-a`, `cortina-b` | Cortina (wipe) | `wipeleft/right/up/down` | |
| `zoom` | Zoom | `zoomin` | |
| `cercle` | Cercle | `circleopen` | |
| `dissol` | Dissolució | `dissolve` | |
| `desenfoca` | Desenfocament | `hblur` | |
| `pixelat` | Pixelat | `pixelize` | |
| `glitch` | Glitch | `custom` | `expr='st(0,floor(Y/24));st(1,floor(P*14));st(2,sin(ld(0)*12.9898+ld(1)*78.233)*43758.5453);st(2,ld(2)-floor(ld(2)));if(lt(ld(2),P),B,A)'`. El pseudoaleatori és un hash de franja i pas, idèntic al GLSL, així que la previsualització coincideix. Per al «sacseig» de color s'afegeix `rgbshift` animat als dos costats del tall. |

Els shaders de la previsualització són **ports directes de les fórmules de `vf_xfade.c`** (funció `transition(A, B, P, X, Y, W, H)`), no transicions de tercers.

**Superposicions**: no hi ha `xfade`; s'hi fan servir **animacions d'entrada i sortida** (la mateixa llista que per al text), implementades com a fotogrames clau implícits.

> A la Fase 0 cal verificar a la imatge de producció (`ffmpeg -h filter=xfade`, ffmpeg 6.1 Alpine) que hi ha totes aquestes transicions i els filtres `pixelize`, `colortemperature` i `rgbashift`. Les que faltin queden amb `fase: "2"`.

### 6.3 Animacions de text i elements (`AnimacioTextId`)

Definides com a **fotogrames clau relatius** (dades), perquè DOM, WebGL i ASS les avaluïn igual:

```ts
export interface AnimacioDef {
  id: AnimacioTextId; nom: string;
  /** p = 0..1 dins la durada de l'animació d'entrada (la sortida és la inversa) */
  pistes: Partial<Record<"opacitat" | "escala" | "dx" | "dy" | "rotacio" | "revela", Array<{ p: number; v: number; interp: Interpolacio }>>>;
  /** traducció a ASS: \fad, \t(\fscx\fscy), \move, revelat per caràcter amb \alpha + \t */
  ass: "fad" | "escala" | "move" | "revela" | "combinat";
}
```

Llista MVP: `fosa`, `puja`, `baixa`, `pop` (escala 0,6 → 1,08 → 1), `zoom`, `llisca-e`, `escriu` (revela caràcter a caràcter), `difumina-entra` (només WebGL i imatges; al text ASS fa servir `\blur`). Continues: `batec`, `flota`.

### 6.4 Altres llistes del catàleg

- `PRESETS_EXPORT`: `{ id, nom, xarxa, format, fps, crf | bitrateMax, audioKbps, lufs, maxDurada?, maxMida?, avisos[] }`. Presets: `instagram-reel` (9:16), `instagram-feed` (4:5), `tiktok` (9:16), `youtube-short` (9:16), `youtube` (16:9, CRF 18), `x` (16:9 o 1:1), `facebook`, `linkedin`, `bluesky`, `whatsapp-estat`, `telegram`, `web`. **Els límits de durada i mida de cada xarxa canvien sovint**: viuen en una constant única que es revisa a cada versió, i la UI només n'avisa (no bloqueja).
- `DISPOSICIONS` (pantalla dividida): `dalt-baix` (9:16), `esquerra-dreta` (16:9 i 1:1), `pip-cantonada` (4 posicions), `rèplica-alterna`. Cada disposició és una funció pura `(format) → Transform[]`, més el retall per a cada ranura. Aplicar-la crea o reposiciona dues pistes de vídeo.
- `LUTS`: id, nom, fitxer, miniatura.
- `ADHESIUS`: subconjunt curat d'emoji (Twemoji, CC-BY 4.0, amb atribució a `public/altaveu/adhesius/LICENSE`) i formes (fletxa, cercle, subratllat, «EN DIRECTE»). libass no pinta emoji en color: **sempre són capes d'imatge**.
- `SONS`: biblioteca petita lliure de drets (CC0) de música i efectes, carregada com a recursos `BIBLIOTECA` globals en el primer arrencament.
- `PLANTILLES_SISTEMA`: «Frase destacada», «Rèplica en pantalla dividida», «Compilat amb títols», «Votació», «Citació amb foto». Són EdicioV2 amb ranures.

---

## 7. Escena compartida (`lib/altaveu/escena.ts`, Fase 0)

```ts
export interface RecursMeta { id: string; tipus: "VIDEO" | "AUDIO" | "IMATGE"; amplada: number; alcada: number; fps: number | null; fitxerOffset: number; origenInici: number | null; origenFi: number | null; durada: number | null }

export interface CapaVisual {
  clipId: string; pistaId: string; z: number;
  font:
    | { tipus: "video"; recursId: string; tRecurs: number }
    | { tipus: "imatge"; recursId: string }
    | { tipus: "fotograma"; recursId: string; tRecurs: number }
    | { tipus: "color"; color: string; color2?: string | null }
    | { tipus: "adhesiu"; emoji: string };
  /** retall en píxels de la font */
  origen: Rect;
  /** destí en píxels de sortida (abans de la rotació) */
  desti: { cx: number; cy: number; w: number; h: number; rotacio: number };
  opacitat: number; mirallH: boolean; mirallV: boolean;
  fonsDifuminat?: { rect: Rect };        // encaix «difuminat»
  fonsColor?: string;                    // encaix «encaixat»
  efectes: Array<{ efecte: EfecteId; params: Record<string, ValorParam> }>; // amb fotogrames clau ja avaluats
  mascares: Array<Mascara>;              // ja avaluades
}
export type Principal =
  | { tipus: "buit" }
  | { tipus: "simple"; capa: CapaVisual }
  | { tipus: "transicio"; a: CapaVisual; b: CapaVisual; transicio: TransicioId; progres: number; params?: Record<string, ValorParam> };

export interface Escena {
  t: number; format: FormatClip; w: number; h: number; fons: string;
  principal: Principal;
  superposicions: CapaVisual[];          // ordenades per z
  logo: CapaVisual | null;
  grafics: Array<{ clip: ClipText | ClipRetol; estat: { opacitat: number; escala: number; dx: number; dy: number; rotacio: number; revela: number } }>;
  subtitol: { linia: LiniaSubtitolV2; paraulaActiva: number } | null;
  barra: { progres: number } | null;
}
export function avaluaEscena(e: EdicioV2, t: number, format: FormatClip, recursos: Map<string, RecursMeta>): Escena;

export interface EscenaAudio { clipId: string; recursId: string; tRecurs: number; guanyLineal: number; velocitat: number; rol: "veu" | "musica" | "efectes" }
export function avaluaAudio(e: EdicioV2, t: number, recursos: Map<string, RecursMeta>): EscenaAudio[];
```

El planificador del render (B) **no** avalua fotograma a fotograma. Fa servir les mateixes primitives (`geometriaBase`, `avaluaKeyframes`, `easing`) per generar expressions d'ffmpeg equivalents. Hi ha un test que mostreja `avaluaEscena` en 20 instants i el compara amb l'avaluació numèrica de les expressions generades (un avaluador mínim d'expressions ffmpeg als tests: `if`, `lt`, `between`, aritmètica).

---

## 8. Preparació de recursos (D)

Feina `preparar-recurs` (cua de §9.1). Una implementació per origen a `lib/altaveu/fonts/*.ts`, amb la interfície:

```ts
export interface FontRecursos<I> {
  origen: OrigenTipus;
  /** valida permisos i calcula hashOrigen; retorna un recurs reutilitzable si ja n'hi ha un que cobreix la petició */
  resol(ctx: ContextAltaveu, input: I): Promise<{ crear: Prisma.VideoRecursCreateInput } | { reutilitza: string; ampliar?: { inici: number; fi: number } }>;
  /** obté el fitxer d'entrada (URL HTTP amb capçaleres, camí local o fitxer pujat) */
  entrada(recurs: VideoRecurs, signal: AbortSignal): Promise<EntradaPreparacio>;
  /** transcripció i parlants en temps del recurs, si n'hi ha */
  transcripcio?(recurs: VideoRecurs): Promise<{ segments: SegmentContext[]; parla: Array<[number, number]> } | null>;
}
```

| Origen | Entrada | Particularitats |
|---|---|---|
| `PLE_MUNICIPAL` | yt-dlp `-J` + ffmpeg `-ss` (codi actual), interval amb `ALTAVEU_MARGE_SEGONS` | **Reutilització**: si ja hi ha un recurs LLEST del mateix ple que cobreix l'interval demanat, es fa servir; si se solapa, s'**amplia** (n'incrementa `fitxerRevisio`). Transcripció: `segmentsContext` + `MunicipiPleParaules` (codi actual), en temps del ple. `origenMeta`: títol i data del ple, youtubeId, regidors del consistori el dia del ple (per als rètols). |
| `PLE_PARLAMENT` | `ParlamentSessioVideo.fitxerPath` local (`fitxerEstat = COMPLETAT`), `ffmpeg -ss` local. Sense MP4 local: `urlHls` amb `-ss` (Fase 2) | Rètols de `ParlamentIntervencioVideo` (orador, grup, offsets); subtítols de `ParlamentTranscripcioIa` si n'hi ha |
| `DRIVE` | Camí físic del `DriveNode` (`resolvePhysicalPath`) **sense còpia de l'original** | Es desa `origenMeta.driveVersionId`. Tipus deduït del MIME. Comprovació `getNodeAccess` + `drive.exportar` |
| `PUJADA` | Sessió de pujada per trossos (reaprofita `writeStreamAtOffset`, `createExclusiveFile` i el patró `.uploads` de `lib/drive-upload-server.ts`) a `altaveu/pujades/<uploadId>` | Màxim `ALTAVEU_MAX_PUJADA_GB` (4). Tipus permesos: mp4, mov, m4v, webm, mkv, mp3, m4a, wav, ogg, flac, aac, jpg, png, webp, gif (primer fotograma), heic (via `sharp` si libheif hi és; si no, error clar). `hashOrigen = sha256` per deduplicar. |
| `GRAVACIO` | Igual que `PUJADA` (blob de `MediaRecorder`: `audio/webm;codecs=opus` o `audio/mp4` a Safari) | Rol «veu», mono, `parla` per VAD de l'ona |
| `YOUTUBE` | yt-dlp `-J` + ffmpeg `-ss` (com el ple), interval opcional, màxim 30 min | Requereix `altaveu.youtube`. `origenMeta` amb títol, canal i URL (atribució). Avís de drets a la UI. |
| `BIBLIOTECA` | Fitxer de `public/altaveu/so` o `adhesius` | Globals, `visibilitat: ORGANITZACIO`, sense quota |
| `DERIVAT` | Un altre recurs (estabilitzat; Fase 2) | |

**Normalització (mezzanine)**. Simplifica molt el graf de render:
- **Vídeo**: H.264 High, yuv420p, **CFR** (fps de la font arrodonit a 24/25/30, màxim 30), GOP d'1 s, rotació aplicada, SAR 1, ≤ 1080p al costat curt (≤ 1920 al llarg). L'HDR (HLG/PQ dels mòbils) es converteix a BT.709 amb `zscale=t=linear,tonemap=hable,zscale=t=bt709:m=bt709:r=tv`. Àudio AAC 48 kHz estèreo (mono → estèreo). Si no té àudio, es crea una pista muda (`anullsrc`), així el graf sempre té `[i:a]`.
- **Proxys**: 540p (GOP 0,5 s, CRF 27) i 360p (mòbil, GOP 0,5 s, CRF 30, `-profile:v main`).
- **Derivats**: sprite, ona (`calculaPics`), pòster i plans (codi actual). `parla`: transcripció si n'hi ha; si no, VAD per energia de l'ona (llindar adaptatiu i durada mínima de 250 ms).
- **Àudio**: `font.m4a` (AAC 48 kHz estèreo) + ona + `parla`.
- **Imatges**: `sharp` aplica l'orientació EXIF, converteix a sRGB i redueix a ≤ 4096 px al costat llarg (`imatge.png` amb alfa, o `.jpg` sense alfa); `proxy.webp` ≤ 1280 px.
- **Estats** (els de la V1): `PENDENT → DESCARREGANT → PREPARANT → LLEST`, més `AMPLIANT`, `ERROR`, `CANCELLAT` i `ARXIVAT`.

En acabar la preparació d'un recurs: per a cada projecte amb `exportarEnLlest` en què **tots** els recursos siguin LLEST, s'encuen les exportacions (substitueix `encuarExportacionsPendents`).

---

## 9. Render amb ffmpeg (B)

### 9.1 Cua (`lib/altaveu/cua.ts`)

Es trasllada el patró actual (BullMQ `altaveu` + cues en memòria + semàfors, `AbortController`, `recuperarAltaveu`, crons de neteja a `instrumentation-node.ts`) amb aquestes feines:

| Feina | Dades | Semàfor | Prioritat |
|---|---|---|---|
| `preparar-recurs` | `{ recursId, intent, ampliar? }` | `semPreparar` (2) | 3 |
| `renderitzar` | `{ exportId }` | `semRender` (1) | 2 (FINAL), 1 (PREVISUALITZACIO) |
| `fotograma` | `{ projecteId, revisio, format, t }` (síncrona amb límit de 10 s, fora de BullMQ, amb semàfor propi `semFotograma` = 1) | | |
| `derivar` (Fase 2) | `{ recursId, operacio }` | `semPreparar` | 3 |

Signatures congelades a la Fase 0 (amb implementació buida que llança `NotImplemented`):

```ts
export function encuarPreparacio(recursId: string, intent: number, ampliar?: { inici: number; fi: number } | null): Promise<void>;
export function encuarRender(exportId: string, intent: number): Promise<void>;
export function abortar(id: string): void;
export function posicionsCua(): Promise<Map<string, number>>;
export function startAltaveuWorker(): void;
```

`lib/altaveu/preparacio/index.ts` (D) exporta `processarRecurs(recursId, ampliar?)` i `lib/altaveu/render/feina.ts` (B) exporta `renderitzarExport(exportId)`. La cua només els importa.

### 9.2 Arquitectura del render

```
EdicioV2 + format + RecursMeta
   │  planificaRender()        lib/altaveu/render/planificador.ts   (pur)
   ▼
GrafRender { entrades[], segmentsPrincipal[], transicions[], capes[], audio[], ass, sendcmd[], durada, finestra? }
   │  construeixFiltre()       lib/altaveu/render/filtres.ts        (pur; usa efectes-ffmpeg.ts, transicions-ffmpeg.ts, expressions.ts)
   ▼
args d'ffmpeg + fitxers auxiliars (ASS, sendcmd)   →  feina.ts executa, progrés, SRT, pòster, capítols
```

- `expressions.ts`: `exprKeyframes(kfs, offsetT, base)` genera una expressió per trams; per exemple, `if(lt(t,a),v0,if(lt(t,b),v0+(v1-v0)*E((t-a)/(b-a)),v1))`, on `E` és la corba de §5.3 escrita com a expressió (`suau`: `st(9,P);ld(9)*ld(9)*(3-2*ld(9))`). Amb més de 24 fotogrames clau en una propietat, o en paràmetres que no admeten expressions, es genera un fitxer **`sendcmd`** amb un valor per fotograma (només dins de l'interval animat).
- **Pista principal**: per a cada clip, `trim`/`setpts` (o entrada amb `-ss/-t`), velocitat, encaix del format (geometria actual: `crop`/`scale`/`pad`/difuminat), efectes, màscares, transformació (si en té) i `fps=F,format=yuv420p,settb=AVTB,setsar=1`. Després es fa la cadena `xfade` (si hi ha transició) o `concat`. Àudio en paral·lel: `atrim`, `atempo`, `volume` (amb `eval=frame` si està animat), `afade`, i `acrossfade` o `concat`.
- **Superposicions**: cada clip es prepara en **yuva420p** dins d'una caixa fixa. Amb escala animada: `scale=w='…':h=-2:eval=frame` + `pad=MAXW:MAXH:(ow-iw)/2:(oh-ih)/2:color=black@0:eval=frame`, on MAXW és l'escala màxima dels fotogrames clau. Rotació: `rotate=a='…':c=none:ow=…:oh=…`. Opacitat: `colorchannelmixer@id=aa=O` (amb `sendcmd` si està animada). Les animacions d'entrada i sortida són fotogrames clau implícits. Després, `tpad=start_duration=INICI:color=black@0` + `setpts`, perquè el flux estigui sincronitzat des de 0 i l'`overlay` no hagi d'acumular fotogrames de la base, i `overlay=x='…':y='…':eval=frame:enable='between(t,INICI,FI)':eof_action=pass`.
- **Imatges i Ken Burns**: `-loop 1 -framerate F -t D -i imatge.png`. Primer `scale` a 2× la caixa de destí (evita la trepidació de `zoompan`) i després `scale/crop` amb `eval=frame` i expressions. **No** es fa servir `zoompan`: les seves coordenades enteres tremolen i no coincideixen amb el model de transformació.
- **Fotograma congelat**: `-ss T -i font.mp4 -frames:v 1`, `loop=loop=-1:size=1:start=0,trim=duration=D,setpts=N/F/TB`.
- **Àudio**: cada clip fa `atrim`/`atempo`/`volume`/`afade`/`adelay=INICI_ms:all=1`. Es fan busos per rol (`amix=normalize=0`). **Ducking**: `volume='CORBA(t)':eval=frame` sobre el bus de música, amb la corba de `corbaDucking`. Màster: `amix=inputs=3:normalize=0` → `loudnorm=I=LUFS:TP=-1.5:LRA=11` → `alimiter=limit=0.95` → `aresample=48000`.
- **Gràfics**: textos, rètols, subtítols i barra de progrés en un sol `ass=` al final (extensió de l'ASS actual: esdeveniments en temps de la línia de temps, animacions amb `\t`, `\move`, `\fad` i `\alpha` per caràcter). Els adhesius i el logo són capes d'imatge.
- **Finestra** (`finestra: { de, a }`): el planificador només inclou els clips actius a la finestra i ajusta `-ss` de cada entrada. Serveix per al **fotograma de comprovació** (`a = de + 1/fps`, sortida PNG) i, a la Fase 2, per al render per segments en paral·lel (talls a límits de clip de la pista principal sense transició, després `concat` amb `-c copy`).

### 9.3 Exemple: rèplica 9:16 (A, transició, B), PiP, titular amb Ken Burns, música amb ducking, subtítols

```bash
nice -n 10 ffmpeg -hide_banner -nostdin -loglevel error -y -progress pipe:1 \
  -ss 12.000 -t 8.500 -i rA/font.mp4 \                          # [0] principal A (ple, entrada 1832.0 − offset 1820.0)
  -ss 3.000  -t 6.000 -i rB/font.mp4 \                          # [1] principal B (un altre ple)
  -ss 40.000 -t 5.000 -i rC/font.mp4 \                          # [2] PiP: resposta
  -loop 1 -framerate 30 -t 4.000 -i rD/imatge.png \             # [3] titular de premsa
  -stream_loop -1 -t 14.000 -i rE/font.m4a \                    # [4] música
  -loop 1 -framerate 30 -t 14.000 -i logo/imatge.png \          # [5] logo de la marca
  -filter_complex "
[0:v]setpts=PTS-STARTPTS,crop=608:1080:656:0,scale=1080:1920:flags=lanczos,eq=contrast=1.08:saturation=1.15,fps=30,format=yuv420p,settb=AVTB,setsar=1[p0];
[1:v]setpts=PTS-STARTPTS,crop=608:1080:900:0,scale=1080:1920:flags=lanczos,fps=30,format=yuv420p,settb=AVTB,setsar=1[p1];
[p0][p1]xfade=transition=fadeblack:duration=0.500:offset=8.000[main];
[0:a]asetpts=PTS-STARTPTS,volume=0dB[a0];[1:a]asetpts=PTS-STARTPTS[a1];
[a0][a1]acrossfade=d=0.500:c1=tri:c2=tri[veuP];
[2:v]setpts=PTS-STARTPTS,scale=486:-2,format=yuva420p,
     colorchannelmixer@pip=aa=1,fade=t=in:st=0:d=0.300:alpha=1,
     tpad=start_duration=3.000:color=black@0[pip];
[main][pip]overlay=x='W*0.72-w/2':y='H*0.22-h/2':eval=frame:enable='between(t,3.000,8.000)':eof_action=pass[c1];
[3:v]scale=2160:-2,format=yuva420p,
     scale=w='trunc(1080*(1+0.15*if(lt(t,4),t/4,1))/2)*2':h=-2:eval=frame,
     crop=1080:1350:'(iw-1080)/2':'(ih-1350)/2',
     tpad=start_duration=8.500:color=black@0[img];
[c1][img]overlay=x=0:y=285:enable='between(t,8.500,12.500)':eof_action=pass[c2];
[5:v]scale=160:-2,format=yuva420p,colorchannelmixer=aa=0.9[logo];
[c2][logo]overlay=x=W-w-60:y=90[c3];
[c3]ass=filename='tmp/EXP.ass':fontsdir='/app/public/fonts/altaveu',format=yuv420p[vout];
[2:a]asetpts=PTS-STARTPTS,volume=-6dB,afade=t=in:d=0.3,adelay=3000:all=1[aPip];
[veuP][aPip]amix=inputs=2:normalize=0:duration=longest[veu];
[4:a]volume=-12dB,volume='if(between(t,0.35,8.2),0.2,if(between(t,8.2,8.7),0.2+0.8*(t-8.2)/0.5,1))':eval=frame,afade=t=out:st=12.5:d=1.5[mus];
[veu][mus]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.95,aresample=48000[aout]
" -map "[vout]" -map "[aout]" \
  -c:v libx264 -preset veryfast -crf 20 -profile:v high -level:v 4.1 -pix_fmt yuv420p -r 30 \
  -c:a aac -b:a 160k -ar 48000 -t 14.000 -movflags +faststart \
  -metadata title="…" -metadata comment="Ple 2026-09-24 · youtu.be/…?t=1832" tmp/EXP.mp4
```

Capítols: `-i tmp/EXP.ffmeta -map_metadata 2` (fitxer FFMETADATA amb blocs `[CHAPTER]` generats dels `marcadors` de tipus «capitol»).

### 9.4 Límits de rendiment (configurables per entorn)

| Límit | Valor | Motiu |
|---|---|---|
| `ALTAVEU_MAX_DURADA` | 600 s | CPU del NAS |
| Capes visuals simultànies (principal + superposicions + logo) | 6 | cada `overlay` 1080×1920 ≈ +15-25% de temps |
| Entrades d'ffmpeg per render | 40 | descriptors i memòria; més enllà, la Fase 2 fa render per segments |
| Pressupost de cost (suma de `cost` dels efectes actius × segons) | `ALTAVEU_MAX_COST` | evita renders de 30 min; la UI en mostra el temps estimat |
| Concurrència de render | 1 (`ALTAVEU_CONCURRENCIA_RENDER`) | |
| Temps màxim de render | 12 × durada + 60 s | mata processos penjats |
| Previsualització exacta | 360p, `ultrafast`, CRF 30, només format actiu | ~0,3× la durada |
| Fotograma de comprovació | ≤ 10 s, cua pròpia (1) | |

Estimació: 60 s 9:16 amb 2 capes i subtítols ≈ 60-120 s en 4 nuclis amb `veryfast`. Es mesura amb `renderMs` i s'ajusta el temps estimat (mitjana mòbil per segon de sortida i cost).

---

## 10. Previsualització al navegador (C)

### 10.1 Motor (`components/altaveu/motor/**`)

| Peça | Responsabilitat |
|---|---|
| `Rellotge` | Rellotge mestre: `AudioContext.currentTime` quan es reprodueix (així àudio i vídeo comparteixen base), `performance.now()` si no hi ha àudio. Estats: play, pausa, *scrub* i bucle. |
| `GestorMedia` | Grup de `HTMLVideoElement` (escriptori 6, mòbil 3) assignats per clip. Precàrrega dels clips que comencen d'aquí a ≤ 3 s (el proper clip de la principal ja és en un element en pausa i posicionat: canvi sense salt). `ImageBitmap` per a imatges i adhesius. Allibera recursos fora de ±10 s. |
| `Sincronitzador` | En cada rAF, per a cada capa de vídeo activa: si `|video.currentTime − tFitxer| > 1,5 fotogrames`, corregeix (`playbackRate ± 5%` si < 0,3 s; *seek* si és més). En pausa o *scrub*: *seek* + `requestVideoFrameCallback` per pintar quan el fotograma sigui a punt. |
| `Compositor` (WebGL2) | Rep `avaluaEscena(...)` i pinta: textura per capa (`texImage2D(video)`), quad transformat (matriu de `desti`, rotació, mirall), retall com a UV, cadena d'efectes amb *ping-pong* en framebuffers (shaders de §6.1), màscares, transició de la principal (shaders `xfade`), fons difuminat (reducció ×4 + gaussià), alfa. Resolució del llenç = mida a pantalla × `min(devicePixelRatio, 1.5)`. |
| `CapaGrafics` (DOM) | Textos, rètols, subtítols i barra: el component `capes.tsx` actual, generalitzat a l'estat d'animació de l'escena. Mateixos TTF i `factorAss`, `white-space: pre`. Ja s'ha validat contra libass. |
| `MotorAudio` | WebAudio: `MediaElementAudioSourceNode` per element → `GainNode` per clip (volum + fotogrames clau amb `setValueCurveAtTime`) → bus per rol (la música amb la corba de ducking) → màster (`DynamicsCompressorNode` com a limitador aproximat). Els clips d'àudio purs fan servir `<audio>`, i els curts (< 15 s, efectes) `AudioBuffer`. A iOS < 17 (problemes coneguts amb `MediaElementSource` de vídeo): reserva amb `element.volume` i sense ducking a la previsualització, amb avís. |
| `Reserva2D` | Sense WebGL2: Canvas 2D amb `ctx.filter` (`cssReserva` del catàleg), transicions de fos i lliscament, i la resta com a tall. Insígnia «Previsualització aproximada». |

**WebCodecs**: no a l'MVP. A la Fase 3 es pot fer servir per al *scrub* exacte per fotograma i la reproducció enrere, descodificant el proxy amb `mp4box.js` + `VideoDecoder`. No cal canviar la CSP (`worker-src blob:` ja hi és).

### 10.2 Mòbil

- Es fa servir el proxy 360p. Màxim **2 descodificadors de vídeo simultanis** reproduint. Si hi ha més capes de vídeo actives, les addicionals es mostren com el fotograma de l'sprite més proper (actualitzat a 2 fps) mentre es reprodueix, i exactes en pausa. Insígnia «capes simplificades».
- Shaders amb `mediump` on es pugui; els efectes cars (`desenfocament` > 10, `lut` amb barreja) es pinten a mitja resolució.
- Pausa automàtica en `visibilitychange`. Alliberament agressiu d'elements.

### 10.3 Com es garanteix que coincideixi amb el render

1. **Una sola avaluació** (`avaluaEscena` i `temps.ts`) per a la geometria, els fotogrames clau i les corbes.
2. **Ports de fórmules**: els shaders d'efectes i transicions són ports de `vf_eq`, `vf_vignette`, `vf_colortemperature` i `vf_xfade`. Les LUTs són els mateixos `.cube`.
3. **Mateixos TTF i la mateixa partició de línies** per al text (com a la V1).
4. **Ducking i volums deterministes** (corbes, no compressors).
5. **Test de cobertura del catàleg**, més un **test d'or** (Fase 2, Playwright): per a cada efecte i transició es compara un PNG de `ffmpeg` (fotograma de comprovació) amb el `canvas.toDataURL` del compositor. Llindar: PSNR > 30 dB.
6. **A la UI**: «Fotograma de comprovació» (render real del fotograma al capçal, al costat de la previsualització, amb lliscador de comparació) i «Previsualització exacta» (render 360p del projecte sencer, reproduïble a l'editor).

---

## 11. UX de l'editor pro (C; el panell de mitjans és de D)

### 11.1 Escriptori (≥ 1024 px)

```
┌ Barra superior: ← Projectes · títol · desat · desfés/refés · formats (9:16 1:1 4:5 16:9) · Comparteix · Exporta ▾ ┐
├ Mitjans (320 px, plegable) ┬ Visor (canvas + capa de gràfics; guies de zones segures) ┬ Inspector (348 px)        ┤
│ Projecte · Biblioteca ·    │                                                         │ pestanyes segons selecció: │
│ Plens · Parlament · Drive ·│  transport: JKL, fotograma a fotograma, bucle, 1×,      │ Transformació ◆ · Efectes  │
│ Pujar · YouTube · Gravar · │  comprovació, previsualització exacta                   │ · Àudio ◆ · Velocitat ·    │
│ Música/SFX · Text ·        │                                                         │ Màscares ◆ · Text · Anim.  │
│ Adhesius · Transicions ·   │                                                         │ · Subtítols · Projecte     │
│ Efectes · Plantilles       │                                                         │                            │
├────────────────────────────┴─────────────────────────────────────────────────────────┴────────────────────────────┤
│ Eines: Selecció (V) · Talla (B) · Ripple (pista principal, sempre) · Roll (N) · Slip (Y) · Slide (U, F2) ·        │
│ Imantació (S) · Enllaç (Ctrl+L) · Divideix (Ctrl+K / S a la V1) · Afegeix marcador (M) · zoom                     │
│ ─ Capçaleres de pista (nom, ull, cadenat, mut/solo, alçada) ─┬─ Línia de temps                                    │
│   T1 Text / Rètols                                            │ [ganxo]       [rètol]                              │
│   V3 Superposició                                             │        [PiP rèplica ◆──◆]                          │
│   V2 Superposició                                             │   [logo ...........................]               │
│   V1 Principal (magnètica)                                    │ [clip A ▣▣▣▣]⋈[clip B ▣▣▣][imatge KB]               │
│   Subtítols                                                   │ [línia][línia][línia]                               │
│   A1 Veu en off                                               │      [gravació ∿∿∿]                                 │
│   A2 Música (ducking ▾)                                       │ [música ∿∿∿∿∿∿∿∿ (corba de ducking visible)]        │
│   A3 Efectes                                                  │          [swoosh]                                   │
└───────────────────────────────────────────────────────────────┴────────────────────────────────────────────────────┘
```

Interaccions:

- **Arrossegar des de Mitjans**: un recurs arrossegat a la línia de temps crea un clip. Si es deixa a V1, s'insereix al punt de tall més proper (ripple). Si es deixa a una pista lliure, queda a la posició; si cau sobre una zona buida per sobre de l'última pista, se'n crea una de nova. Tipus MIME del drag: `application/x-altaveu-recurs` (`{ recursId, tipus, entrada?, sortida? }`). Des de la pestanya Plens, arrossegar un **torn** de la transcripció crea el recurs (si no existeix) i el clip amb `entrada/sortida` del torn ± 0,15 s.
- **Retallar**: vores del clip. A V1 sempre ripple; a la resta, un retall lliure limitat pel veí. **Roll**: arrossegar el tall entre dos clips (amb N, o amb Alt sobre el tall). **Slip**: Y + arrossegar el contingut (canvia entrada i sortida sense moure el clip; es mostren els dos fotogrames de referència al visor). **Slide**: Fase 2. **Ripple delete**: Supr a V1, i Maj+Supr deixa forat a les pistes lliures.
- **Reordenar a V1**: arrossegar un clip el treu i el reinsereix (avís de manipulació si se'n canvia l'ordre cronològic d'origen; vegeu §15).
- **Transicions**: arrossegar de la galeria al tall (es ressalta el tall de destí); doble clic per canviar la durada; tirador de durada sobre el símbol ⋈.
- **Galeria d'efectes**: graella de miniatures que apliquen el shader al fotograma actual en un llenç fora de pantalla (128 px). En passar-hi el ratolí, es veu temporalment al visor. Clic per aplicar al clip seleccionat. Els paràmetres es mostren a l'Inspector, amb lliscadors que ensenyen el valor i la unitat.
- **Fotogrames clau**: cada propietat animable té un ◆ a l'Inspector. Clicar-lo activa l'animació i hi crea un fotograma al capçal. Amb l'animació activa, qualsevol canvi a la propietat crea o actualitza el fotograma al capçal (auto-key, model CapCut). Hi ha fletxes ◀ ▶ per saltar entre fotogrames clau i un menú d'interpolació. A la línia de temps, Alt+clic al clip desplega els **carrils de fotogrames clau** (un per propietat animada) amb diamants arrossegables.
- **Manipulació al visor**: el clip seleccionat mostra una caixa amb nanses (escala, rotació a la nansa superior, retall amb Ctrl). Imantació al centre i a les zones segures. Doble clic a un text per editar-lo en línia.
- **Pantalla dividida**: amb dos clips seleccionats, «Disposició ▸ Dalt/Baix», que aplica `DISPOSICIONS`. Per a la rèplica també hi ha l'acció «Rèplica» al menú d'un torn del ple (§11.4).
- **Imatges**: en inserir-ne una a V1, durada de 4 s i Ken Burns suau per defecte (desactivable). A les superposicions, ajust «contenir» al 60%.
- **Veu en off**: botó ● a la capçalera d'una pista d'àudio de rol veu (o a la pestanya Gravar). Es demana el micròfon (`getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })`), hi ha un compte enrere de 3 s, la línia de temps es reprodueix **sense so** (opció «escolta amb auriculars») i es mostra l'ona en directe (AnalyserNode). En aturar, es crea un clip provisional (blob local, reproduïble a l'instant) i es puja en segon pla per trossos com a recurs `GRAVACIO`; quan el recurs és LLEST, se substitueix el `recursId`. Les gravacions es poden reprendre. Si no hi ha permís de micròfon, es mostra un missatge clar. (No cal canviar `Permissions-Policy`: avui no se n'envia.)
- **Àudio**: corbes de volum dibuixades sobre l'ona (Alt+clic hi afegeix un punt), mut/solo per pista i un mesclador senzill (3 busos + màster). A la pista de música, «Ducking: −14 dB ▾» es mostra com a corba ombrejada; l'usuari hi pot arrossegar ajustos.
- **Marcadors**: M al capçal. Panell de marcadors i capítols. «Copia els capítols per a YouTube».
- **Plantilles**: «Desa com a plantilla» converteix els clips seleccionats en ranures. «Nou des de plantilla» mostra les ranures buides amb un botó «Omple» que obre Mitjans filtrat.
- **Marca**: a la pestanya Projecte de l'Inspector, selector de marca i caselles logo/intro/outro. Aplicar intro i outro insereix clips a l'inici i al final de V1 (marcats amb el cadenat de marca).
- Es conserven totes les dreceres de la V1 (`useDreceres`) i se n'afegeixen: V/B/N/Y/U, Ctrl+K dividir al capçal, Q i W (retalla fins al capçal per l'esquerra o la dreta, ripple), Alt+↑/↓ mou el clip de pista, Ctrl+D duplica, Ctrl+G agrupa o enllaça, M marcador, K (amb un altre modificador, per no xocar amb JKL) per al fotograma clau.

### 11.2 Mòbil (< 1024 px)

Model CapCut, sobre la disposició actual (visor a dalt, línia de temps al mig, barra inferior):

- **Línia de temps**: es veu V1 (miniatures) i, per sobre, un carril compacte de «capes» amb fitxes de color per a les superposicions, textos i àudios (toc per seleccionar-ne una; pressió llarga per arrossegar-la en el temps). Capçal fix al centre, pinça per fer zoom, botó «+» al final de V1 (obre el full de Mitjans).
- **Barra inferior contextual**:
  - Sense selecció: Mitjans · Àudio · Text · Adhesius · Efectes · Superposició · Format · Subtítols.
  - Amb un clip seleccionat: Divideix · Velocitat · Volum · Efectes · Animació · Ajustos · Màscara · Reemplaça · Duplica · Elimina · ◆.
- **◆ al capçal**: un botó flotant sobre el visor afegeix o treu un fotograma clau de **totes** les propietats que canviïn al capçal. Gestos de dos dits al visor per moure, escalar i rotar.
- **Reordenar V1**: pressió llarga fa que els clips es redueixin a fitxes, i s'arrosseguen.
- **Gravar veu**: botó de micròfon a «Àudio», amb el mateix flux que a l'escriptori.
- **Efectes**: full inferior amb graella de miniatures (renderitzades amb el shader al fotograma actual) i lliscadors de paràmetres.
- **Previsualització exacta i fotograma de comprovació**: al menú ⋯.

### 11.3 Llista de projectes i biblioteca

- La llista de projectes (A) reaprofita la `ClipFila` actual, amb pòster, insígnia d'àmbit i estat agregat de preparació («2 de 3 mitjans llestos»).
- La cua d'exportacions (A) reaprofita `AltaveuCua` (sondeig cada 3 s amb feines actives).
- La biblioteca (D) té una graella amb sprite al passar-hi el ratolí, filtres per tipus, origen i ús, i una acció «Nou projecte amb aquests».

### 11.4 Entrades des d'altres seccions (D)

- **Plens municipals** (`components/municipi/plens/PleVisor.tsx`):
  - «Genera clip per a xarxes» obre el modal ràpid (adaptat a V2: crea el recurs + projecte amb la plantilla per defecte de la marca de l'espai + exportació automàtica).
  - «Envia a Altaveu» crea un projecte amb valors per defecte.
  - Amb selecció múltiple: «Envia N torns» (un projecte per torn o un de sol amb N clips a V1).
  - **Nou**: «Rèplica en pantalla dividida» quan hi ha dos torns seleccionats.
  - **Nou**: «Afegeix al projecte…» (afegeix el torn com a clip al final de V1 d'un projecte existent del mateix espai).
- **Plens del Parlament** (`components/parlament/ple-visor/PanellIntervencions.tsx` i `PanellTranscripcio.tsx`): el mateix menú contextual (component `MenuContextual` mogut a `components/altaveu/rapid/`). Només està actiu si el vídeo té `fitxerEstat = COMPLETAT` (MVP).
- **Drive** (menú d'accions d'un fitxer de vídeo, àudio o imatge): «Obre a Altaveu» (nou projecte) i «Afegeix als mitjans d'Altaveu».
- **YouTube**: enganxar un enllaç a la pestanya YouTube (o a «Nou projecte»). Es pot triar l'interval amb la previsualització de l'iframe `youtube-nocookie`, com al modal ràpid actual.

---

## 12. API (`/api/altaveu/**`)

Totes les rutes amb `requireAltaveuApi` / `requireProjecte` / `requireRecurs`, zod, `export const dynamic = "force-dynamic"` i validació d'`id` amb regex (`ID_RE`). Els temps són en segons. Els DTO són a `lib/altaveu/api.ts` (Fase 0).

| Mètode | Ruta | Nivell | Cos / Resposta | Propietari |
|---|---|---|---|---|
| GET | `/projectes?ambit=meus\|compartits\|organitzacio\|mun:<slug>&estat=&origen=&q=&cursor=&limit=` | VIEW | `{ projectes: ProjecteResum[], seguent, actius }` | A |
| POST | `/projectes` | EDIT | `{ titol?, espaiSlug?, visibilitat?, plantillaId?, marcaId?, formatPrincipal?, des?: { recursos: string[] } \| { pleMunicipal: { slug, pleId, inici, fi, origen: { tipus, ref? }, regidorId? }, ganxo?, plantillaSubtitols? } \| { torns: {...}[], mode }, exportar?: Array<{ format, preset }> }` → `201 { projecte: ProjecteDetall }`. Crea els recursos necessaris i els encua. | A (D aporta `lib/altaveu/fonts/*` per crear els recursos) |
| GET | `/projectes/[id]` | VIEW | `ProjecteDetall = ProjecteResum & { edicio, revisio, recursos: RecursDetall[], marca, permisos: { editar, eliminar, compartir }, context: { regidors, diputats } }` | A |
| PATCH | `/projectes/[id]` | EDIT | `{ revisio, titol?, edicio?, visibilitat?, marcaId? }` → `{ revisio, duradaSegons, exportsDesactualitzats }` · `409` conflicte · `422` `{ cal: "ampliar", recursId, inici, fi }` · `422` `AMBIT_INCOMPATIBLE` | A |
| DELETE | `/projectes/[id]` | propietari / `altaveu.eliminar` | `204` | A |
| POST | `/projectes/[id]/accions` | EDIT | `duplicar` · `arxivar` · `restaurar` · `regenerar-subtitols { conservarManuals }` · `desar-plantilla { nom, global? }` · `transferir { userId }` | A |
| GET/PUT | `/projectes/[id]/membres` | propietari | `{ membres: [{ userId, rol }] }` · `GET /projectes/[id]/membres/candidats?q=` | A |
| POST | `/projectes/[id]/exportacions` | EDIT | `{ revisio, sortides: Array<{ format, preset }> }` → `202 { exportacions: ExportResum[] }` (si no tot és LLEST, queda a `exportarEnLlest`) | B |
| GET | `/projectes/[id]/exportacions` | VIEW | `{ exportacions }` | B |
| POST | `/projectes/[id]/previsualitzacio` | EDIT | `{ revisio, format }` → `202 { exportacio }` (tipus PREVISUALITZACIO; substitueix l'anterior) | B |
| POST | `/projectes/[id]/fotograma` | VIEW | `{ revisio, format, t }` → `image/png` (≤ 10 s, 429 si està ocupat) | B |
| GET | `/exportacions?estat=&ambit=` | VIEW | Cua global de l'usuari (accés per projecte) | B |
| DELETE | `/exportacions/[id]` | autor / eliminar | `204` | B |
| GET/HEAD | `/exportacions/[id]/fitxer[?descarrega=1]` · `/srt[?format=vtt]` · `/poster` · `/capitols` | VIEW | Range (`serveFile`) | B |
| GET | `/recursos?ambit=&tipus=&origen=&q=&cursor=` | VIEW | `{ recursos: RecursResum[], seguent }` | D |
| POST | `/recursos` | EDIT | `{ origen: { tipus: "PLE_MUNICIPAL", slug, pleId, inici, fi } \| { tipus: "PLE_PARLAMENT", slug, videoId, inici, fi } \| { tipus: "DRIVE", nodeId } \| { tipus: "YOUTUBE", url, inici?, fi? } \| { tipus: "BIBLIOTECA", clau }, espaiSlug?, projecteId? }` → `201 { recurs }` o `200 { recurs, reutilitzat: true }` | D |
| POST | `/recursos/pujades` | EDIT | `{ nom, mida, mime, sha256?, rol?: "GRAVACIO", espaiSlug? }` → `{ uploadId, midaTros }` | D |
| PUT | `/recursos/pujades/[uploadId]?offset=` | EDIT | tros binari → `{ rebut }` | D |
| POST | `/recursos/pujades/[uploadId]/completa` | EDIT | → `201 { recurs }` | D |
| DELETE | `/recursos/pujades/[uploadId]` | EDIT | avorta | D |
| GET/PATCH/DELETE | `/recursos/[id]` | VIEW / EDIT / propietari | `{ recurs: RecursDetall }` · `{ nom?, visibilitat? }` · `409` si és en ús (`VideoProjecteRecurs`) | D |
| POST | `/recursos/[id]/accions` | EDIT | `reintentar` · `cancellar` · `ampliar { inici, fi }` · `restaurar` · `transcriure` (Fase 2) · `derivar { operacio }` (Fase 2) | D |
| GET/HEAD | `/recursos/[id]/media/[tipus]` | VIEW (directe o via projecte: `?projecte=<id>`) | `proxy`, `proxy-360`, `font`, `imatge`, `proxy-imatge`, `sprite`, `ona`, `poster`, `transcripcio` | D |
| GET | `/fonts/plens?slug=&q=` · `/fonts/parlament?q=` · `/fonts/drive?q=` | VIEW | Cercadors per a les pestanyes de Mitjans (reutilitzen les consultes existents, filtrades per accés) | D |
| GET | `/cataleg` | VIEW | `{ efectes, transicions, animacions, presets, disposicions, luts, adhesius, fonts, plantillesSubtitols }` (dades de `cataleg.ts` + URLs) | A |
| GET/POST | `/marques` · PATCH/DELETE `/marques/[id]` | VIEW / `altaveu.marca` (global) o municipal `altaveu.marca` | `MarcaV2` | A |
| GET/POST | `/plantilles` · GET/PATCH/DELETE `/plantilles/[id]` | VIEW / EDIT | | A |
| GET | `/estat` | VIEW | `{ actius, perEstat, quota: { usatGb, maxGb } }` | A |

Canvis a rutes existents:
- Les crides de `PleVisor` passen de `/api/municipi/[slug]/altaveu/clips(/lot)` a `POST /api/altaveu/projectes`.
- Es conserva `GET /api/municipi/[slug]/plens/[id]/paraules` (si existeix) o s'afegeix per al modal.

---

## 13. Pla d'implementació en paral·lel

### 13.1 Fase 0: contracte (un sol agent, bloquejant; recomanat que sigui l'agent A)

Lliurables, que es fusionen **abans** que comencin B, C i D:

1. `prisma/schema.prisma` (models de §4, relacions inverses i eliminació de `MunicipiClip*`) + migració reescrita `prisma/migrations/20261110120000_altaveu_clips/migration.sql` + `prisma generate`.
2. Moviment de `lib/altaveu.ts` → `lib/altaveu/base.ts` (sense els tipus V1 d'edició i d'API), actualitzant-ne els imports.
3. `lib/altaveu/edicio.ts` (tipus, zod, `normalitzaEdicio`, `validaEdicio`, `edicioPerDefecte`, `migrarV1aV2`, `recursosDe`, `clauRenderV2`).
4. `lib/altaveu/temps.ts`, `lib/altaveu/escena.ts` (completes i amb tests).
5. `lib/altaveu/cataleg.ts` (totes les dades de §6; sense implementacions).
6. `lib/altaveu/api.ts` (DTO: `ProjecteResum`, `ProjecteDetall`, `RecursResum`, `RecursDetall`, `ExportResum`, cossos de §12).
7. `lib/altaveu/acces.ts` (§3.5 complet; és petit i el necessiten A, B i D).
8. `lib/altaveu/cua.ts` amb les **signatures** de §9.1 (implementació mínima en memòria que crida `processarRecurs` / `renderitzarExport` importats de mòduls *stub*: `lib/altaveu/preparacio/index.ts` i `lib/altaveu/render/feina.ts`, que llancen `NotImplemented`).
9. *Fixtures*: `__fixtures__/altaveu/projecte-replica.json` (EdicioV2 vàlida amb totes les funcions), `recursos.json` (RecursMeta) i un vídeo sintètic de proves (generat als tests amb `lavfi testsrc2` i `sine`).
10. Tests: `__tests__/altaveu-edicio.test.ts`, `altaveu-temps.test.ts`, `altaveu-escena.test.ts` i `altaveu-cataleg.test.ts` (en vermell per a les implementacions, marcat `todo` fins a la integració).

**Regla**: després de la Fase 0, els fitxers 3-6 només els modifica qui coordina, amb un canvi petit i anunciat. Si un agent necessita un camp nou, el demana. Els agents poden ampliar els tipus amb camps **opcionals** al seu propi mòdul, però no al contracte.

### 13.2 Paquets paral·lels

#### A: Secció global, projectes, accés, permisos i navegació

Fitxers propis:
- `lib/altaveu/db.ts`
- `app/api/altaveu/projectes/route.ts`, `app/api/altaveu/projectes/[id]/route.ts`, `…/[id]/accions/route.ts`, `…/[id]/membres/**`
- `app/api/altaveu/cataleg/route.ts`, `app/api/altaveu/marques/**`, `app/api/altaveu/plantilles/**`, `app/api/altaveu/estat/route.ts`
- `app/(app)/altaveu/layout.tsx`, `app/(app)/altaveu/page.tsx`, `app/(app)/altaveu/exportacions/page.tsx`, `app/(app)/altaveu/marca/page.tsx`
- `app/(app)/municipi/[slug]/altaveu/[[...ruta]]/page.tsx` (muntatge acotat; s'esborren les rutes V1 d'aquesta carpeta)
- `components/altaveu/AltaveuApp.tsx` (enrutador intern i context d'àmbit; `rutaAltaveu`), `components/altaveu/projectes/**`, `components/altaveu/exportacions/**` (port de `AltaveuCua`, `ClipFila`, `ClipEstatBadge`, `estats.ts`, `compartir.ts`), `components/altaveu/marca/**`, `components/altaveu/useAltaveu.ts` (hooks de projectes i exportacions)
- `lib/permissions-catalog.ts`, `lib/municipi-permissions.ts`, `middleware.ts` (prefixos), `components/ui/SideNav.tsx`, `BottomNav.tsx`, `BottomNavReduida.tsx`, `app/(app)/layout.tsx` (mòdul visible), `components/municipi/MunicipiTabs.tsx` (enllaç de la pestanya)
- Eliminació final: `app/api/municipi/[slug]/altaveu/**`, `lib/altaveu-db.ts`, `components/municipi/altaveu/{AltaveuCua,AltaveuBiblioteca,AltaveuSubTabs,ClipFila,…}`
- Tests: `__tests__/altaveu-acces.test.ts` (matriu de casos: membre/no membre, `municipiOnly`, visibilitats, no-barreja, compartir amb no-membre), `__tests__/altaveu-api-projectes.test.ts`

Depèn de: la Fase 0. Per a `POST /projectes` amb `pleMunicipal`, crida `crearRecurs()` de D (signatura a `lib/altaveu/fonts/index.ts`, *stub* a la Fase 0).

#### B: Cua, render ffmpeg multipista, efectes i transicions ffmpeg

Fitxers propis:
- `lib/altaveu/cua.ts` (implementació completa: BullMQ, memòria, semàfors, recuperació, crons; port de `lib/altaveu-pipeline.ts`)
- `lib/altaveu/render/planificador.ts`, `filtres.ts`, `expressions.ts`, `sendcmd.ts`, `efectes-ffmpeg.ts`, `transicions-ffmpeg.ts`, `ass.ts` (port i extensió de `lib/altaveu-ass.ts`), `feina.ts` (render, SRT, pòster, capítols, notificació), `fotograma.ts`
- `app/api/altaveu/projectes/[id]/exportacions/route.ts`, `…/[id]/previsualitzacio/route.ts`, `…/[id]/fotograma/route.ts`, `app/api/altaveu/exportacions/**`
- `instrumentation-node.ts` (arrencada del worker i crons; substitueix `startAltaveuWorker` i `netejarAltaveu` de la V1)
- `public/altaveu/luts/*.cube` (amb llicències)
- Eliminació final: `lib/altaveu-pipeline.ts`, `lib/altaveu-ffmpeg.ts` (la part de render), `lib/altaveu-ass.ts`
- Tests: `__tests__/altaveu-render-expressions.test.ts` (fotogrames clau → expressions, comparació numèrica amb `escena`), `altaveu-render-planificador.test.ts` (snapshots de `filter_complex` per a la *fixture*), `altaveu-render-ass.test.ts`, i un test d'integració opcional (si hi ha `ffmpeg` al PATH) que renderitza la *fixture* sobre fonts `lavfi` i comprova durada, mida i que ffmpeg no falla

Depèn de: la Fase 0. No depèn de D per provar (fa servir fitxers sintètics).

#### C: Editor multipista i motor de previsualització

Fitxers propis:
- `app/(app)/altaveu/p/[id]/page.tsx`
- `components/altaveu/editor/**`: `EditorAltaveu.tsx`, `EditorContext.tsx`, `useEdicio.ts` (generalitzat a V2), `useDreceres.ts`, `accions.ts` (reducers purs: insereix, divideix, ripple, roll, slip, mou de pista, aplica efecte, keyframes…), `timeline/**` (pistes, clips, carrils de fotogrames clau, eines), `inspector/**`, `galeria/**` (efectes, transicions, animacions, adhesius), `visor/**` (nanses de transformació, guies), `gravacio/**` (veu en off), `mobil/**`, `TranscripcioSync.tsx`
- `components/altaveu/motor/**`: `Rellotge.ts`, `GestorMedia.ts`, `Sincronitzador.ts`, `Compositor.ts`, `shaders/efectes.ts`, `shaders/transicions.ts`, `MotorAudio.ts`, `Reserva2D.ts`, `CapaGrafics.tsx` (des de `capes.tsx`)
- `lib/altaveu/accions-edicio.ts` (reducers purs, testejables)
- Eliminació final: `components/municipi/altaveu/editor/**`
- Tests: `__tests__/altaveu-accions-edicio.test.ts` (ripple, roll, slip, divideix, transicions, keyframes al capçal, invariants de V1 magnètica)

Depèn de: la Fase 0. Mentre A no estigui fet, treballa amb la *fixture* i un adaptador fals (`?mock=1` llegeix `__fixtures__` en desenvolupament). Consumeix `<PanellMitjans>` de D i `serveis` de B (exportar, fotograma), tots dos darrere d'interfícies del contracte (`lib/altaveu/api.ts`).

#### D: Mitjans, fonts, pujades i integracions

Fitxers propis:
- `lib/altaveu/fonts/index.ts` (`crearRecurs(ctx, origen)`), `fonts/ple-municipal.ts` (port de `lib/altaveu-db.ts`: consistori, regidors, segments), `fonts/parlament.ts`, `fonts/drive.ts`, `fonts/youtube.ts`, `fonts/pujada.ts`
- `lib/altaveu/preparacio/index.ts` (`processarRecurs`), `preparacio/ffmpeg.ts` (port de la part de preparació de `lib/altaveu-ffmpeg.ts` + normalització + imatges amb sharp + VAD), `preparacio/pujades.ts`
- `app/api/altaveu/recursos/**`, `app/api/altaveu/fonts/**`
- `app/(app)/altaveu/mitjans/page.tsx`, `components/altaveu/mitjans/**` (`PanellMitjans.tsx`, que l'editor munta; `BibliotecaMitjans.tsx`; `PujadaRecursos.tsx` amb pujada per trossos i progrés; `SelectorYoutube.tsx`; pestanyes Plens, Parlament i Drive)
- `components/altaveu/rapid/**` (port del modal ràpid i de `TornContextMenu`; creació de projectes V2)
- `components/municipi/plens/PleVisor.tsx` (només el bloc del menú contextual i les crides), `components/parlament/ple-visor/PanellIntervencions.tsx` / `PanellTranscripcio.tsx` (menú contextual), punt d'entrada al Drive (menú d'accions del fitxer)
- `public/altaveu/adhesius/**`, `public/altaveu/so/**` (CC0/CC-BY amb `LICENSE`), sembra de recursos `BIBLIOTECA`
- Tests: `__tests__/altaveu-fonts.test.ts` (resolució, deduplicació i reutilització de trossos de ple, ampliació), `altaveu-preparacio-ffmpeg.test.ts` (arguments)

Depèn de: la Fase 0. B l'ha d'encuar (amb la cua mínima de la Fase 0 n'hi ha prou per provar-ho).

### 13.3 Ordre i punts de sincronització

```
Dia 0      Fase 0 (A) ───────────────► merge «contracte»
Dia 1..N   A: accés+API projectes+nav ─┐
           B: cua+render ──────────────┤  (cadascú amb tests propis contra fixtures)
           C: editor+motor ────────────┤
           D: mitjans+fonts+entrades ──┘
Sync 1     A exposa GET/PATCH projectes  → C deixa el mock
Sync 2     D exposa preparació real      → B prova amb recursos reals; C amb proxys reals
Sync 3     B exposa exportacions/fotograma → C integra «Exporta», «Comprovació», «Previsualització exacta»
Final      Integració (A coordina): eliminar codi V1, test de cobertura del catàleg en verd,
           proves manuals (escriptori i mòbil, compte municipiOnly, subdomini), docs.
```

Fitxers compartits **amb un sol propietari** (els altres, només per petició):

| Fitxer | Propietari |
|---|---|
| `prisma/schema.prisma` | Fase 0 (A) |
| `middleware.ts`, catàlegs de permisos, navegació | A |
| `instrumentation-node.ts` | B |
| `PleVisor.tsx` i visors del Parlament | D |
| `next.config.mjs` | Ningú (no cal tocar la CSP: `media-src blob:`, `worker-src blob:` i `img-src blob:` ja hi són) |
| `Dockerfile` | B, només si cal afegir LUTs fora de `public/` (no cal). Les fonts ja hi són. |

---

## 14. MVP d'aquesta iteració vs després

**MVP (aquesta iteració)**

- Secció global `/altaveu` (projectes, mitjans, exportacions, marca), permisos globals i municipals, navegació, muntatge acotat per a `municipiOnly` i subdominis, pestanya municipal enllaçada.
- Model nou (projectes, recursos, exportacions, marques, plantilles, membres) i API `/api/altaveu/**`.
- Fonts: ple municipal (amb reutilització i ampliació de trossos), ple del Parlament amb MP4 local, Drive, pujada (vídeo, àudio, imatge), YouTube (amb `altaveu.youtube`), gravació de veu, biblioteca CC0.
- Editor:
  - pista principal magnètica + fins a 3 pistes de superposició, fins a 2 de gràfics i 3 d'àudio;
  - eines de selecció, tall, ripple, roll i slip;
  - transicions de §6.2 (MVP); efectes de §6.1 (MVP); velocitat constant; congelar fotograma; censura amb màscara animable;
  - fotogrames clau (x, y, escala, rotació, opacitat, volum, paràmetres d'efectes, màscares); Ken Burns;
  - textos amb animacions, rètols, adhesius emoji, subtítols lligats a clips (amb la generació actual);
  - ducking determinista, volums i corbes; disposicions de pantalla dividida i PiP;
  - marcadors i capítols; marca (logo, colors, intro/outro); plantilles de sistema i «desa com a plantilla»;
  - presets d'exportació per xarxa.
- Previsualització WebGL2 + reserva 2D, mòbil amb 360p i 2 descodificadors, fotograma de comprovació i previsualització exacta (360p).

**Fase 2**

- Estabilització (`vidstab`, recurs derivat), corbes i rodes de color, clau de color.
- Slide; rampes de velocitat; reducció de soroll (`afftdn`/`arnndn`); ducking dinàmic amb `sidechaincompress`.
- Transcripció de recursos no de ple (RunPod WhisperX `words: true`) i subtítols automàtics per a pujades i YouTube.
- Font HLS per al Parlament sense MP4 local.
- Render per segments en paral·lel (finestres + `concat -c copy`).
- Test d'or Playwright shader vs ffmpeg.
- Edició per text multiclip (esborrar paraules a qualsevol clip de ple).
- Reenquadrament automàtic amb detecció de cara.
- Plantilles de targeta de votació amb dades de l'anàlisi IA.

**Fase 3**

- WebCodecs (*scrub* exacte i reproducció enrere), col·laboració en temps real, publicació directa a xarxes, traducció de subtítols, adhesius animats.

---

## 15. Riscos i mitigacions (nous respecte a la V1)

| Risc | Mitigació |
|---|---|
| **Filtració entre municipis** | Invariant de no-barreja validada al servidor; accés recalculat a cada petició; 404 i no 403; tests de matriu d'accés (A); les URL de media d'un recurs d'un projecte comproven l'accés al projecte. |
| **Previsualització ≠ render** | `escena.ts` única; ports de fórmules; ducking determinista; test de cobertura del catàleg; fotograma de comprovació i previsualització exacta a la UI. |
| **CPU i disc del NAS** amb multipista | Límits de §9.4, pressupost de cost, mezzanine normalitzat (graf simple), quotes per usuari i espai, retenció per `usatAt`, `nice`. |
| **Mòbil** (descodificadors i memòria) | Proxy 360p, 2 descodificadors, capes simplificades, alliberament agressiu. |
| **Manipulació o descontextualització** de declaracions polítiques | Avís quan es reordenen clips d'un mateix ple fora de l'ordre cronològic o es combinen plens diferents (insígnia «muntatge»); opció de marca de *jump cut*; metadades d'origen (ple, data, enllaç al moment) a l'MP4 i al text de publicació; registre d'auditoria. Les eines de manipulació de veu (canvi de to, clonació) **queden fora** de l'abast. |
| **Drets** (YouTube i música) | `altaveu.youtube` desactivat per defecte, avís i atribució; biblioteca de so només CC0 o CC-BY amb crèdits. |
| **Dades personals** (públic i menors als plens) | Eina de censura a l'MVP; avís existent per a parlants no regidors. |
| **Complexitat de la integració en paral·lel** | Fase 0 congelada, *fixtures*, propietat de fitxers exclusiva, *stubs* amb signatures, punts de sincronització explícits. |

---

### Fitxers crítics per a la implementació

- `/home/user/Clio/lib/altaveu.ts` → `lib/altaveu/base.ts` + nous `lib/altaveu/edicio.ts`, `lib/altaveu/escena.ts` i `lib/altaveu/cataleg.ts` (contracte de la Fase 0)
- `/home/user/Clio/prisma/schema.prisma` i `/home/user/Clio/prisma/migrations/20261110120000_altaveu_clips/migration.sql` (model nou; es reescriu la migració no desplegada)
- `/home/user/Clio/lib/altaveu-pipeline.ts` i `/home/user/Clio/lib/altaveu-ffmpeg.ts` (es parteixen en `lib/altaveu/cua.ts`, `lib/altaveu/preparacio/*` i `lib/altaveu/render/*`)
- `/home/user/Clio/middleware.ts` (`MUNICIPI_ONLY_ALLOWED_PREFIXES` i reescriptura de subdominis), `/home/user/Clio/lib/municipi-access.ts` i `/home/user/Clio/lib/permissions-catalog.ts` (accés global i acotat)
- `/home/user/Clio/components/municipi/altaveu/editor/EditorAltaveu.tsx`, `/home/user/Clio/components/municipi/altaveu/editor/useEdicio.ts` i `/home/user/Clio/components/municipi/plens/PleVisor.tsx` (punt de partida de l'editor multipista i de les entrades des dels plens)
