# Altaveu v3: contracte per a 7 paquets en paral·lel

> Fase 0 de la v3 (un sol agent). Amplia `docs/altaveu/v2-pla.md` (que continua vigent per a tot el que no es diu aquí).
> Data: 2026-10-11 · Destí: `docs/altaveu/v3-contracte.md`

Objectiu: que 7 agents implementin ~70 funcions (A1-A8, B1-B12, C1-C14, D1-D10, E1-E12, F1-F14, G1-G6) i la biblioteca d'efectes i transicions **sense editar els mateixos fitxers**. Per això:

1. el **model** (`EdicioV3`, Prisma, DTO, catàleg) ja inclou els camps de totes les funcions;
2. el codi compartit (planificador, filtres, escena, Compositor, MotorAudio, editor) s'ha refactoritzat en **registres**: cada funció s'hi afegeix amb **fitxers propis** i una línia a la llista del **seu** paquet;
3. hi ha una llista de **fitxers compartits** que ningú no toca sense coordinar (§5).

Restriccions de producte (totes les funcions): res de pagament ni d'IA/RunPod; res que necessiti GPU al servidor (CPU amb gràfica integrada; el render és ffmpeg a `lib/altaveu/render/**`); la previsualització és WebGL2 (`components/altaveu/motor/**`) i ha de funcionar en gràfiques integrades (shaders `mediump` quan es pugui, poques passades, `neutre` per estalviar-ne, res de textures flotants obligatòries).

---

## 1. Model de l'edició: `versio: 3`

### 1.1 Decisió

S'ha pujat a **`versio: 3`** (`lib/altaveu/edicio.ts`). Motius: hi ha tipus de clip nous (seqüència niada, multicàmera, capa d'ajust, capa del registre), interpolació `bezier`, referències `bib:` i seqüències; un client v2 obert en una pestanya no ha de poder desar una edició que no entén. La migració és trivial i sense pèrdua:

- `EdicioV3` és un **superconjunt** de la v2: tots els camps nous són opcionals. `migrarV2aV3(v2)` només canvia `versio`.
- `parseEdicio(raw)` (abans `parseEdicioV2`, que es manté com a àlies) accepta v2 i v3 i **sempre retorna v3** normalitzada. `lib/altaveu/db.ts` i les rutes ja el fan servir: els projectes desats en v2 es migren en llegir-los.
- `clauRender(e, format, revisions, sequenciaId?)` (àlies `clauRenderV2`): per a una edició v2 migrada dona **la mateixa clau** que abans (les exportacions no queden desactualitzades); els camps v3 només hi entren si existeixen.
- El tipus vigent s'anomena **`Edicio`** (`EdicioV3`); `EdicioV2` és ara només el tipus antic per a la migració. Tot el codi d'Altaveu s'ha reanomenat a `Edicio`.

### 1.2 Seqüències (C4, C10, C11)

L'**arrel de l'edició és la seqüència principal** (`pistes`, `transicions`, `subtitols`, `ducking`, `marcadors`), i `sequencies?: Sequencia[]` conté les addicionals:

```ts
interface Sequencia { id; nom; tipus: "linia" | "niada" | "multicam"; pistes; transicions; subtitols?; ducking?; marcadors?; angles?: AngleMulticam[]; formatPrincipal? }
vistaSequencia(e, id): Edicio          // l'edició amb aquella seqüència a l'arrel (SEQUENCIA_PRINCIPAL = "principal" → e)
desaVistaSequencia(e, id, vista): Edicio
duradaSequencia(e, id), trobaSequencia(e, id), clipsDeTotesLesSequencies(e), cicleSequencies(e)
```

Per què no `EdicioV3 { sequencies[], sequenciaPrincipal }`: l'escena, el planificador, l'ASS, els reducers i l'editor operen sobre **una línia de temps**; amb la principal a l'arrel i `vistaSequencia` per a les altres, **tot aquest codi funciona igual per a qualsevol seqüència** sense reescriure'l. L'editor treballa sobre la vista de la seqüència activa (`EditorCtxValue.sequenciaActiva`, `setSequenciaActiva`, `edicioCompleta`; `e` i `ed` ja hi apunten: `useLentSequencia` a `EditorAltaveu.tsx`).

`normalitzaEdicio` normalitza cada seqüència igual que l'arrel; el zod valida cada seqüència, que els ids de clip siguin únics a tota l'edició, que els clips `sequencia`/`multicam` apuntin a seqüències existents i que no hi hagi cicles de niament.

### 1.3 Camps nous (resum; el detall és als comentaris de `lib/altaveu/edicio.ts`)

