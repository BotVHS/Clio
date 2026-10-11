# Altaveu: rendiment de l'editor

> Fase de rendiment (un sol agent) · 2026-10-11 · Amplia `v2-pla.md` i `v3-contracte.md`.

Objectiu: que l'editor sigui fluid (60 fps a la interacció, cap bloqueig del fil principal > 50 ms) amb projectes grans en ordinadors amb **gràfica integrada**, sense canviar el comportament ni el contracte de dades.

---

## 1. Banc de proves (reproduïble)

| Peça | On | Què fa |
|---|---|---|
| Projecte sintètic gran | `lib/altaveu/rendiment/fixture.ts` (`projecteGran(op?)`) | Determinista. Per defecte: **20 pistes** (8 vídeo, 6 àudio, 6 gràfics), **386 clips**, **2.000 línies de subtítols** amb paraules, 60 marcadors, **1 h**, 897 KB de JSON. Supera expressament els límits de producte (és una prova d'estrès). |
| Bench de funcions pures | `__tests__/altaveu-rendiment.bench.ts` | `npx vitest bench __tests__/altaveu-rendiment.bench.ts --run` |
| Tests amb llindars | `__tests__/altaveu-rendiment.test.ts` | Dins de `npx vitest run __tests__/altaveu`: correcció de les utilitats noves, compartició estructural dels reducers, escalat adaptatiu i **pressupostos de temps** (generosos per a CI). |
| UI (Playwright + Chromium) | `scripts/altaveu/rendiment-ui.mjs` | Temps de fotograma (rAF), *long tasks* i memòria JS en 7 escenaris: obrir, zoom (30 passos de Ctrl+roda), desplaçament, arrossegar un clip, retallar una vora, scrub al regle i reproduir 5 s. |
| Mida del bundle | `scripts/altaveu/mida-bundle.mjs` | Aproximació sense `next build`: esbuild minificat amb *code splitting* de `EditorAltaveu.tsx` (react/next externs). Tros inicial vs. diferit. |

**Mode de prova del mock** (`components/altaveu/editor/dades-mock.ts`, només desenvolupament): `?mock=1&gran=1` obre el projecte gran; `&media=<url>` fa servir aquell fitxer (p. ex. un WebM, perquè el Chromium de Playwright no descodifica H.264) com a proxy de tots els vídeos.

Per tornar a mesurar la UI cal una ruta pública **temporal** (esborreu-la després):

```tsx
// app/share/altaveu-rendiment/page.tsx
import { Suspense } from "react";
import { EditorAltaveu } from "@/components/altaveu/editor/EditorAltaveu";
export default function P() { return <Suspense fallback={null}><EditorAltaveu id="mock" mock /></Suspense>; }
```

```bash
ffmpeg -f lavfi -i testsrc2=size=960x540:rate=30 -t 60 -c:v libvpx -b:v 1500k -g 15 public/prova.webm   # opcional
npx next dev -p 3102 &   # amb les variables d'entorn mínimes (DATABASE_URL, NEXTAUTH_SECRET, DRIVE_ROOT_PATH…)
PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.js [MEDIA=/prova.webm] \
  node scripts/altaveu/rendiment-ui.mjs http://localhost:3102/share/altaveu-rendiment sortida.json
```

**Entorn de les mesures d'aquest document**: contenidor de 4 vCPU sense GPU; Chromium 1194 *headless* amb **SwiftShader** (WebGL i ràster per programari); `next dev` (React de desenvolupament, més lent que producció). L'«abans» és el codi de la branca abans d'aquesta fase (worktree de `HEAD`) amb el mateix mock i la mateixa fixture. Els temps de fotograma inclouen el ràster i la composició per CPU de SwiftShader: són **molt** més alts que en una gràfica integrada real i tenen molt de soroll (±50 %); els indicadors fiables són les *long tasks* (fil principal) i la memòria.

---

## 2. Mesures abans / després

### 2.1 Funcions pures (projecte d'1 h, Node 22, mitjana per crida)

| Operació | Abans | Després | |
|---|---:|---:|---|
| `normalitzaEdicio` | 12,7 ms | 3,1 ms | ×4 |
| `mouClip` (un pas d'arrossegar) | 24,1 ms | 8,7 ms | ×2,8 |
| `retallaClip` (principal, ripple) | 23,2 ms | 7,5 ms | ×3,1 |
| Còpia de l'edició (`JSON.parse(JSON.stringify)` → `clonaJson`) | 12,3 ms | 2,3 ms | ×5 |
| **Historial: 150 passos d'arrossegar** | **244 MB** | **0,2 MB** | compartició estructural |
| Pedaç de desat d'un gest (`difEdicio`) | — (s'enviaven 897 KB) | 0,006 ms, < 1 KB | |
| `avaluaEscena` / `avaluaAudio` (per fotograma) | 0,066 / 0,048 ms | 0,016 / 0,016 ms | |
| `planificaRender` (10 min, 6 pistes) | — | 12 ms | referència |

### 2.2 UI: projecte gran amb mitjans sintètics (canvas)

Mitjana del temps de fotograma · fotogrames > 20 ms · *long tasks* (nombre / total / màxima) · memòria JS.

| Escenari | Abans | Després |
|---|---|---|
| Obrir (fins als blocs) | 24,9 s · 9 LT / 20,9 s (màx. 10,3 s) · 411 MB · **7.682 nodes DOM, 386 blocs** | 18,7 s · 10 LT / 15,5 s (màx. 7,3 s) · 125 MB · **2.402 nodes, 82 blocs** |
| Zoom (30 passos) | **1.665 ms** · 79 LT / **91,7 s** (màx. 9,6 s) | **141 ms** · 2 LT / 0,12 s (màx. 63 ms) |
| Arrossegar un clip | 49,6 ms · 122 tard · 64 LT / 9,7 s · 425 MB | **23,0 ms** · 42 tard · 8 LT / 0,49 s · 131 MB |
| Retallar una vora | 20,0 ms · 2 LT / 0,28 s · 490 MB | 17,5 ms · **0 LT** · 148 MB |
| Scrub al regle | 70,8 ms · 34 LT / 2,8 s | 69,8 ms · 2 LT / 0,27 s |
| Reproduir 5 s | 135 ms · 1 LT | 125 ms · 1 LT |
| Memòria final | 191 MB | **110 MB** |

### 2.3 UI: el mateix amb vídeo real (WebM descodificat pel navegador)

| Escenari | Abans | Després |
|---|---|---|
| Zoom | 1.789 ms · 82 LT / 92,7 s | 111 ms · **0 LT** |
| Arrossegar | 48,1 ms · 63 LT / 9,6 s | 23,8 ms · 11 LT / 0,65 s |
| Retallar | 20,2 ms · 2 LT | 17,5 ms · 0 LT |
| Scrub | 42,7 ms · 33 LT / 2,8 s | 85 ms · 1 LT / 0,23 s |
| Reproduir | 44,4 ms | 52,9 ms (soroll; limitat per SwiftShader) |
| Memòria final | 191 MB | 110 MB |

Lectura: el fil principal deixa d'estar bloquejat (zoom: de 92 s de *long tasks* a 0; arrossegar: de 9,7 s a 0,5 s; scrub: de 2,8 s a 0,2 s) i la memòria baixa a la meitat. Els temps de fotograma de desplaçament, scrub i reproducció d'aquest entorn els domina el ràster per programari (SwiftShader) del procés de GPU, no el JavaScript (el perfil de CPU del fil principal és > 60 % inactiu); en una gràfica integrada real aquest cost és d'un ordre de magnitud menor. El desplaçament horitzontal en aquest entorn varia entre 47 i 239 ms per fotograma *abans* i entre 68 i 155 ms *després*: els llenços de pista (§3.2) es repinten en sortir del marge, i en ràster per programari això costa més que compondre cel·les DOM ja rasteritzades; no hi ha cap *long task*.

### 2.4 Bundle de l'editor (esbuild, minificat; react/next externs)

| | Abans | Després |
|---|---:|---:|
| Tros inicial | 1.278 KB (364 KB gzip) | **1.091 KB (325 KB gzip)** |
| Diferit (a demanda) | 28 KB | 268 KB en 88 trossos |

---

## 3. Què s'ha fet i per què

### 3.1 Edició, historial i desat

- **`lib/altaveu/estructura.ts`** (nou, pur):
  - `clonaJson`: còpia profunda amb **la mateixa semàntica** que `JSON.parse(JSON.stringify())` (omet `undefined`, `NaN`→`null`, `-0`→`0`, `toJSON`), 5× més ràpida. Substitueix les còpies JSON de `edicio.ts`, `accions-edicio.ts`, `accions/comuns.ts` i `expansors/marca.ts`.
  - `comparteix(abans, després)`: **compartició estructural** (com `replaceEqualDeep`): reaprofita els subarbres iguals i retorna `abans` si no ha canviat res. Troba per `id` els elements desplaçats d'un array (inserir/eliminar clips). Semàntica JSON: les claus `undefined` no hi són.
  - `difEdicio` / `aplicaDif`: pedaç mínim entre dues versions; amb compartició estructural només recorre els camins que han canviat. `aplicaDif` rebutja camins invàlids i claus reservades (`__proto__`…).
  - `hashJson`: FNV-1a sobre JSON canònic.
- **Reducers**: `normalitzaEdicioInSitu` (sense la segona còpia) i `normalitzaDesDe(e0, propia)` = normalitza + `comparteix(e0, …)`. `muta` (accions/comuns) i els reducers de `accions-edicio.ts`, `accions/sequencies.ts` i `accions/text.ts` el fan servir: el resultat és el mateix (`normalitzaEdicio(r)` és igual a `r`, cobert per test) però els clips i pistes que no canvien **conserven la referència**, i una operació que no canvia res retorna la mateixa edició (no crea un pas d'historial buit).
- **`useEdicio`**:
  - `canvia` aplica `comparteix(s.e, fn(s.e))`: l'historial (150 passos) no duplica l'edició; els components amb `memo` saben què ha canviat per identitat.
  - L'esborrany local (localStorage + IndexedDB, F8) es desa **en temps mort** (1,5 s després de l'últim canvi, `requestIdleCallback`), no a cada moviment del ratolí (abans: `JSON.stringify` d'1 MB síncron per moviment). Es força en amagar la pestanya i a `beforeunload`. Per sobre de 400 KB només IndexedDB (localStorage és síncron i té ~5 MB).
  - **Desat per pedaç**: `PATCH /api/altaveu/projectes/[id]` accepta `edicioPedac: { ops, hash }` (`DesarProjecteInput`, additiu). El servidor l'aplica sobre l'edició desada a `revisio`, en comprova el `hash` i, si no el reprodueix, respon 422 `PEDAC_INVALID`; el client torna a enviar l'edició sencera (i ja no ho intenta més en la sessió). Després de `sobreescriu` (conflicte) s'envia sencera. El mock continua amb l'edició sencera.

### 3.2 Línia de temps

- **Virtualització horitzontal**: només es renderitzen els blocs, subtítols, transicions i marcadors d'una finestra de 3 amplades de vista al voltant del scroll, quantitzada a mitja vista (l'estat només canvia en creuar un quàntum). 386 → 82 blocs al DOM; 7.682 → 2.402 nodes.
- **`BlocClip` memoritzat** amb **manegadors estables** (un objecte que delega a la versió més recent de cada funció) i props primitives: amb la compartició estructural, arrossegar un clip només torna a pintar aquell bloc (i els que realment es mouen pel ripple). `CapcaleraPista` també és `memo`.
- **Gestos agrupats per fotograma**: arrossegar, retallar, roll, slip i fotogrames clau apliquen com a molt **un canvi per fotograma** (rAF; l'últim guanya) i es buiden en deixar anar. El zoom amb Ctrl+roda acumula els esdeveniments i fa un sol re-render per fotograma.
- **Llenços**: el **regle** és un llenç enganxat (`sticky`) que només pinta el tros visible (abans fins a 2.000 elements DOM); les **miniatures i ones** de cada pista es pinten en **un sol llenç per pista** (`LlencPista`, 2 amplades de vista: es repinta en sortir del marge, en fer zoom o si canvien els clips de la pista), en lloc d'un llenç de fins a 8.192 px per bloc que el zoom havia de tornar a assignar i pujar a la GPU a cada pas. Els blocs de vídeo/àudio són transparents i el llenç en pinta el cos.
- **Fora de React**: capçal i codi de temps del transport (escrits directament al DOM des del Reproductor), línia d'imantació (abans un re-render de tota la línia de temps per moviment) i els punts d'imantació de l'scrub (un cop per gest).

### 3.3 Visor i motor de previsualització

- **El Visor ja no es re-renderitza a cada fotograma**: només ho fan les capes que depenen de l'escena (`CapesEscena`: gràfics DOM i nanses), i encara només quan canvia la seva **firma** (`useEscena(rep, firma)`, `firmaGrafics`): durant la reproducció sense gràfics animats no hi ha cap render de React. Les galeries de miniatures d'efectes i transicions es refan quan el capçal s'atura (`useTempsQuiet`), no a cada fotograma. Els controls de propietat de l'inspector només se subscriuen al temps si la propietat està animada. `CapaRecursos` recorria tota l'edició a cada fotograma (437 ms de 5 s de reproducció en el perfil): ara és `useMemo`.
- **Compositor WebGL2**: els programes ja eren en memòria cau per clau, però el codi GLSL es generava a cada fotograma per buscar-los: ara és mandrós (només la primera vegada). Textures reutilitzades amb `texSubImage2D` si la mida no canvia. Els vídeos que reprodueixen **només es pugen quan hi ha un fotograma nou** (`requestVideoFrameCallback`; `FontMedia.perQuadre`), no a cada refresc de pantalla (un vídeo de 25 fps en 60 Hz es pujava 2,4 vegades de més). Les miniatures de la galeria ja no fan `readPixels` + bucle de gir: es pinten a la cantonada del llenç i es copien amb `drawImage`, restaurant el fotograma abans de compondre.
- **Llenç**: mida VISIBLE (px CSS) × min(DPR, 2) × escala de qualitat (`midaLlenc`), amb un màxim de **1440p** de píxels (1080p en dispositius febles). Es recalcula si canvia el DPR (zoom del navegador, una altra pantalla). Vegeu §3.7.
- **Escalat adaptatiu** (`motor/Qualitat.ts`): vegeu §3.7 «Qualitat de la previsualització».
- **Scrub instantani**: mentre un vídeo no té el fotograma demanat (seek en curs o font encara no creada), el Reproductor pinta la **cel·la del sprite de miniatures** com a substitut immediat; en arribar el fotograma real, el substitueix. Els seeks del `<video>` no s'encuen mentre n'hi ha un en curs (l'últim guanya en acabar). El Reproductor ja agrupava els seeks per fotograma i el descodificador WebCodecs (F2) ja guarda els 2 GOP darrers.
- **GestorMedia / Sincronitzador**: l'índex id → clip es calcula un cop per edició (`mapaClips`, WeakMap) i no a cada fotograma.

### 3.4 Arrencada de l'editor (code-splitting)

`components/altaveu/editor/registre/diferit.tsx` (`next/dynamic`, sense SSR, amb un esquelet que reserva l'alçada: sense salts de disseny). Es carreguen a demanda: totes les pestanyes i diàlegs poc usats dels paquets (Text, Cerca, Gràfics, Biblioteca, Marcadors, Muntatge, Seqüències, galeries d'efectes/transicions/gràfics…), els panells de Color, Àudio, Mescla, Velocitat, Corbes, Seguiment, Comentaris i Revisió, el mesclador, els scopes, la disposició de mòbil i la gravació de veu en off. Per fer-ho, la metadada d'algunes entrades del registre (p. ex. `teColor`, les entrades de P3) viu fora del component.

### 3.5 Fora del fil principal

- **Anàlisi de ritme** (D5: FFT, tempo, beats; centenars de ms per minut) en un **Web Worker** (`editor/audio/ritme.worker.ts`), amb reserva al fil principal si el worker falla.
- El LUFS ja era un AudioWorklet; els scopes llegeixen 160 px cada 100 ms (el cost és la lectura del llenç, que ha de ser al fil principal: no s'ha mogut); la cerca per paraula és al servidor.

### 3.6 Servidor

- **Proxys** (540p i 360p): sense fotogrames B, GOP de 0,5 s com abans. **No cal un proxy all-intra**: el pitjor seek són 15 fotogrames i el sprite cobreix l'espera. Qualitat: vegeu §3.7 (abans `-tune fastdecode` i CRF 27/30).
- **Mitjans immutables**: les URL dels fitxers dels recursos porten la revisió (`?v=fitxerRevisio`); amb la revisió vigent, la resposta és `private, max-age=31536000, immutable` (proxys, sprites, ones, pòsters): el navegador no torna a validar (cada validació era autenticació + consulta). Sense `v` o amb una revisió vella, el comportament d'abans (ETag).
- **Llista de projectes**: l'edició (JSON gran + validació zod) només es valida per als projectes la darrera exportació dels quals està completada o activa (és l'únic que la necessita: «desactualitzada»). Índex nou `VideoExport(projecteId, tipus, createdAt)` per a «la darrera exportació FINAL» (migració `20261113120000_altaveu_rendiment`, idempotent).
- Ja hi era i es manté: render per trossos en paral·lel amb `-threads` repartits (`trossos.ts`), preset x264 `veryfast` configurable (`ALTAVEU_PRESET`), memòria cau de pre-renders per contingut i una sola passada de normalització (una descodificació, tres codificacions).

### 3.7 Qualitat de la previsualització (oct. 2026)

Queixa: «la previsualització es veu de baixa qualitat». Causes trobades i canvis:

| Causa | Abans | Ara |
|---|---|---|
| Fitxer a mòbil | sempre el proxy de **360p** | Auto: proxy de **540p** (360p només en mode Baixa o rendiment) |
| Fitxer a l'escriptori | proxy de 540p, escalat ×2-×3 al visor | Auto: **font** normalitzada (≤ 1080p, CRF 18); 540p si el dispositiu és feble o l'escalat ha hagut de baixar al nivell 2 |
| Fotograma en pausa | el del proxy | **fitxer de més resolució** (`GestorMedia.alta`: un `<video>` mut de la font, fora del sincronitzador i de l'àudio; 2 a l'escriptori, 1 a mòbil), en substitució del proxy quan ja és al fotograma exacte; s'allibera en reproduir. També quan el visor es fa gran (pantalla completa) |
| DPR del llenç | màx. 1,5 i, a mòbil, un nivell avall (0,8) i 0,9 MP: ~1,2× efectiu en un mòbil 3× | màx. **2×**, sense començar avall; 1440p (1080p febles) |
| Escalat adaptatiu | baixava amb fotogrames a 60 Hz en pantalles de 120 Hz, en tornar d'una pausa/seek i en dispositius «febles» d'entrada | comença a **nivell 0** sempre; un fotograma és perdut si > 1,5 × refresc **i** > 20 ms; s'ignoren els 20 primers fotogrames després de play/seek, les esperes de dades, la pestanya amagada i els intervals > 250 ms; torna a pujar després de 3 finestres netes |
| Mode rendiment automàtic | als nivells 2-3 (fàcil d'activar) | només a l'**últim** nivell (0,55×): una màquina normal no hi arriba. El selector ho indica (Auto↓, en color d'avís) i es pot fixar *Completa* |
| Textures | `LINEAR` sense mipmaps: una font de 1080p en un visor de 400 px mostrejava 4 texels (dents de serra, parpelleig) | si la font és > 1,4× el llenç: `generateMipmap` + `LINEAR_MIPMAP_LINEAR` (trilineal); un sol filtrat fins al llenç (la còpia final és 1:1) |
| Color | implícit | `drawingBufferColorSpace = unpackColorSpace = "srgb"`, sense conversions de gamma als shaders (valors sRGB codificats, com el render d'ffmpeg): sense gamma doble |
| Proxys del servidor | CRF 27 (540p) / 30 (360p) i `-tune fastdecode` (**sense filtre de desbloqueig**: blocs visibles) | CRF **23 / 25**, `-tune film`, escalat **lanczos**, AAC 128/96 kbps. Els descodificadors per maquinari no noten la diferència de cost |

**Selector de qualitat** (capçalera del visor; a mòbil, a la cantonada del visor), desat a les preferències (`qualitatPrevisualitzacio`, `/api/altaveu/preferencies`):

- **Auto** (per defecte): màxima qualitat; baixa només amb pèrdues reals i torna a pujar.
- **Completa**: llenç a 1× (DPR fins a 2×), font a la reproducció i en pausa, sense adaptació.
- **Mitja**: llenç a 0,75×, proxy de 540p.
- **Baixa**: llenç a 0,5×, proxy de 360p, sense efectes cars.
- **Mode rendiment** (casella del mateix menú): força el 360p i el llenç a 0,6× en mode Auto.

Canviar de mode recarrega els mitjans (la tria de fitxer és a `resolUrl` → `triaUrlVideo`, pura i amb tests a `__tests__/altaveu-mobil-qualitat.test.ts`). L'exportació no canvia mai.

**Proxy de 720p**: no s'ha afegit. Amb la font normalitzada (≤ 1080p) a l'escriptori i el fotograma en pausa del fitxer gran, un tercer proxy només estalviaria descodificació en màquines que ja fan servir el de 540p; costaria una codificació més per recurs i un camp nou a `VideoRecurs`. Es pot reconsiderar si les mètriques d'escalat (Auto↓) ho demanen.

### 3.8 Àudio: «de vegades es veu però no es sent» (oct. 2026)

Causes trobades (tests a `__tests__/altaveu-audio-mut.test.ts`):

1. **Volum 0 heretat** (la principal, intermitent): en pausa, abans de crear l'AudioContext, el camí de reserva posava `element.volume = 0` (guany en pausa); en fer play l'element passava per WebAudio però el volum de l'element (que multiplica abans del `MediaElementSource`) es quedava a 0. Només els elements creats abans del primer play quedaven muts. Ara, en encaminar-lo: `volume = 1` i `muted = false`; els elements nous comencen nets (`muted`, `volume`, `playbackRate`).
2. **Rellotge lligat a un context suspès**: el rellotge feia servir `AudioContext.currentTime` encara que el context fos suspès (autoplay, iOS «interrupted»): el vídeo es quedava quiet o, amb seeks, avançava a salts sense so. Ara el rellotge només fa servir l'AudioContext mentre SONA (`statechange`), si no `performance.now()`.
3. **Política d'autoplay**: el context es crea i es reprèn dins del gest (play, clic, espai, toc); a més, qualsevol `pointerdown`/`touchend`/`keydown`/`click` a la pàgina (captura) el reprèn si s'ha suspès; en tornar a la pestanya (`visibilitychange`, `pageshow`) es prova de reprendre. Si `play()` amb so és refusat (`NotAllowedError`), l'element continua en silenci i el visor mostra **«Toca per activar el so»** (després de 450 ms, sense parpelleig); el toc el desmuta.
4. **Límit de descodificadors a mòbil** (2): comptava també els `<audio>`; la música sota dues capes de vídeo quedava en pausa. Ara només compten els vídeos.
5. **Seeks que persegueixen el capçal**: si un seek trigava > 0,3 s, el sincronitzador en demanava un altre a cada fotograma i l'àudio no arrencava mai. Ara no s'encua cap seek mentre n'hi ha un en curs i s'apunta endavant la latència de l'últim.
6. **Solo dins d'una seqüència niada**: `aplanaPerMitjans` copiava el `solo` de la pista interna a l'edició de fora i silenciava tot el projecte. Ara es tradueix en silenci de les germanes de dins.
7. **Guanys no finits** (corbes, volum −∞, NaN): `guanySegur` els talla a [0, +24 dB]; un NaN feia petar `setTargetAtTime` dins del bucle de pintat.
8. **Graf vell**: si l'AudioContext s'ha tancat, es torna a crear el graf i els elements connectats al vell es recreen (un element no es pot connectar a dos contextos); els elements alliberats es desconnecten (`MotorAudio.oblida`). `createMediaElementSource` una sola vegada per element.

Diagnosi en desenvolupament: `window.__altaveuAudio()` (estat del context, pic del màster en dBFS, i per element: `muted`, `volume`, `paused`, `readyState`, guany) i un indicador `àudio:<estat> · n/m el · pic` a la capçalera del visor.

### 3.9 Mòbil: línia de temps tàctil (oct. 2026)

`editor/mobil/gestos.ts` (pur, tests a `__tests__/altaveu-mobil-gestos.test.ts`) + `TimelineMobil.tsx`, amb Pointer Events i sense hover:

- Una fila per pista (≥ 44 px): visuals a dalt, principal, i **totes les pistes d'àudio** a sota amb ona i botó de silenci fix a l'esquerra.
- Un dit: scroll natiu (`touch-action: pan-x pan-y`); si es mou > 10 px abans de 420 ms és scroll i el clip no es toca.
- **Pressió llarga** (420 ms, vibració de 15 ms): deixar anar obre el **menú contextual** (dividir, duplicar, velocitat, volum, silenciar, efectes, enllaçar/desenllaçar, pista de sobre/sota, propietats, selecció múltiple, eliminar); moure **arrossega** el clip en el temps i entre pistes, amb auto-scroll a les vores (56 px) i imantació (12 px) al capçal, a les vores dels clips i a 0. Durant l'arrossegament `touchmove` es cancel·la (listener no passiu).
- **Nanses de retall** de 44 px (meitat fora del clip; en clips curts no es trepitgen), `touch-action: none`.
- **Pinça** amb dos dits: zoom (6-400 px/s), anul·la qualsevol gest d'un dit.
- **Fulls inferiors** en lloc de la línia de temps (ja no tapen el visor, que s'encongeix).
- **Selecció múltiple** des del menú: un toc afegeix o treu; barra amb Duplica, Enllaça, Elimina, Fet.

---

## 4. Descartat o pendent

- **zod al bundle del client** (~300 KB minificats del tros inicial): els esquemes de l'edició i de les capes del registre es construeixen en importar els mòduls. Treure'l vol dir partir `edicio.ts` (fitxer del contracte) i les definicions de capes; en producció, zod probablement ja és a la memòria cau per altres pàgines de Clio. Pendent.
- **Lottie i GLSL de la biblioteca a demanda**: els pintors (`lib/altaveu/capes/pintura`) i el catàleg són síncrons i compartits amb el render del servidor; caldria un registre asíncron. ~40 KB. Pendent.
- **Compositor en un worker (OffscreenCanvas)**: els vídeos (`HTMLVideoElement`) no es poden passar a un worker sense `VideoFrame`/WebCodecs per a tots els camins; el guany en gràfica integrada és petit comparat amb el risc.
- **Mutació amb còpia sota demanda (tipus immer)** als reducers: reduiria `mouClip` a < 1 ms en projectes d'1 h, però vol reescriure ~100 reducers i la normalització; amb la compartició estructural i 1 canvi per fotograma ja cap al pressupost.
- **`filter_complex` més simple** per a projectes trivials (un sol clip sense efectes → còpia del tram): guany només en casos que ja són ràpids.

---

## 5. Pressupostos i pautes (per mantenir-ho)

Pressupostos (fixture d'1 h; els tests en comproven versions generoses):

| Mesura | Pressupost |
|---|---|
| Un pas d'un gest (reducer + `comparteix`) | ≤ 16 ms (avui ~9 ms) |
| `avaluaEscena` per fotograma | ≤ 0,5 ms |
| *Long task* en interaccions habituals (arrossegar, retallar, zoom, scrub) | cap > 50 ms en producció; ≤ 100 ms amb React de desenvolupament |
| Blocs al DOM | proporcional a la vista, no al projecte |
| Memòria de l'historial | proporcional als canvis, no a passos × mida |
| Tros inicial de l'editor | ≤ 1,1 MB minificat (esbuild, `scripts/altaveu/mida-bundle.mjs`) |

Pautes:

1. **Reducers**: sempre `const e = clona(e0); …; return normalitzaDesDe(e0, e)` (o `muta`). Mai `JSON.parse(JSON.stringify())` sobre l'edició; fes servir `clonaJson`.
2. **No trenquis la identitat**: si un canvi no toca una pista o un clip, que no en creï una còpia (spread només del camí que canvia). `memo` i el pedaç de desat en depenen.
3. **Res que depengui del temps del capçal dins de React** si es pot evitar: subscriu-te a `rep.subscriu` i escriu al DOM, o fes servir `useTemps(rep, fps, actiu)` amb `actiu` només quan cal, `useEscena(rep, firma)` amb firma, o `useTempsQuiet`.
4. **Gestos**: estat transitori en refs; un canvi per fotograma (rAF) i `ed.tancaGrup()` en deixar anar.
5. **Llistes llargues** (blocs, subtítols, marcadors): virtualitzades amb la finestra de la línia de temps.
6. **Res pesat al fil principal** (> 50 ms): a un Worker (vegeu `ritme.worker.ts`) o trossejat.
7. **Components nous del registre** que no calen per obrir l'editor: `diferit(() => import(...))`, i la metadada (`disponible`, `visible`) en un mòdul lleuger.
8. **GPU**: res de `readPixels` en el camí de pintat; textures per font reutilitzades; programes per clau amb el GLSL mandrós; res de textures flotants obligatòries.
9. Abans de tancar un canvi que toqui l'editor o el motor: `npx vitest run __tests__/altaveu`, el bench i, si toca la UI, `scripts/altaveu/rendiment-ui.mjs`.