| On | Camp | Funció |
|---|---|---|
| `Keyframe` | `interp: "bezier"`, `bezier?: [x1,y1,x2,y2]` | C6 (temps.ts `cubicBezier`; expressions.ts la mostreja en 12 trams lineals) |
| `ClipMedia` (vídeo, àudio, seqüència, multicàmera) | `rampa?: PuntRampa[]`, `to?: "atempo"\|"rubberband"\|"cap"`, `revers?` | C1, C2 (temps.ts: `duradaClip`, `tRecursDe`, `tLiniaDe` ja les tenen en compte) |
| capes visuals (`ExtraVisualV3`) | `fusio?`, `vora?`, `seguiment?`, `cami?` | B6, C14, C5, C7 |
| `ClipBase` | `agrupacioId?`, `etiquetaColor?`, `ext?` | C9, F7, extensions |
| `ClipBase.grupId` (ja hi era) | enllaç vídeo/àudio | C8 |
| `Mascara` | `forma: "bezier"\|"qualificador"`, `punts?`, `tancada?`, `qualificador?`, `efecte: "limita"\|"alfa"` | B8, B9 (fotogrames clau `mask:<id>:p<i>x/y`) |
| `EfecteAplicat` | `efecte: EfecteRef` (`EfecteId \| "bib:<id>"`), `mascaraId?` | biblioteca, B8/B9 |
| `Transicio` | `tipus: TransicioRef` | biblioteca |
| `AudioDeClip` | `pan?` | D6 |
| `ClipAudio` | `preses?`, `tempo?` | D10, D8 |
| `ClipText` | `trams?`, `estilRic?`, `animLletra?`, `cami?`, `farcimentRecurs?`, `campId?` | E1, E7, E4 |
| `EstilText` (base.ts) | `fontActiu?` | E11 (font pujada; `font` és la reserva) |
| clips nous | `ClipSequencia` (`"sequencia"`), `ClipMulticam` (`"multicam"`), `ClipAjust` (`"ajust"`) a pistes de vídeo; `ClipCapa` (`"capa"`) a pistes de gràfics | C4, C11, B7, E2/E3/E6/E8/E9/E10 |
| `PistaBase` | `silenciada?`, `solo?` (ara totes), `especial?`, `color?`, `ext?` | C9 |
| `PistaAudio` | `pan?`, `busId?`, `efectes?`, `fosCreuat?` | D6, D2, D7 |
| `Marcador` | `tipus: … \| "ritme" \| "pla" \| "avis"`, `nota?`, `durada?` | D5, C12, A8, F6 |
| `AudioMaster` | `lufs: number` (−30..−8), `picMaxim?`, `plataforma?` | D9 |
| `MarcaV2` | `fontsActius?`, `paleta?` | E11 |
| `EdicioV3` | `nomPrincipal?`, `sequencies?`, `seguiments?`, `grups?`, `busos?`, `camps?`, `correccions?`, `transparencia?`, `ext?` | C10, C4, C11, C5, C9, D6, E4, A4, A8 |
| límits | `LIMITS_EDICIO_V3 = { sequencies: 12, angles: 6 }` | |
| `SubtitolsV2` | `disposicio?: { [format]: { x?, mida?, ampladaMax? } }` | P8: ancoratge X (segons l'alineació), mida de la font i amplada màxima (`\q1` + marges L/R al render) per format. Font única: `lib/altaveu/disposicio.ts` (`disposicioSubtitols`, `intervalSubtitols`) per a `render/ass.ts` i `motor/CapaGrafics.tsx` |
| `ClipRetol` | `escala?: { [format]: number }` (0,3..4) | P8: multiplica totes les mides del rètol (`escalaRetol`) |
| `EdicioV3.marca` | `logoPosicio?: { [format]: { x, y, escala } }` | P8: posició del logo a l'edició (si falta, la del kit de marca: `posicioLogo`, escena i planificador) |

`temps.ts` també té `pistaVisible(e, p)` (solo i ocult de les pistes visuals, C9), que fan servir escena, planificador i ASS.

### 1.4 Extensions (dades pròpies sense tocar el contracte)

Si una funció necessita desar dades que no són al model, les posa a `ext["p<N>.<nom>"]` de l'edició, d'un clip o d'una pista, i registra l'esquema zod a `lib/altaveu/extensions/p<N>.ts` (`DefExtensio { clau, ambit, esquema, afectaRender }`). `parseEdicio` rebutja claus no registrades. Si `afectaRender`, entra a `clauRender`.

---

## 2. Prisma, permisos i API

### 2.1 Migració `prisma/migrations/20261111120000_altaveu_v3` (idempotent)

| Model / camp | Funció |
|---|---|
| `VideoProjecte.estat` ampliat: `ESBORRANY \| EN_REVISIO \| CANVIS_DEMANATS \| APROVAT \| ARXIVAT`; `aprovatPerId`, `aprovatAt`, `aprovatRevisio` | G2 |
| `VideoProjecte.bloqueigUsuariId`, `bloqueigSessio`, `bloqueigFins` | G4 |
| `VideoProjecteVersio` | F3 |
| `VideoRecurs.etiquetes String[]`, `VideoCarpeta`, `VideoCarpetaRecurs` | F7 |
| `VideoActiu` (`LUT \| FONT \| LOTTIE \| PREDEFINIT_COLOR \| PLANTILLA_GRAFIC \| ATRIBUTS`) | B4, E11, E3, B10, E4 |
| `VideoComentari` (temps i rang, fils, mencions, resolució, extern) | G1, G3 |
| `VideoAprovacio` (historial qui/quan) | G2 |
| `VideoEnllacRevisio` (token hash, caducitat, revocació) | G3 |
| `VideoPublicacio` | G5 |
| `VideoConfiguracio` (per organització o espai: `exigirAprovacio`) | G2 |
| `VideoPreferencies` (per usuari: dreceres, espais de treball, mode rendiment) | F4, F13 |
| `VideoCorreccioTranscripcio` | A4 |
| `VideoExport.sequenciaId`, `lotId`, `procedencia`, `manifestPath` | C10, F10, G6 |

Les plantilles de projecte (E12) ja tenen `VideoPlantilla`. `OrigenRecursTipus` té `ARXIU_EXTERN` (E5). Validació: `DATABASE_URL=postgresql://a:b@localhost/c npx prisma validate` i `npx prisma generate` (fets).

### 2.2 Permisos (G2)

- Global `altaveu.aprovar` (NONE/EDIT, defecte NONE) a `lib/permissions-catalog.ts`; municipal `altaveu.aprovar` a `lib/municipi-permissions.ts` (rols per defecte: NONE).
- `lib/altaveu/acces.ts`: `ContextAltaveu.globalAprovar`, `EspaiAltaveu.aprovar` i `potAprovar(ctx, projecte)`.

### 2.3 DTO

`lib/altaveu/api-v3.ts` (reexportat per `lib/altaveu/api.ts`) té els tipus i zod de totes les rutes noves i la **llista de rutes** a la capçalera: comentaris, aprovació i configuració, enllaços de revisió i la seva API pública, bloqueig (`BLOQUEIG = { duradaS: 90, batecS: 30 }`), calendari, procedència (`ManifestProcedencia`, `comentariProcedencia`), versions, preferències, carpetes, actius (`MIDA_MAX_ACTIU`), correccions, cerca per paraula, sincronització, arxiu extern i exportacions especials. `ProjecteResum` té `aprovacio?`, `bloqueig?`, `comentarisOberts?`; `ExportResum` té `sequenciaId?`, `lotId?`, `manifestUrl?`.

Revisió externa (G3): API sota `/api/public/altaveu/revisio/[token]/**` i pàgina a `app/share/altaveu/[token]/page.tsx` (els dos prefixos ja són públics al middleware). Només serveix **l'exportació concreta** de l'enllaç (cap edició, cap recurs, cap altre projecte), comprova `revocatAt`/`caducaAt` a cada petició, compara `sha256(token)` amb `tokenHash` i limita la freqüència dels comentaris.

---

## 3. Registres i punts d'extensió

Patró comú: **un fitxer per implementació** + **una línia a la llista del teu paquet** (`…/paquets/p<N>.ts`). Els índexs (`…/index.ts`) ja importen els 7 paquets i **no s'editen**.

### 3.1 Render (`lib/altaveu/render/registre/**`, servidor)

| Registre | Tipus (`registre/tipus.ts`) | Exemple migrat |
|---|---|---|
| Efectes de vídeo | `ImplEfecteVideoRender { id, ffmpeg, alfa?, pixel? }` → `implEfecteVideo(ref)` | `registre/efectes/vinyeta.ts` (abans a `efectes-ffmpeg.ts`) |
| Efectes d'àudio | `ImplEfecteAudioRender { id, ffmpeg(p, ctx) }` → `implEfecteAudio(ref)` | `registre/audio/passa-alts.ts` |
| Transicions | `ImplTransicioRender` (`cami: "xfade"` o `"pixel"`) i resolucions dinàmiques → `implTransicio(ref)` | `registre/transicions/biblioteca.ts` (totes les `bib:*` amb `xfadeExpr`) |
| Tipus de clip / capa | `ImplClipRender { tipus, capa?, reclama?, mode: "font" \| "prerender" \| "composicio" }` → `implClip(c)` | `clips/forma.ts` (font: geq RGBA), `clips/ajust.ts` (composició), `clips/sequencia.ts` (pre-render) |

- Les implementacions base v2 continuen a `efectes-ffmpeg.ts` i `transicions-ffmpeg.ts` (ara `Partial`), i el registre les inclou; un paquet en pot **substituir** una registrant el mateix id.
- **Planificador i filtres no s'han de tocar**: el planificador consulta `implClip` per a cada clip (mode `font`: `FontCapa { tipus: "registre", filtre }`; `prerender`: el fitxer entra com un vídeo; `composicio`: `FontCapa { tipus: "composicio" }` i `filtres.ts` crida `impl.composa(clip, ctx)` amb `ctx.efectes(...)` per aplicar efectes del registre al quadre). `reclama` permet que un registre es quedi un `ClipText` (p. ex. text ric per píxel) i el treu de l'ASS.
- **Camí alternatiu**: `render/prerender.ts` (`preparaPrerenders`, cridat per `feina.ts` abans de planificar; `EntornRender.prerender(clipId)`), `render/pixel.ts` (camí per píxel en Node: `GeneradorFotogrames`, `argsCodificaFotogrames`) i, per a les transicions, `ImplTransicioRender` amb `cami: "pixel"` (fotograma a fotograma) o `cami: "prerender"` (per lots: la finestra de la transició a un fitxer). La recerca `docs/altaveu/biblioteca-efectes.md` recomana el GLSL per CPU (Mesa llvmpipe) amb un renderitzador auxiliar: encaixa amb `cami: "prerender"` i `EntradaBiblioteca.render: ["gl"]`. La decisió final i la implementació són de P6; fins llavors, `filtres.ts` respon amb un `ErrorRender` clar si una transició no és `xfade`.
- **Expansors** (`lib/altaveu/expansors/**`, purs, compartits amb la previsualització): `Edicio → Edicio` abans d'avaluar (`expandeixEdicio(e, { ambit })`). Exemples: `marca.ts` (intro/outro; abans `aplicaMarcaEdicio` al planificador, que el reexporta) i `multicam.ts` (C11 → ClipVideo de l'angle). Regles: conservar els ids dels clips, retornar la mateixa referència si no hi ha canvis.
- **Capes del registre** (definició pura, `lib/altaveu/capes/**`): `TipusCapa { id, props: zod, defecte, mida, recursos?, pista }`; `validaPropsCapa` el fa servir el zod de l'edició. Exemple: `capes/forma.ts`.

### 3.2 Catàleg (`lib/altaveu/cataleg.ts` + `lib/altaveu/cataleg/*.ts`)

`EFECTE_IDS`, `TRANSICIO_IDS` i `ANIMACIO_IDS` es componen de la base i dels fitxers per paquet. **`fase: "3"`** = al contracte però sense implementació: les galeries no el mostren i el test de cobertura no l'exigeix. Quan un paquet n'implementa el render i la previsualització, el passa a `"mvp"` al **seu** fitxer i el test `altaveu-cataleg` comprova que hi ha totes dues implementacions.

| Fitxer | Propietari | Contingut |
|---|---|---|
| `cataleg/color.ts` | P2 | `corbes-rgb`, `rodes-color`, `temperatura-tint`, `hsl` (`RANGS_HSL`), `iguala-color`, `lut-propia`, `estabilitza-deshake`, `fusio-croma`, `perspectiva`, `gra`, `redueix-soroll-imatge`, `nitidesa-avancada`; `PREDEFINITS_COLOR` |
| `cataleg/audio.ts` | P4 | `redueix-soroll-fft`, `eq-parametric`, `compressor`, `de-esser`, `limitador`, `porta-soroll`, `guany`; `NORMALITZACIO_PLATAFORMES` |
| `cataleg/grafics.ts` | P5 | animacions noves (`rebota`, `gira`, `llisca-d`, `llisca-a`, `estira`, `esborra`: ja funcionen, són dades), `ANIMACIONS_LLETRA`, `FORMES`, `GRAFICS_DADES`, `PLANTILLES_TARGETA` |
| `cataleg/transicions.ts` | P6 | `radial`, `cercle-tanca`, `obre-v`, `obre-h`, `diagonal`, `persiana`, `estreny`, `suau-e`, `grisos`, `distancia` (render xfade ja fet; falta el shader) |
| `cataleg/biblioteca.ts` + `lib/altaveu/biblioteca/*.ts` | P6 | `EntradaBiblioteca { origen: "biblioteca", glsl, convencio, uniforms: ParamDef[], render: ["xfade-custom"\|"ffmpeg"\|"pixel"], xfadeExpr?, llicencia, autoria, fotosensibilitat }`; exemple `fos-lineal-exemple.ts` |

Fes servir sempre `defEfecte(ref)` / `defTransicio(ref)` (inclouen la biblioteca) en lloc d'indexar `EFECTES[...]` amb valors d'una edició. `ParamDef.tipus` admet ara `corba` (JSON de punts), `actiu` (id de VideoActiu) i `text`.

### 3.3 Motor de previsualització (`components/altaveu/motor/registre/**`, navegador)

| Registre | Tipus | Exemple migrat |
|---|---|---|
| Shaders d'efecte | `EfecteGlslReg` (`glsl` amb `vec4 efecte(vec2 uv)`, `uniforms`, `passades?`, `neutre?`) → `efecteGlsl(ref)` | `registre/efectes/vinyeta.ts` |
| Shaders de transició | `TransicioGlslReg { convencio: "altaveu" \| "gl-transitions" }` → `transicioGlsl(ref)` (sense shader: fos) | `registre/transicions/biblioteca.ts` (compila el GLSL de l'entrada tal qual; `fsTransicioGlTransitions` defineix `getFromColor`, `getToColor`, `progress`, `ratio`) |
| Nodes WebAudio | `NodeAudioReg { crea(ctx, params) }` → `nodeAudio(ref)` | `registre/audio/passa-alts.ts` (base v2 a `audio-base.ts`) |
| Capes gràfiques | `CapaPreviewReg { capa, pinta(ctx2d, clip, {tRel,w,h,escala}), dinamica? }` → `capaPreview(id)` | `registre/capes/forma.ts` (Canvas 2D → textura) |

L'escena (`lib/altaveu/escena.ts`) ja emet les capes noves: `CapaVisual.font` admet `capa` (registre), `ajust` (el Compositor aplica els efectes a la composició de sota) i `sequencia` (pendent: P3); i `CapaVisual.fusio`/`vora`. El `Reproductor` aplica els expansors de previsualització.

### 3.4 Editor (`components/altaveu/editor/registre/**`)

`PaquetEditor` (a `registre/tipus.ts`):

| Clau | Tipus | On es pinta | Base migrada |
|---|---|---|---|
| `panells` | `PanellInspector { id, nom, ordre, disponible(sel), Component({sel}) }` | `inspector/Inspector.tsx` (`panellsPer`) | `base/panells.tsx` (els 13 panells v2, amb l'ordre v2 per tipus de clip) |
| `pestanyes` | `PestanyaEsquerra { id, nom, ordre, Component, inicial?, disponible? }` | panell esquerre d'`EditorAltaveu` | `base/pestanyes.tsx` (5) |
| `ordres` | `OrdreReg { id, nom, grup, drecera?, executa, disponible?, edita?, paleta?, enCamps? }` | `useDreceres` (dispatcher) i, a F9, la paleta | `base/ordres.ts` (totes les dreceres v2) |
| `eines` | `EinaTimeline { id, nom, icona, tecla?, cursor?, clipPointerDown? }` | barra i gestos de `Timeline.tsx` | `base/eines.ts` (`tall` amb gest propi) |
| `files` | `FilaTimeline { posicio: "dalt" \| "sota-principal" \| "baix", visible, Component({c,pps,ample}) }` | `Timeline.tsx` | `base/files.tsx` (marcadors de rang, F6) |
| `menuClip` | `AccioMenuClip` | menú contextual del clip | — |
| `visor` | `CapaVisor { Component({k,w,h}) }` | `visor/Visor.tsx` | — |
| `dialegs` | `DialegReg { id, Component({onTanca, props}) }`; s'obren amb `c.dialegs.obre(id, props)` | `EditorAltaveu.tsx` | (els 4 base: `exporta`, `comprovacio`, `exacta`, `dreceres`) |

Dreceres: format `mod+alt+shift+tecla` (`mod` = Ctrl/Cmd, tecla = `ev.key` en minúscula); `taulaDreceres(personalitzades)` accepta les de l'usuari (F4: `VideoPreferencies.dades.dreceres`, ordreId → dreceres). Decisió F9: la paleta farà servir **`mod+k`** i, quan P6 la publiqui, `edicio.divideix` passa a `mod+shift+k` (canvi coordinat a `base/ordres.ts`).

`Eina` és ara `string` i `EditorCtxValue` té `dialegs`, `sequenciaActiva`, `setSequenciaActiva` i `edicioCompleta`.

### 3.5 Reducers (`lib/altaveu/accions/**`)

`lib/altaveu/accions/index.ts` reexporta `accions-edicio.ts` (base v2, no s'hi afegeix res) i un fitxer per grup, ja creats: `sequencies.ts` (contracte: `creaSequencia`, `renomenaSequencia`, `duplicaSequencia`, `eliminaSequencia`), `text.ts` (P1), `color.ts` (P2), `muntatge.ts` (P3), `audio.ts` (P4), `grafics.ts` (P5), `flux.ts` (P6), `colaboracio.ts` (P7). Utilitats a `accions/comuns.ts` (`muta`, `clona`, `r3`). Exemple migrat: **`accions/marcadors.ts`** (abans dins d'`accions-edicio.ts`, que el reexporta). Mateixes regles que la v2: edició nova i normalitzada, la mateixa referència si no hi ha canvis, noms exportats únics.

---

## 4. On viu cada funció

Llegenda: **R** = `lib/altaveu/render/registre/<tipus>/<id>.ts` (+ `paquets/pN.ts`) · **M** = `components/altaveu/motor/registre/<tipus>/<id>.ts(x)` · **Ed** = `components/altaveu/editor/<carpeta del paquet>/**` declarat a `editor/registre/paquets/pN.ts` · **Acc** = `lib/altaveu/accions/<grup>.ts` · **API** = rutes de `api-v3.ts`. Cada paquet crea la seva carpeta de components: `components/altaveu/editor/{text,color,muntatge,audio,grafics,flux,colaboracio}/`.

### P1 · Edició per text, multicàmera i sincronització

| ID | Fitxers nous | Notes |
|---|---|---|
| A1 | Ed `text/EdicioPerText.tsx` (pestanya esquerra «Text») · Acc `text.ts` (`eliminaParaules`, `reordenaFrases`) | treballa sobre `LiniaSubtitolV2.paraules` i `ProjecteDetall.transcripcions` (temps del recurs) |
| A2 | Acc `text.ts` (`treuSilencis(e, llindarDb, minDurada)`) · ordre `p1.treu-silencis` | `VideoRecurs.parla` / ona |
| A3 | `lib/altaveu/text/crosses.ts` (llista per idioma) · Acc `treuCrosses` | |
| A4 | Ed panell «Correccions» · API `POST /recursos/[id]/correccions` → `VideoCorreccioTranscripcio` | `EdicioV3.correccions`; la revisió al ple, a la UI del ple (fora d'Altaveu: coordinar) |
| A5 | `lib/altaveu/text/srt.ts` (parse SRT/VTT; l'export ja és a `render/ass.ts`) · API `subtitols/importa` | |
| A6 | API `GET /cerca-paraula` (`lib/altaveu/text/cerca-server.ts`) · Ed pestanya «Cerca» | només recursos visibles (`filtreRecursosVisibles`) |
| A7 | Ed `text/MuntatgeCites.tsx` · Acc `muntaCites` | |
| A8 | `lib/altaveu/text/manipulacio.ts` (`avisosManipulacio(e)` pur) · expansor opcional `marca-talls` · fila especial «Avisos» | també alimenta `ManifestProcedencia.avisos` (G6) |
| C11 | Expansor `expansors/multicam.ts` (fet) · Acc `creaMulticam`, `tallaAngle` · fila `angles` · capa de visor amb els angles · ordres `p1.angle-1..6` | `Sequencia.tipus = "multicam"`, `angles` |
| C12 | feina «derivar» a `lib/altaveu/preparacio/plans.ts` (ffmpeg `select='gt(scene,X)'`) · Acc `divideixPerPlans` · marcadors `tipus: "pla"` | ja hi ha `VideoRecurs.plans` |
| D4 | `lib/altaveu/preparacio/sincronia.ts` (correlació creuada de l'ona, CPU) · API `recursos/sincronitza` | omple `AngleMulticam.offset` |

### P2 · Color i imatge

| ID | Fitxers nous |
|---|---|
| B1 | R+M `efectes/corbes-rgb.ts`, `rodes-color.ts`, `temperatura-tint.ts`, `hsl.ts` · Ed `color/PanellColor.tsx` (panell «Color», editors de corba i rodes) |
| B2 | Ed capa de visor o pestanya «Scopes» `color/Scopes.tsx` (histograma, forma d'ona, vectorscopi des del canvas: `readPixels` reduït a 1/4, sense GPU compute) |
| B3 | `lib/altaveu/color/iguala.ts` (estadístiques de dos fotogrames → `iguala-color`) · ordre `p2.iguala` |
| B4 | API actius `LUT` · R+M `lut-propia` (parser .cube ja a `Compositor.parseCube`) |
| B5 | `estabilitza` (vidstab, ja al catàleg) o `estabilitza-deshake`: feina «derivar» a `lib/altaveu/preparacio/estabilitza.ts` (comprovar `ffmpeg -filters \| grep vidstab` a la imatge Alpine; si no hi és, `deshake`) |
| B6 | `fusio-croma` R+M · `ClipVisual.fusio`: secció «Fusió» a `filtres.ts` i `Compositor.ts` (**secció coordinada**, §5) |
| B7 | `clips/ajust.ts` (fet, render) · M: el Compositor ja l'aplica · Ed menú «Capa d'ajust» |
| B8, B9 | Màscares: R `registre/mascares/*` → **cal ampliar `aplicaMascares` a `filtres.ts` amb un registre de màscares** (secció coordinada) i `FS_MASCARA`; Ed `color/EditorMascara.tsx` + capa de visor per editar la Bézier |
| B10 | `PREDEFINITS_COLOR` (fet) + actius `PREDEFINIT_COLOR`/`ATRIBUTS` · Acc `copiaAtributs`, `enganxaAtributs` · ordres `p2.copia-atributs` (`mod+alt+c`), `p2.enganxa-atributs` (`mod+alt+v`) |
| B11 | `perspectiva` R (`perspective`) + M · retall: ja és `Transform.retall` |
| B12 | `gra`, `redueix-soroll-imatge` (`hqdn3d`), `nitidesa-avancada` (`unsharp` amb radi) R+M |

### P3 · Moviment i muntatge

| ID | Fitxers nous |
|---|---|
| C1 | `temps.ts` ja calcula rampes; R: render de la rampa a `registre/clips/rampa.ts` (`reclama` els ClipVideo amb `rampa`, mode prerender amb `setpts` per expressió o per trams) i àudio amb `rubberband` si `ffmpeg -filters` el té (si no, `atempo` per trams) · Ed editor de corba de velocitat |
| C2 | `revers` a temps.ts (fet); R `clips/revers.ts` (prerender amb `reverse`/`areverse` per trossos) |
| C3 | Ed eines `muntatge/eines.ts` (`slide`, `reemplaca`) i ordres `insert` (`,`), `overwrite` (`.`), 3/4 punts · Acc `muntatge.ts` |
| C4 | `clips/sequencia.ts` + `render/prerender.ts`: implementar `renderitzaSequencia` a `feina.ts` (**coordinat**) · M: font `sequencia` al Compositor (avaluació recursiva a un FBO) · Acc `niaSeleccio`, `desniar` |
| C5 | Expansor `expansors/seguiment.ts` (`seguiment` → fotogrames clau x/y) · capa de visor per marcar punts · `EdicioV3.seguiments` |
| C6 | Fet al model, temps i expressions; Ed editor de corba (`muntatge/EditorEasing.tsx`) |
| C7 | `cami: "corba"`: interpolació espacial a `escena.transformAvaluada` i `filtres.exprTransformCapa` (**secció coordinada**) · capa de visor amb el camí |
| C8 | `grupId` (ja hi era) · Acc `enllaca`, `desenllaca`, J/L-cuts (retall independent de l'àudio enllaçat) |
| C9 | `pistaVisible`/`pistaAudible` (fet) · Acc `agrupa`, `desagrupa` · capçalera de pista: botons solo/silencia (**coordinat** amb `Timeline.CapcaleraPista`) |
| C10 | `vistaSequencia` + lent a l'editor (fet) · Ed selector de seqüències (pestanya esquerra «Seqüències») · exportar una seqüència: `VideoExport.sequenciaId` (`clauRender(..., sequenciaId)`) |
| C13 | Acc `congelaAmbZoom` (fotograma + fotogrames clau + capa `forma` de destacat) |
| C14 | `DISPOSICIONS` noves a `cataleg.ts` (**coordinat**: hi ha `dalt-baix`, `esquerra-dreta`…; afegir 3/4) · `vora` a escena (fet) + render de la vora a `filtres.ts` (secció coordinada) |

### P4 · Àudio

| ID | Fitxers nous |
|---|---|
| D1 | R `audio/redueix-soroll-fft.ts` (`afftdn`, perfil d'un tram amb `asendcmd`) · nomesRender |
| D2 | R+M `audio/eq-parametric.ts`, `compressor.ts`, `de-esser.ts`, `limitador.ts`, `porta-soroll.ts`, `guany.ts` · efectes per **pista** (`PistaAudio.efectes`): als busos de `filtres.ts` (secció «Àudio», coordinada) i a `MotorAudio` |
| D3 | M `audio/Mesurador.ts` (AnalyserNode: pic i LUFS a curt termini, K-weighting amb biquads) · Ed capa del mesclador |
| D5 | `lib/altaveu/audio/ritme.ts` (detecció d'onsets sobre l'ona; Web Worker al client o servidor) · marcadors `ritme` |
| D6 | `busos`, `pan`, `solo`: R a `filtres.ts` (secció «Àudio», coordinada) · Ed `audio/Mesclador.tsx` (pestanya o panell «Mescla» v3, substituint el base) |
| D7 | Expansor `expansors/fosos-creuats.ts` (`fosCreuat` → foses) · Ed corba de volum dibuixada (ja hi ha `posaKeyframe(volum)`) |
| D8 | Acc `ajustaMusicaACompassos` (`ClipAudio.tempo`) |
| D9 | `NORMALITZACIO_PLATAFORMES` (fet) · `AudioMaster.lufs/picMaxim` al màster de `filtres.ts` (`loudnorm=I=…:TP=…`, línia coordinada) |
| D10 | `gravacio/VeuEnOff.tsx` (**ja existeix**: P4 n'és el propietari) + compte enrere i `ClipAudio.preses` |

### P5 · Títols i gràfics

| ID | Fitxers nous |
|---|---|
| E1 | `estilRic`, `trams`, `animLletra`: R `clips/text-ric.ts` (`reclama` els ClipText amb camps rics; prerender per píxel o ASS ampliat a `render/ass.ts`: **secció coordinada**) · M: `CapaGrafics` → registre de capes per al text ric |
| E2, E10 | `capes/grafic-dades.ts` (+ R `clips/grafic-dades.ts`, M `capes/grafic-dades.tsx`) |
| E3 | `capes/lottie.ts` (actiu `LOTTIE`; M amb lottie-web al client, R prerender per píxel en Node: decidir llibreria lliure sense GPU) |
| E4 | `EdicioV3.camps` · Ed panell «Camps» i expansor `expansors/camps.ts` |
| E5 | API `arxiu-extern` (`lib/altaveu/fonts/arxiu-extern.ts`, claus `PEXELS_API_KEY`/`PIXABAY_API_KEY`; sense clau, la pestanya s'amaga) · origen `ARXIU_EXTERN` amb atribució |
| E6 | `capes/forma.ts` (fet: rectangle/el·lipse) → ampliar a fletxa, línia, polígon, camí i traç animable |
| E7 | `ClipText.cami`, `farcimentRecurs` → `clips/text-ric.ts` |
| E8 | `capes/document.ts` (recurs IMATGE per pàgina del PDF; preparació a `lib/altaveu/preparacio/pdf.ts` amb `pdftoppm` si hi és, o pdf.js a Node) |
| E9 | `capes/targeta.ts` (dades de Premsa: `lib/altaveu/fonts/premsa.ts`) |
| E11 | actius `FONT` · `EstilText.fontActiu`, `MarcaV2.fontsActius` · `@font-face` dinàmic al client i `fontsdir` del render (feina.ts, coordinat) |
| E12 | `VideoPlantilla` (ja hi és) · Ed «Desa com a plantilla» amb camps (E4) |
| marca | expansor `expansors/marca.ts` (migrat, P5 n'és propietari) |

### P6 · Flux de treball + biblioteca d'efectes i transicions

| ID | Fitxers nous |
|---|---|
| F1 | `lib/altaveu/render/trossos.ts` (talls a límits de clip sense transició, `finestra`, `concat -c copy`; límit `ALTAVEU_MAX_NUCLIS`) · crida des de `feina.ts` (coordinat) |
| F2 | M `motor/Descodificador.ts` (WebCodecs + mp4box.js, versió fixada) · integració a `GestorMedia` (coordinat) |
| F3 | API versions · Ed `flux/Versions.tsx` (diàleg; comparació amb `clauRender` i diferències de clips) |
| F4 | API preferències · `useDreceres(c, ops, personalitzades)` (fet) · Ed diàleg «Dreceres» editable · espais de treball (mides de panells) |
| F5 | fila especial `minimapa` (posició `dalt`) |
| F6 | `accions/marcadors.ts` (migrat) · fila `marcadors-rang` (fet) · pestanya «Marcadors» |
| F7 | API carpetes i etiquetes · `components/altaveu/mitjans/**` (propietari P6, coordinat amb `PuntMitjans`) |
| F8 | `editor/useEdicio.ts` ja desa un esborrany local: ampliar a IndexedDB (secció coordinada) |
| F9 | Ed `flux/Paleta.tsx` (diàleg registrat) + ordre `p6.paleta` (`mod+k`) llistant `ORDRES` |
| F10 | API exportacions amb `lot` · Ed diàleg d'exportació per lots |
| F11 | API `fotograma` ampliada (`exportacioEspecialSchema`) |
| F12 | `lib/altaveu/intercanvi/edl.ts`, `fcpxml.ts` (purs) |
| F13 | `VideoPreferencies.modeRendiment` → `resolUrl` del Reproductor (coordinat a `EditorAltaveu`) |
| F14 | previsualització renderitzada de trams: API `previsualitzacio` amb finestra |
| Biblioteca | `lib/altaveu/biblioteca/<id>.ts` (+ `index.ts`), shaders via `motor/registre/transicions/biblioteca.ts` (fet), render `xfade-custom` (fet) o `pixel` (`render/pixel.ts`), galeria amb llicència, autoria i **avís de fotosensibilitat** (no mostrar `risc: "alt"` sense confirmació) |
| Transicions v3 | shaders de `cataleg/transicions.ts` a `motor/registre/transicions/<id>.ts` (ports de `vf_xfade.c`) i passar-les a `fase: "mvp"` |

### P7 · Col·laboració i control

| ID | Fitxers nous |
|---|---|
| G1 | API comentaris (`app/api/altaveu/projectes/[id]/comentaris/**`) + notificació ALTAVEU a les mencions (`lib/notifications`) · Ed panell d'inspector «Comentaris» (sense selecció), fila especial `comentaris` (marques al temps), ordre `p7.comenta` (`c`) |
| G2 | API aprovació i configuració · `TRANSICIONS_APROVACIO` (fet) · comprovació `exigirAprovacio` a la creació d'exportacions FINAL (`app/api/altaveu/projectes/[id]/exportacions`, coordinat) · tornar a ESBORRANY en desar un projecte APROVAT (PATCH, coordinat) · insígnia d'estat a `components/altaveu/projectes/**` |
| G3 | API pública `/api/public/altaveu/revisio/[token]/**`, pàgina `app/share/altaveu/[token]/page.tsx`, gestió d'enllaços a `components/altaveu/exportacions/**` |
| G4 | API bloqueig (`BLOQUEIG`) · `editor/colaboracio/useBloqueig.ts` + franja d'avís i mode lectura (l'editor ja té `editable`: la lent posa `editable = false` si un altre té el bloqueig; coordinat a `EditorAltaveu`) |
| G5 | API calendari · pàgina `/altaveu/calendari` (`components/altaveu/calendari/**`, pestanya nova a la secció: coordinat amb `AltaveuApp`) |
| G6 | `lib/altaveu/render/procedencia.ts` (manifest des de l'edició expandida i els recursos) · `-metadata comment` (`comentariProcedencia`) i escriure `manifest.json` a `feina.ts` (coordinat) · API manifest |

### P8 · Manipulació directa al visor

| Peça | Fitxers |
|---|---|
| Lògica pura (geometria de nanses, imantació, escala → mida de font, aplicació al model amb les regles de fotogrames clau de l'inspector, camps numèrics, indicador) | `lib/altaveu/accions/transformacio.ts` (tests: `__tests__/altaveu-visor-transformacio.test.ts`) |
| Disposició compartida visor ↔ render (subtítols, rètols, logo) | `lib/altaveu/disposicio.ts` |
| Capa del visor `p8.transforma` (ordre 10): selecció per clic/toc de qualsevol element, caixa amb nanses a cantonades i vores (Maj: proporció/llibertat segons el tipus; Alt: des del centre), rotació (Maj: 15°), guies i imantació (Ctrl/⌘ la desactiva), fletxes (Maj ×10), pinça de dos dits, indicador de valors. Edició transitòria durant el gest (`rep.setEdicio` + `edicioTransitoria`), un sol `ed.canvia` en deixar anar | `components/altaveu/editor/visor/transformacio/{CapaTransformacio.tsx,estat.ts}` |
| Pestanya d'inspector `p8.disposicio` (camps equivalents; també dins de «Subtítols») | `components/altaveu/editor/visor/transformacio/PanellDisposicio.tsx`, `editor/registre/paquets/p8.ts` |

Regles: escalar un text o els subtítols canvia la **mida de la font** (i l'amplada màxima en la mateixa proporció); les vores laterals canvien només l'amplada màxima. Si l'escala d'un text està animada, es crea/actualitza el fotograma clau d'escala. x/y/escala/rotació segueixen `canviaPropietat` (animada → fotograma clau al capçal; si no, `transformPerFormat` del format si n'hi ha, o el valor base). Les màscares es manipulen amb la capa `p2.mascara`.

---

## 5. Fitxers compartits (no els editis sense coordinar)

**Contracte (només la coordinació):** `lib/altaveu/edicio.ts`, `temps.ts`, `escena.ts`, `base.ts`, `cataleg.ts` (els fitxers de `cataleg/` són de cada paquet), `api.ts`, `api-v3.ts`, `extensions.ts`, `capes/index.ts`, `capes/tipus.ts`, `expansors/index.ts`, `expansors/tipus.ts`, `render/registre/{index,tipus}.ts`, `motor/registre/{index,tipus}.ts`, `editor/registre/{index,tipus}.ts`, `editor/registre/base/**`, `editor/registre/paquets/base.ts`, `accions/index.ts`, `accions/comuns.ts`, `prisma/schema.prisma` i les migracions, `lib/permissions-catalog.ts`, `lib/municipi-permissions.ts`, `lib/altaveu/acces.ts`.

**Motor compartit (seccions coordinades):** `lib/altaveu/render/{planificador,filtres,feina,ass,expressions}.ts`, `components/altaveu/motor/{Compositor,Reproductor,MotorAudio,GestorMedia,CapaGrafics}.ts(x)`, `components/altaveu/editor/{EditorAltaveu,EditorContext,useEdicio,useDreceres,operacions}.ts(x)`, `timeline/Timeline.tsx`, `inspector/{Inspector,PanellsClip,PanellsProjecte}.tsx`, `visor/Visor.tsx`.

Quan una funció necessita de debò tocar-ne un (les marcades «coordinat» a §4), el canvi ha de ser **petit i localitzat** (preferiblement afegir un punt d'extensió nou en lloc de lògica pròpia) i es demana a la coordinació. Propietaris de secció: `filtres.ts` màscares/fusió/vora → P2/P3; `filtres.ts` àudio i màster → P4; `ass.ts` text ric → P5; `feina.ts` prerender/trossos/procedència → P3/P6/P7; `Compositor.ts` font `sequencia` → P3; `GestorMedia.ts` WebCodecs/proxys → P6.

**Snapshots:** els tests de `altaveu-render-planificador` i `altaveu-v3-contracte` comproven que una edició sense camps v3 produeix exactament el mateix graf que la v2. Un canvi en una secció coordinada no els ha de trencar.

---

## 6. Repartiment i ordre

| Paquet | IDs | Fitxers propis (arrel) |
|---|---|---|
| **P1** Edició per text + multicàmera + sincronització | A1-A8, C11, C12, D4 | `lib/altaveu/text/**`, `accions/text.ts`, `expansors/multicam.ts`, `extensions/p1.ts`, `editor/text/**`, `*/paquets/p1.ts` |
| **P2** Color i imatge | B1-B12 | `cataleg/color.ts`, `lib/altaveu/color/**`, `render/registre/{efectes,clips/ajust,mascares}/**`, `motor/registre/efectes/**`, `accions/color.ts`, `editor/color/**`, `*/paquets/p2.ts` |
| **P3** Moviment i muntatge | C1-C10, C13, C14 | `accions/{muntatge,sequencies}.ts`, `expansors/seguiment.ts`, `render/prerender.ts`, `render/registre/clips/{sequencia,rampa,revers}.ts`, `editor/muntatge/**`, `*/paquets/p3.ts` |
| **P4** Àudio | D1-D3, D5-D10 | `cataleg/audio.ts`, `lib/altaveu/audio/**`, `render/registre/audio/**`, `motor/registre/audio/**`, `motor/audio/**`, `accions/audio.ts`, `editor/audio/**`, `editor/gravacio/**`, `*/paquets/p4.ts` |
| **P5** Títols i gràfics | E1-E12 | `cataleg/grafics.ts`, `lib/altaveu/capes/**` (excepte index/tipus), `render/registre/clips/{forma,text-ric,…}.ts`, `motor/registre/capes/**`, `expansors/{marca,camps}.ts`, `accions/grafics.ts`, `editor/grafics/**`, `*/paquets/p5.ts` |
| **P6** Flux de treball + biblioteca | F1-F14, biblioteca, transicions v3 | `cataleg/{transicions,biblioteca}.ts`, `lib/altaveu/biblioteca/**`, `render/{pixel,trossos}.ts`, `render/registre/transicions/**`, `motor/registre/transicions/**`, `lib/altaveu/intercanvi/**`, `accions/{flux,marcadors}.ts`, `editor/flux/**`, `components/altaveu/mitjans/**` (F7), `*/paquets/p6.ts` |
| **P7** Col·laboració i control | G1-G6 | `app/api/altaveu/**` noves de G, `app/api/public/altaveu/**`, `app/share/altaveu/**`, `lib/altaveu/render/procedencia.ts`, `accions/colaboracio.ts`, `editor/colaboracio/**`, `components/altaveu/calendari/**`, `*/paquets/p7.ts` |

`*/paquets/pN.ts` = `lib/altaveu/render/registre/paquets/pN.ts`, `components/altaveu/motor/registre/paquets/pN.ts`, `components/altaveu/editor/registre/paquets/pN.ts`, `lib/altaveu/expansors/paquets/pN.ts`, `lib/altaveu/extensions/pN.ts` (i `lib/altaveu/capes/paquets/p5.ts`).

**Dependències:** P1 (C11) i P3 (C4) comparteixen les seqüències: P3 és propietari de `accions/sequencies.ts`; P1 crea les multicàmeres al seu fitxer. P6 (biblioteca) i P2 (efectes) comparteixen el camí per píxel: P6 el defineix a `render/pixel.ts`. P7 (G6) llegeix A8 de P1 (`avisosManipulacio`). P5 (E1 text ric) i P3 (C4) depenen de `render/prerender.ts` (P3).

**Ordre suggerit:** cada paquet comença pels seus fitxers propis i les rutes; les seccions coordinades es demanen d'una en una (mai dos paquets alhora al mateix fitxer compartit). Integració al final de cada paquet: `npx vitest run __tests__/altaveu`, `npx tsc --noEmit -p .` i `npx next lint --dir components/altaveu --dir lib/altaveu --dir app/api/altaveu`.

---

## 7. Verificació del contracte

- `__tests__/altaveu-v3-contracte.test.ts`: migració v2→v3 i clau de render estable, zod de capes i extensions, biblioteca, seqüències (vista, desat, duplicat, cicles), Bézier, rampes i revers, solo, expansor multicam, registres del render amb els exemples, graf idèntic a la v2 sense camps v3 i un fotograma real amb ffmpeg (forma + capa d'ajust).
- `__tests__/altaveu-v3-registres-editor.test.ts`: dreceres v2 al registre (i personalització F4), ordre v2 dels panells de l'inspector, pestanyes i eines base, registres del motor.
- `__tests__/altaveu-cataleg.test.ts`: tot efecte o transició que no és `fase: "3"` té render i previsualització (via registres).
