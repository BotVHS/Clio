# Altaveu · Biblioteca pròpia d'efectes i transicions

> Recerca tècnica (octubre 2026). Abast: d'on surten les transicions i els efectes, quina llicència tenen, com s'executa el **mateix** shader GLSL a l'editor (WebGL2) i al render del servidor (CPU sense GPU dedicada, `node:20-alpine` + `apk add ffmpeg`), quin ffmpeg porta realment la imatge i com es presenta la biblioteca de manera accessible.
> Restriccions de partida: cap servei de pagament, cap IA ni RunPod, cap GPU al servidor.
> Aquest document no canvia cap codi de producció. Es fa sobre el contracte v3 que ja hi ha a l'arbre de treball (`lib/altaveu/cataleg/biblioteca.ts`: `EntradaBiblioteca`, referències `bib:<id>`; `lib/altaveu/render/registre/tipus.ts`: camins `xfade` i `pixel`).

---

## 0. Resum i recomanació

1. **Font principal: [gl-transitions](https://github.com/gl-transitions/gl-transitions)** (paquet npm `gl-transitions@1.74.0`). Té **125 transicions**: 123 MIT, 1 BSD-2 (`StereoViewer`) i 1 BSD-3 (`InvertedPageCurl`). Les fan 63 autors i 87 tenen paràmetres. Es poden redistribuir dins del repo si es conserven l'avís de copyright i el text de la llicència. Dues necessiten una textura externa (`luma`, `displacement`). Les **125 compilen** tant en GLSL ES 1.00 (headless-gl) com en GLSL ES 3.00 (el dialecte de WebGL2 de l'editor) amb un embolcall de 4 línies. Està verificat.
2. **Render al servidor: Mesa llvmpipe (OpenGL ES 3.x per CPU) amb EGL *surfaceless***. És un petit binari auxiliar en C (`altaveu-gl`, unes 150 línies) que llegeix fotogrames RGBA d'ffmpeg per un pipe, executa **exactament el mateix GLSL** que l'editor i torna els fotogrames a ffmpeg. No necessita X, ni GPU, ni Chromium. Mesures (4 vCPU Xeon a 2,1 GHz): **15-21 ms per fotograma** en transicions típiques (Swirl, Dreamy) a 1080×1920 i a 1920×1080. El cas pitjor (CrossZoom, 82 mostres per píxel) va a 250-270 ms per fotograma. Costa unes **+222 MB** a la imatge (`mesa-egl mesa-gles mesa-dri-gallium`, gairebé tot és `llvm21-libs`).
3. **Les expressions `xfade=custom` no serveixen per a res que no sigui trivial.** Han funcionat per a Swirl (amb `a0(x,y)` s'hi pot mostrejar qualsevol punt), però van a **~6 s per fotograma**. Fins i tot el `glitch` actual del catàleg (sense mostreig desplaçat) va a **1,75 s per fotograma** a 1080×1920, uns 100 vegades més lent que el mateix shader amb llvmpipe. Recomanació: deixar `xfade` per a les 58 transicions natives i fer passar per GL tot el que sigui `custom` (també `glitch`).
4. **Descartats per al servidor:**
   - JS per píxel: 7-11 vegades més lent que llvmpipe, i caldria un transpilador.
   - CanvasKit/SkSL en WASM: 1,8-58 s per fotograma.
   - Chromium + SwiftShader: +615 MB, i el pas de fotogrames és car.
   - headless-gl: és l'alternativa B, ràpida, però demana Xvfb i només fa WebGL1. A més, el seu binari «linuxmusl» està enllaçat contra glibc (`GLIBC_2.34`), de manera que a Alpine caldria compilar ANGLE.
5. **ffmpeg real de la imatge.** `node:20-alpine` és **Alpine 3.23**, que porta **ffmpeg 8.0.1** (no la 6.1 que diu el pla, §6.2). Hi ha `libvidstab`, `libass`, `lv2`, `ladspa`, `libplacebo`, `zimg`, `freetype`, `fontconfig`, `fribidi` i `harfbuzz`. **No hi ha `librubberband` ni `frei0r`.** Alternatives: `atempo` (0,5-100, ordres en temps d'execució) per a les rampes de velocitat, `asetrate`+`aresample` per al to, i `vidstab` (que sí que hi és) o `deshake` per estabilitzar.
6. **Accessibilitat.** La galeria ha de tenir:
   - una miniatura animada generada un sol cop amb el mateix renderitzador, i un pòster estàtic si l'usuari demana moviment reduït;
   - cerca amb sinònims en català, categories, favorits i recents;
   - **classificació de fotosensibilitat** a cada entrada, calculada automàticament i revisada a mà;
   - un avís en aplicar o exportar una transició de risc alt;
   - navegació completa amb teclat.

---

## 1. Punt de partida

- El catàleg actual (`lib/altaveu/cataleg.ts`) té les transicions natives d'`xfade` (`fos`, `llisca-*`, `cortina-*`, `zoom`, `cercle`, `dissol`, `desenfoca`, `pixelat`) i un `glitch` amb `xfade=custom`. També hi ha efectes fets amb filtres d'ffmpeg (`efectes-ffmpeg.ts`) i els ports GLSL d'aquests filtres per a la previsualització (`components/altaveu/motor/shaders/*.ts`).
- El contracte v3 de biblioteca ja defineix el següent:
  - `EntradaBiblioteca`, amb `glsl`, `convencio` (`gl-transitions` | `altaveu-transicio` | `altaveu-efecte`), `uniforms: ParamDef[]`, `render: ("xfade-custom" | "ffmpeg" | "pixel")[]`, `llicencia`, `autoria`, `fotosensibilitat` i `cost`;
  - al registre de render, `TransicioPixel(a, b, progres, params, sortida)` i `EfectePixel`, que són síncrons i treballen sobre `Fotograma` RGBA8. El comentari diu que el camí «pixel» està «encara per decidir». **Aquest document el decideix:** el camí «pixel» s'implementa amb GL per CPU (§4). La interfície es manté, però el treball es fa per lots de fotogrames en un procés auxiliar.

---

## 2. Col·leccions obertes: llicències i idoneïtat

| Font | Llicència (verificada) | Elements | Qualitat i observacions | Es pot redistribuir al repo? |
|---|---|---|---|---|
| **gl-transitions** (`gl-transitions@1.74.0`, repo actiu: últim *merge* el 10/10/2026) | Repo MIT («Copyright (c) 2017-present gl-transitions contributors»). Cada fitxer té una capçalera `// License:`: **123 MIT, `InvertedPageCurl` BSD-3 (Hewlett-Packard), `StereoViewer` BSD-2 (Ted Schundler)**. | **125** transicions; 87 amb paràmetres (`uniform float x; // = 0.4`, `// @range(0, 1)`) | Molt bona. Convenció estable (`vec4 transition(vec2 uv)`, `getFromColor`, `getToColor`, `progress`, `ratio`). El JSON del paquet porta autor, llicència, descripció, *tags*, paràmetres i textures. El repo genera renders de referència amb headless-gl i un port a SkSL. **Les 125 compilen en ES 1.00 i ES 3.00.** `luma` i `displacement` necessiten una textura extra. | **Sí.** Cal copiar el text MIT i el BSD corresponent, i conservar l'autor de cada fitxer. |
| ffmpeg `xfade` (natiu) | LGPL/GPL (codi d'ffmpeg; només el fem servir) | **58** transicions a ffmpeg 8.0 | Ràpides (27-42 ms per fotograma, x264 inclòs). Les fórmules ja estan portades a GLSL al motor. | No cal redistribuir res. |
| **pixi-filters** (`pixi-filters@6.1.5`) | **MIT** (Mathew Groves, Chad Engler) | **39** filtres: adjustment, advanced-bloom, ascii, bevel, bloom, bulge-pinch, color-gradient, color-map, color-overlay, color-replace, convolution, cross-hatch, crt, dot, drop-shadow, emboss, glitch, glow, godray, grayscale, hsl-adjustment, kawase-blur, motion-blur, multi-color-replace, old-film, outline, pixelate, radial-blur, reflection, rgb-split, shockwave, simplex-noise, tilt-shift, twist, zoom-blur… | Bona, moderna (WebGL2/WebGPU). Els shaders depenen de l'estructura de Pixi i cal adaptar-los a `vec4 efecte(vec2 uv)`. | Sí (MIT). |
| **glfx.js** (evanw) | **MIT** (Evan Wallace, 2011) | Uns 20 filtres: brightness/contrast, hue/saturation, vibrance, denoise, unsharp mask, noise, sepia, vignette, zoom blur, triangle blur, tilt shift, lens blur, swirl, bulge/pinch, ink, edge work, hexagonal pixelate, color halftone, dot screen | Clàssica i senzilla, GLSL ES 1.00. Bona base per a efectes de color i de distorsió. | Sí (MIT). |
| **three.js** `examples/jsm/shaders` | **MIT** | 54 fitxers. Per al vídeo serveixen: BleachBypass, BrightnessContrast, ColorCorrection, Colorify, DigitalGlitch, DotScreen, Film, Halftone, HueSaturation, Kaleido, Mirror, RGBShift, Sepia, Sobel, Technicolor, TiltShift, Vignette, TriangleBlur, ACES/tone mapping… | Bona. Cal adaptar els uniforms. | Sí (MIT). |
| **GPUImage** (Brad Larson, v1) | **BSD-3** | Més de 100 filtres (GLSL ES 1.00 dins de fitxers Obj-C) | Molt completa per a correcció de color i estilitzats clàssics. Cal extreure les cadenes GLSL. | Sí (BSD-3, amb l'avís). |
| pmndrs/postprocessing | **Zlib** | Uns 30 efectes | Pensats per a 3D. Pocs de útils per a vídeo pla. | Sí, però és de poc interès. |
| **lygia** | **Prosperity Public License 3.0** (ús no comercial; prova comercial de 30 dies) + Patron | Centenars de funcions | Excel·lent tècnicament. | **No: descartada.** No és una llicència lliure (OSI/FSF) i no es pot garantir l'ús de Clio. |
| Shadertoy | Per defecte **CC BY-NC-SA 3.0** (si l'autor no diu el contrari) | Milers | Llicència variable i sovint no comercial. | **No: descartada.** Un cas concret amb llicència MIT explícita podria entrar com a excepció documentada. |
| editly / ffmpeg-concat | MIT | — | No són col·leccions. Són **precedents**: tots dos renderitzen gl-transitions en Node amb headless-gl per a vídeo exportat. | — |
| **LUTs pròpies** (`public/altaveu/luts`) | **CC0** (generades per Clio) | 5 | Ja n'hi ha. Recomanació: **generar-ne més** cuinant cadenes de filtres d'ffmpeg (`haldclutsrc` → `curves=preset=vintage|cross_process|…`, `colorbalance`, `colortemperature`, `hue`) a `.cube`. El resultat és nostre (CC0). A la previsualització s'apliquen com a textura 3D i al render amb `lut3d`, i coincideixen. | Sí. |
| RawTherapee Film Simulation (HaldCLUT, Pat David et al.) | Segons RawPedia és **CC BY-SA 4.0**, però **no ho he pogut verificar**: la pàgina retorna una protecció anti-bots. | Unes 300 | Molt bona (simulació de pel·lícula). | Possible amb atribució i *share-alike* sobre els fitxers LUT. **Cal verificar-ho a mà abans d'importar-les.** |
| G'MIC CLUTs, ISF (Vidvox), «free LUT packs» comercials | Llicències no clares o mixtes | — | — | **No**, mentre no hi hagi una llicència explícita per element. |

**Selecció inicial proposada de gl-transitions.** Unes 35 entrades. Les equivalents a una transició nativa d'`xfade` (fade, wipe*, slide*, circleopen, pixelize…) queden fora, perquè la nativa és unes 20 vegades més barata.

- **Distorsió**: Swirl, Dreamy, DreamyZoom, crosswarp, directionalwarp, ripple, WaterDrop, morph, LinearBlur, CrossZoom (*cost 5*).
- **3D i paper**: cube, doorway, Fold, BookFlip, InvertedPageCurl (BSD-3), GridFlip, SimpleFlip, swap.
- **Formes**: heart, StarWipe, PolkaDotsCurtain, angular, pinwheel, ZoomInCircles, hexagonalize, Mosaic, TilesWave, windowslice, squeeze.
- **Color i llum**: colorphase, burn (*flaix*), Overexposure (*flaix*), fadegrayscale, HSVfade.
- **Retro**, només amb avís: GlitchMemories, parametric_glitch, old_tv_lost_signal, StaticFade, TVStatic.
- **Fora de la primera tanda**:
  - FilmBurn i StripDatamoshGlitch, perquè **no superen** l'anàlisi de flaixos (§9);
  - `luma` i `displacement`, perquè caldria crear textures pròpies CC0;
  - StereoViewer, que no té interès.

---

## 3. Executar el mateix GLSL al servidor sense GPU: opcions i mesures

### 3.1 Metodologia

- **Màquina**: 4 vCPU Intel Xeon a 2,1 GHz i 15 GB de RAM. És un contenidor sense GPU; llvmpipe fa servir LLVM 20 amb vectors de 256 bits.
- **Entrades**: fotogrames RGBA8 sintètics (`testsrc2` i `smptehdbars`).
- **Transicions**: Swirl, Dreamy i CrossZoom, sense modificar.
- **Què es mesura**: el temps per fotograma de transició, incloent-hi la pujada de les textures A i B i la lectura (`readPixels`) del resultat. Els scripts són a l'annex.

### 3.2 Resultats (ms per fotograma)

| Opció | Swirl 1080×1920 | Dreamy 1080×1920 | CrossZoom 1080×1920 | Swirl 1920×1080 | Dreamy 1920×1080 | CrossZoom 1920×1080 |
|---|---|---|---|---|---|---|
| **EGL *surfaceless* + llvmpipe** (prototip C, GLSL ES 3.00), només GL | **19,8** | **17,2** | 270,9 | **18,7** | **21,3** | 250,2 |
| headless-gl 8.1.6 (ANGLE → GLX → llvmpipe, Xvfb), només GL | 19,6 | 18,2 | 170,0 | 14,9 | 14,6 | 161,1 |
| headless-gl **d'extrem a extrem** (2 descodificadors ffmpeg → GL → x264 veryfast; 30 fotogrames, arrencada inclosa) | 98 | 112 | 312 | 83 | 85 | 303 |
| EGL d'extrem a extrem (un ffmpeg amb `vstack`+`vflip` → GL → x264; canonada sense optimitzar) | 202 | 167 | 421 | 192 | 109 | 292 |
| Referència: `xfade=fade` natiu (x264 inclòs) | 42 | — | — | 27 | — | — |
| Chromium headless + SwiftShader (WebGL2), només GL | 175 | 140 | 1.198 | 124 | 81 | 685 |
| … més E/S navegador ↔ Node (fetch de 2×8 MB i POST de 8 MB) | +865 | +579 | +694 | +481 | +465 | +474 |
| JS per píxel (port a mà, 4 *worker_threads*, `SharedArrayBuffer`, bilinear) | 161 | 108 | 1.852 | 211 | 131 | 2.236 |
| CanvasKit WASM (SkSL del paquet gl-transitions, ràster CPU, 1 fil) | 2.469 | 1.761 | 57.634 | 2.402 | — | (avortat) |
| `xfade=transition=custom:expr=…` (Swirl amb `a0()/b0()`, gbrp, mostreig al veí més proper) | **~6.300** | — | — | **~5.950** | — | — |
| `xfade=custom` amb el `glitch` actual del catàleg (sense mostreig desplaçat) | ~1.750 | — | — | — | — | — |

### 3.3 Avaluació de cada opció

**a) Expressions `xfade=custom`.**
- Què admet: `a0..a3(x,y)` i `b0..b3(x,y)`, és a dir, mostrejar **qualsevol punt** d'A o de B per pla (verificat al codi de `vf_xfade.c` 8.0 i provat amb Swirl), a més de `X`, `Y`, `W`, `H`, `P` i `PLANE`, i variables `st/ld`.
- Limitacions:
  - només hi ha mostreig al veí més proper (`getpix` trunca), així que les distorsions surten amb serrat;
  - cal escriure l'expressió per pla, i amb `yuv420p` els plans de croma tenen una altra mida, cosa que obliga a convertir a `gbrp`;
  - no hi ha bucles, de manera que CrossZoom és impossible;
  - no hi ha textures externes;
  - l'expressió s'interpreta per píxel i per pla, i és **centenars de vegades més lenta** que GL.
- Ús recomanat: cap més enllà del que ja hi ha. Es recomana **migrar també `glitch`** al camí GL: avui una transició glitch de 0,5 s a 1080×1920 costa uns 26 s de render.

**b) headless-gl (npm `gl`).**
- Ràpid (és llvmpipe), però:
  1. només ofereix WebGL **1**, i la biblioteca hauria de limitar-se a ES 1.00 al servidor;
  2. necessita **X**: sense `DISPLAY` retorna `null`, així que cal Xvfb;
  3. el binari precompilat `linuxmusl-x64` **no és musl**: demana `libc.so.6` i `GLIBC_2.34` (està compilat a Ubuntu). A Alpine caldria compilar ANGLE amb node-gyp, cosa lenta i fràgil.
- Mida: `xvfb mesa-dri-gallium mesa-gl libx11 libxext` suma uns 234 MB per sobre d'ffmpeg.
- Queda com a **alternativa B** (§4.6).

**c) Transpilar GLSL a JS.**
- Rendiment real: 108-211 ms per fotograma amb un port escrit a mà i optimitzat (4 fils), i 1,9-2,2 s en el cas de CrossZoom. És a dir, 7-11 vegades més lent que llvmpipe.
- Un transpilador genèric, amb `vec4` com a objectes, seria pitjor.
- A més, caldria mantenir un transpilador de GLSL. **Descartat.**

**d) Chromium headless (Playwright) amb SwiftShader.**
- A Alpine, `chromium` suma uns 615 MB (`chromium` 289 MB + `llvm21-libs` + `mesa` + gtk…).
- La part de GL és 2-6 vegades més lenta que llvmpipe.
- Passar fotogrames de 8 MB entre Node i la pàgina costa 0,5-0,9 s per fotograma si es fa de manera ingènua.
- És útil **només en CI**, per comparar la previsualització real amb el render. **Descartat per a producció.**

**e) WebAssembly i altres.**
- CanvasKit (SkSL interpretat a CPU): de 1,8 a 58 s per fotograma. **Descartat.**
- `libplacebo` d'ffmpeg (està activat a Alpine) amb Vulkan per CPU (lavapipe, `mesa-vulkan-swrast`, uns 244 MB):
  - només admet *user shaders* d'mpv (un sol input, dialecte *hook*), així que no serveix per a transicions A/B;
  - té interès per a escalat i *debanding* d'alta qualitat;
  - **no recomanat** com a camí principal.
- Ni OSMesa (eliminat a Mesa 25.1) ni un SwiftShader independent aporten res respecte d'EGL *surfaceless*.

**Opció escollida: EGL *surfaceless* + llvmpipe.**
- Té el mateix rendiment que headless-gl.
- **Admet GLSL ES 3.00/3.20**, el mateix dialecte que el WebGL2 de l'editor.
- No necessita X ni ANGLE, i es compila contra els paquets oficials d'Alpine (`mesa-dev`).
- `GL_RENDERER`: `llvmpipe (LLVM 20.1.2, 256 bits) | OpenGL ES 3.2 Mesa 25.2.8`. A Alpine 3.23 seria Mesa 25.2.7 amb LLVM 21.

---

## 4. Recomanació: renderitzador auxiliar `altaveu-gl`

### 4.1 Què és

Un binari C petit (unes 150-250 línies) que fa el següent:
1. Inicialitza EGL amb `EGL_PLATFORM_SURFACELESS_MESA`, un context GLES 3 i un FBO RGBA8.
2. Llegeix d'una línia JSON a stdin el shader (la font de l'entrada de biblioteca ja embolcallada), els uniforms, la mida, el nombre de fotogrames i la corba de progrés.
3. Llegeix per stdin, per a cada fotograma, **un sol bloc RGBA de W×2H** amb A a dalt i B a baix, tal com el produeix un únic ffmpeg amb `[a][b]vstack,vflip,format=rgba`. Per als efectes, el bloc és d'un sol fotograma W×H.
4. Per a cada fotograma: `glTexSubImage2D` ×2, `progress = i/(N−1)` (o la corba), dibuix, `glReadPixels`, i el resultat a stdout.
5. ffmpeg el torna a codificar com a segment intermedi (`-c:v ffv1` o x264 amb `-qp 0`, o directament el *mezzanine* que faci servir el planificador).

El prototip funcional és a l'annex A: compila amb `gcc -O2 altaveu-gl.c -lEGL -lGLESv2`. Les 125 gl-transitions hi compilen.

### 4.2 Integració amb el planificador (finestres pre-renderitzades)

- Per a cada transició `bib:*` amb `render` = `pixel`, el planificador **pre-renderitza només la finestra de la transició**: la durada D al voltant del tall, és a dir, D×fps fotogrames. El resultat és un clip curt que substitueix el tram solapat. La resta del graf continua amb `xfade` nul o concatenació.
  - És el mateix que ja preveu el comentari de `ImplTransicioRender` («el planificador pre-renderitza la finestra de la transició»).
  - Cost: 0,5-1 s de transició equival a 15-30 fotogrames, uns **0,3-0,6 s de CPU per transició simple** i 4-8 s per a CrossZoom.
- Per als **efectes** `bib:*` que no tenen implementació ffmpeg, cal pre-renderitzar **tot el clip** afectat. Cost aproximat: 20 ms × fotogrames, és a dir, 18 s per 30 s de 1080p a 30 fps. Es marquen amb `cost: 3` o `5` i s'avisa a la UI. **Regla**: un efecte que es pot fer amb filtres d'ffmpeg sempre es fa amb ffmpeg (`render: ["ffmpeg"]`) i el seu GLSL queda com a port per a la previsualització, com avui. GL només es fa servir per als estilitzats que ffmpeg no sap fer.
- La interfície síncrona `TransicioPixel` / `EfectePixel` es pot conservar com a **especificació**, però la implementació real és per lots: `renderitzaFinestraGL({ entrada, params, w, h, fps, fonts: [A, B], desti })`. Seria `lib/altaveu/render/gl.ts`, encarregat de llançar el procés, fer de canonada i recollir errors.

### 4.3 Robustesa i determinisme

- **Aïllament**: un procés auxiliar per finestra, amb temps límit (`AbortSignal`, com `CtxPrerender.signal`). Un shader defectuós pot fer caure llvmpipe. Per exemple, `DoomScreenTransition` amb `uniform int bars` = 0 provoca una divisió entera per zero i un *segfault*, que s'ha reproduït. **Sempre s'han de passar tots els uniforms amb el valor per defecte**, s'han de validar els rangs amb `ParamDef` i, si el procés falla, es fa servir un fos (`xfade=fade`) com a reserva i es registra l'error.
- **Variables d'entorn**:
  - `GALLIUM_DRIVER=llvmpipe` i `LIBGL_ALWAYS_SOFTWARE=1`, per a un render determinista encara que el contenidor vegi `/dev/dri`;
  - `LP_NUM_THREADS=<nuclis/2>`, per conviure amb x264;
  - `MESA_SHADER_CACHE_DIR=/tmp/mesa`.
- **GPU integrada (opcional, fora de les restriccions per defecte)**: `mesa-dri-gallium` ja porta `iris`. Si algun dia es passa `/dev/dri` al contenidor, n'hi ha prou de treure `LIBGL_ALWAYS_SOFTWARE` per accelerar sense canviar codi.
- **Fidelitat amb el navegador**:
  - tots dos costats fan servir float32 IEEE, `highp` i mostreig bilinear amb `CLAMP_TO_EDGE`;
  - les diferències esperables vénen dels *hash* `fract(sin(x)*43758.5453)` (com reconeix el mateix projecte gl-transitions amb `noise-only`) i de l'arrodoniment de 8 bits;
  - es documenta a cada entrada amb `fidelitat: "exacta" | "soroll"`.
- **Orientació**: GL té l'origen a baix. ffmpeg aplica `vflip` a l'entrada i a la sortida, igual que ho fa el prototip, verificat amb captures.

### 4.4 Dockerfile (proposta, sense aplicar)

```dockerfile
# Etapa de compilació del renderitzador GL (petita)
FROM node:20-alpine3.23 AS glbuild
RUN apk add --no-cache build-base mesa-dev
COPY tools/altaveu-gl/altaveu-gl.c /src/
RUN gcc -O2 -o /src/altaveu-gl /src/altaveu-gl.c -lEGL -lGLESv2

# Etapa runner: afegir-hi
RUN apk add --no-cache ffmpeg mesa-egl mesa-gles mesa-dri-gallium
COPY --from=glbuild /src/altaveu-gl /usr/local/bin/altaveu-gl
ENV GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1
```

- **Mida**: el tancament de dependències calculat amb l'APKINDEX d'Alpine 3.23 és de 129 MB per a `ffmpeg` sol i de 351 MB per a `ffmpeg mesa-egl mesa-gles mesa-dri-gallium`. És a dir, **+222 MB instal·lats** (`llvm21-libs` 179 MB, `mesa` 42 MB) i uns 65 MB comprimits.
- **Nota**: `node:20` va arribar a la fi del suport l'abril de 2026 (l'última etiqueta `20-alpine` és del 15/04/2026). Convé fixar `node:20-alpine3.23` o, millor, passar a `node:22-alpine3.23` o `node:24-alpine3.23`, que porten el mateix ffmpeg i el mateix Mesa.

### 4.5 Paral·lelisme i cost a la cua

- llvmpipe ja és multifil. Amb una feina de render a la vegada, n'hi ha prou de fer un procés `altaveu-gl` per finestra, en sèrie.
- Exemple: un vídeo de 60 s amb 6 transicions de biblioteca de 0,5 s afegeix uns 2-4 s de CPU.

### 4.6 Alternativa B (si EGL *surfaceless* donés problemes a Alpine)

- Primera opció: headless-gl amb `Xvfb :99 -screen 0 64x64x24 -nolisten tcp`, llançat sota demanda, i una etapa de compilació d'`npm i gl --build-from-source` a Alpine. En aquest cas, la font GLSL s'ha de limitar a ES 1.00, que és el que fa gl-transitions.
- Segona opció: un contenidor de render basat en `node:20-bookworm-slim`, on el binari precompilat de glibc funciona.

---

## 5. Format del «paquet» d'una entrada

S'estén `EntradaBiblioteca` (els camps nous van marcats amb ✚). Una entrada és **un fitxer** `lib/altaveu/biblioteca/<id>.ts` més els seus recursos a `public/altaveu/biblioteca/<id>/`.

```ts
export interface EntradaBiblioteca {
  id: string;                          // kebab-case, estable (p. ex. "remolí")
  origen: "biblioteca";
  tipus: "transicio" | "efecte";
  nom: string;                         // català
  descripcio?: string;                 // català, 1 frase (lector de pantalla)
  categoria?: CategoriaBiblioteca;     // ✚ tancada: fos | lliscament | forma | distorsio | 3d | llum | retro | color | estil | desenfocament
  etiquetes?: string[];                // ✚ sinònims de cerca en català ("remolí", "espiral", "gir")
  glsl: string;                        // font original SENSE canvis (traçabilitat i llicència)
  convencio: "gl-transitions" | "altaveu-transicio" | "altaveu-efecte";
  uniforms: ParamDef[];                // amb min/max/pas/defecte (de // = i @range)
  duradaDefecte?: number; duradaMin?: number; duradaMax?: number;
  audio?: "acrossfade" | "tall";
  render: Array<"xfade" | "ffmpeg" | "gl">;  // ✚ "gl" substitueix "pixel" (o "pixel" = GL); "xfade-custom" queda obsolet
  equivalentXfade?: string;            // ✚ si n'hi ha una de nativa equivalent, s'hi fa servir (més barata)
  textures?: Array<{ uniform: string; fitxer: string; llicencia: string }>; // ✚ (luma, displacement…)
  llicencia: { spdx: "MIT" | "BSD-2-Clause" | "BSD-3-Clause" | "CC0-1.0" | string; text?: string; url?: string };
  autoria: { autor: string; url?: string; font?: string; modificacions?: string; copyright?: string }; // ✚ copyright
  fotosensibilitat: { risc: "cap" | "baix" | "alt"; motiu?: string; analisi?: { flaixosPerSegon: number; areaMax: number; versio: string } }; // ✚ analisi
  fidelitat?: "exacta" | "soroll";     // ✚ preview vs render (hash noise)
  cost?: 1 | 2 | 3 | 5;                // mesurat amb altaveu-gl a 1080p: <30 ms=1, <80=2, <200=3, ≥200=5
  previsualitzacio?: { webp: string; poster: string; mp4?: string }; // ✚ generades (vegeu §5.3)
  fase: "mvp" | "2" | "3";
}
```

### 5.1 Dialecte GLSL comú

- La font s'escriu en el **subconjunt comú d'ES 1.00 i 3.00**, que és el de gl-transitions: `texture2D` dins de `getFromColor` i `getToColor`, sense `in`/`out` ni operacions de bits.
- **Editor (WebGL2)**: s'hi afegeix `#version 300 es`, `#define texture2D texture`, `in vec2 _uv; out vec4 _o;`, els getters sobre els samplers del compositor i `void main(){ _o = transition(_uv); }`.
- **Servidor (`altaveu-gl`)**: s'hi afegeix exactament el mateix embolcall (ES 3.00). És la mateixa cadena, generada per una funció pura compartida, `embolcallaGlsl(entrada, "preview" | "render")`, a `lib/altaveu/biblioteca/glsl.ts`.
- **Conversió de convencions**: gl-transitions té `progress` de 0 a 1, de A cap a B. L'escena també va de 0 a 1. Les convencions `altaveu-transicio` (P de 1 a 0) ja es tradueixen al motor.

### 5.2 Validació automàtica (CI)

- `__tests__/altaveu-biblioteca.test.ts` és un test pur. Comprova:
  - que els ids són únics;
  - que hi ha llicència SPDX i autoria;
  - que cada `uniform` del GLSL té el seu `ParamDef` i que el valor per defecte cau dins del rang;
  - que `fotosensibilitat` està omplerta;
  - que la previsualització existeix.
- `scripts/altaveu/valida-biblioteca.ts` funciona amb `altaveu-gl` o amb headless-gl en CI. Per a cada entrada:
  - compila el shader;
  - renderitza 5 progressos amb imatges de referència;
  - comprova que no hi ha NaN, negre total ni *crash*;
  - mesura el `cost`;
  - calcula l'**anàlisi de flaixos** (§9).
- Opcional en CI: Playwright + Chromium renderitza la previsualització real de l'editor i la compara amb `altaveu-gl` (PSNR > 40 dB per a les `exacta`).

### 5.3 Miniatures i previsualitzacions animades (generades un cop)

- `scripts/altaveu/genera-previsualitzacions.ts` fa servir `altaveu-gl` i dues imatges de mostra **pròpies CC0**: una foto de ple i un rètol, en format 9:16. Les imatges de mostra del repo gl-transitions tenen una procedència poc clara i no s'han de fer servir.
- Sortida per entrada a `public/altaveu/biblioteca/<id>/`:
  - `previsualitzacio.webp`: animada, 180×320, 12 fps, 1,5 s en bucle, uns 60-150 kB (`libwebp` està activat a Alpine);
  - `poster.webp`: el fotograma de progrés 0,5;
  - opcionalment `previsualitzacio.mp4`, perquè és més lleuger.
- Els fitxers es generen un sol cop quan s'importa o es modifica una entrada i es desen al repo, de manera que la galeria no consumeix CPU del servidor. L'entrada els referencia a `previsualitzacio`.

### 5.4 Encaix amb el catàleg actual

- `TRANSICIONS` i `EFECTES` (natius) es queden com estan. La galeria mostra en una sola llista els natius i els `bib:*` (`llistaBiblioteca()`), amb la mateixa targeta.
- `defEfecte` i el seu equivalent per a transicions ja resolen `bib:*`.
- Al registre de render: `resolTransicio` → si l'entrada té `equivalentXfade`, es fa servir `cami: "xfade"`; si no, `cami: "gl"` (pre-render de la finestra).
- `glitch` es pot reimplementar com a entrada `bib:glitch` amb `render: ["gl"]`, i l'expressió `custom` queda només com a reserva.
- **Crèdits**: `public/altaveu/biblioteca/LICENSE` porta el text MIT, BSD-2 i BSD-3, més la llista de copyrights. Es pot generar a partir de les entrades. A l'editor hi ha un panell «Crèdits de la biblioteca», a Ajuda, generat a partir de `llicencia` i `autoria`.

---

## 6. Importació de gl-transitions (procés)

1. Es fixa la versió amb `npm view gl-transitions version` (avui 1.74.0) i es llegeix `gl-transitions.json`, que porta `name`, `author`, `license`, `description`, `tags`, `params`, `defaultParams`, `textures` i `glsl`.
2. `scripts/altaveu/importa-gl-transitions.ts --ids Swirl,Dreamy,…` genera `lib/altaveu/biblioteca/<id>.ts` amb:
   - el GLSL **literal**;
   - `ParamDef` a partir de `// = valor` i `// @range(a,b)`; el nom en català es posa a mà;
   - `llicencia` i `autoria` a partir de la capçalera, amb `font: "gl-transitions@1.74.0/transitions/<Nom>.glsl"`.
3. Es revisa a mà: nom, descripció i etiquetes en català, categoria i fotosensibilitat (es parteix de l'anàlisi automàtica).
4. Es generen les previsualitzacions i el fitxer de crèdits.

---

## 7. Efectes

- **Prioritat 1: ffmpeg natiu amb port GLSL** (el model actual). Correcció de color, LUT, corbes, desenfocament, vinyeta, soroll, nitidesa, croma i estabilització. Més candidats natius: `colorbalance`, `colorize`, `huesaturation`, `vibrance`, `exposure`, `chromashift`, `lagfun` (estela), `tmix` (eco), `edgedetect`, `lenscorrection`, `swaprect`, `pixelize` (efecte), `tblend`, `amplify`, `gradfun`/`deband`.
- **Prioritat 2: estilitzats GL** (`render: ["gl"]`), amb pre-render del clip i cost 3-5. Fonts: glfx.js (MIT), three.js (MIT), pixi-filters (MIT) i GPUImage (BSD-3). Exemples: semitò o *halftone*, punts, ASCII, CRT, *old film*, *bulge/pinch*, *twist*, *tilt-shift*, *zoom blur*, *godrays*, *kaleido*, *technicolor*, *bleach bypass*, *cross-hatch*.
- **LUTs**: continuar amb les LUTs pròpies CC0 i ampliar-les amb el generador de `haldclutsrc` sobre presets d'ffmpeg. Les de RawTherapee, només després de verificar la llicència.

---

## 8. ffmpeg d'Alpine (imatge de producció)

Font: `community/ffmpeg/APKBUILD` de la branca `3.23-stable` d'aports (mirall de GitHub; gitlab.alpinelinux.org tenia una protecció anti-bots) i l'APKINDEX de `v3.23/{main,community}/x86_64`. `node:20-alpine` = `node:20-alpine3.23`, segons Docker Hub.

| Mòdul | Estat a Alpine 3.23 (ffmpeg **8.0.1-r1**) | Filtres i observacions |
|---|---|---|
| `libvidstab` | ✅ `--enable-libvidstab` (dep. `libvidstab.so.1.2`) | `vidstabdetect` + `vidstabtransform`: l'efecte `estabilitza` (avui `null`) es pot implementar amb dues passades |
| `librubberband` | ❌ **no** (no surt a `makedepends` ni a `configure`) | Alternatives a sota |
| `libass` | ✅ | `ass` / `subtitles` |
| `frei0r` | ❌ **no** | Res crític: tot el que aportaria es fa amb filtres natius o amb GL |
| `lv2` | ✅ `--enable-lv2` (lilv) | Plugins LV2 d'àudio |
| `ladspa` | ✅ | El paquet `rubberband` 4.0.0 d'Alpine es compila amb `ladspa-dev`/`lv2-dev`, així que en principi porta els plugins *pitch shifter* (no s'ha verificat la llista de fitxers del paquet) |
| `libplacebo` | ✅ (amb `vulkan`, `shaderc`) | Necessita un dispositiu Vulkan; per CPU, `mesa-vulkan-swrast` |
| `zimg` | ✅ | `zscale` |
| `libfreetype` / `libfontconfig` / `libfribidi` / `libharfbuzz` | ✅ tots quatre | `drawtext` amb *shaping* i bidi |
| Altres d'interès | `libwebp`, `libx264`, `libx265`, `libsvtav1`, `libdav1d`, `libaom`, `libvpx`, `libsoxr`, `vaapi`, `libvpl` (QSV, x86_64) | `libwebp` serveix per a les previsualitzacions animades. `vaapi`/`qsv` permetrien codificar amb la GPU integrada si algun dia es vol (fora de les restriccions) |
| `xfade` | 58 transicions natives a la 8.0, el mateix conjunt que a la 6.1 (`cover*`, `reveal*` i `fadefast/slow` inclosos) | **Corregir el pla (nota final del §6.2): és ffmpeg 8.0.1, no 6.1.** Totes les transicions que fa servir el catàleg hi són. |

**Alternatives per a `rubberband`.** L'esquema ja preveu `to: "atempo" | "rubberband" | "cap"`.
- **Rampes de velocitat**: `atempo` accepta de **0,5 a 100** a ffmpeg 8 i té l'ordre en temps d'execució `tempo` (marca `T`). Una rampa es pot fer de dues maneres:
  1. trossejant el clip en segments de velocitat constant (`asegment`/`atrim`, `atempo` per segment i `concat`/`acrossfade` curts); és el mètode determinista, recomanat;
  2. amb `sendcmd` sobre `atempo@x tempo` (ja hi ha infraestructura `sendcmd.ts`).
  Per sota de 0,5 s'encadenen dos `atempo` (com ja fa `filtres.ts`). El vídeo s'acompanya amb `setpts` per trams.
- **Canvi de to**: `asetrate=r*k,aresample=r,atempo=1/k` (amb qualitat acceptable per a veu) o el plugin LADSPA de rubberband via `ladspa=`, si es confirma que el paquet l'inclou.
- **Si `rubberband` és imprescindible**, es pot compilar ffmpeg o fer servir una imatge estàtica (p. ex. els binaris estàtics GPL de BtbN o de johnvansickle, que porten `librubberband`). Contra: mida, mateniment i llicència GPL (ja ho és: `--enable-gpl`).
- **Estabilització**: `vidstab` hi és, i és l'opció preferida (dues passades: `vidstabdetect=shakiness=…:result=…trf`, després `vidstabtransform=smoothing=<suavitat>:zoom=<zoom>`). `deshake` és la reserva d'una sola passada, de menor qualitat.

---

## 9. Accessibilitat i presentació de la biblioteca

### 9.1 Galeria (editor, escriptori i mòbil)

- **Graella de targetes** a les pestanyes Transicions i Efectes:
  - pòster estàtic per defecte;
  - **animació (`previsualitzacio.webp`) només en passar-hi el ratolí o el focus del teclat**, o en tocar-la al mòbil;
  - nom, categoria, durada per defecte, insígnia de cost («render lent» si `cost ≥ 3`) i insígnia ⚠ de fotosensibilitat.
- **Cerca** instantània sobre el nom, la descripció i les `etiquetes` (sinònims en català, sense accents ni majúscules).
- **Filtres**: xips de categoria, «Sense flaixos», «Ràpides» i «Favorits».
- **Favorits** (estrella) i **Recents**, desats per usuari al servidor. `localStorage` només serveix de memòria cau.
- **Aplicar**:
  - per arrossegar al tall de la línia de temps o per «Aplica al tall seleccionat»; l'alternativa per teclat és Enter;
  - la previsualització en directe de l'editor reprodueix el tall amb la transició (WebGL2), de manera que l'usuari veu el seu contingut i no només la miniatura;
  - els **paràmetres** van a l'inspector: lliscadors amb rang, camp numèric, unitats i «Restableix». Els paràmetres `animable` poden tenir fotogrames clau.
- **Crèdits**: a cada targeta, «ⓘ» mostra l'autoria i la llicència.

### 9.2 Moviment reduït

- Amb `prefers-reduced-motion: reduce`, o amb la preferència de Clio «Redueix el moviment», la graella **no reprodueix mai** les animacions de manera automàtica. Es mostra el pòster i un botó «▶ Previsualitza» que reprodueix una sola vegada, sense bucle. Galeria.tsx ja consulta `matchMedia` per a altres coses.
- Es pot oferir «Substitueix per transicions suaus» en exportar: canvia les transicions de moviment intens per un fos.

### 9.3 Fotosensibilitat (flaixos)

- **Criteri**: WCAG 2.3.1 (com a màxim 3 flaixos per segon; un flaix és un parell de canvis oposats de luminància relativa ≥ 10 % amb el to més fosc < 0,8, sobre una àrea suficient) i el flaix vermell saturat.
- **Anàlisi automàtica**, prototipada:
  - es renderitza cada transició a 216×384 i 30 fps, amb 0,5 s i 1 s de durada, sobre **entrades uniformes**, per aïllar els flaixos propis del shader;
  - es divideix el quadre en 6×6 cel·les (cadascuna aproximadament el llindar d'àrea);
  - es comptabilitzen les transicions oposades de luminància lineal per cel·la.
- **Resultat sobre les 125 gl-transitions**:
  - **FilmBurn**: 3 flaixos en 0,5 s, 20 de 36 cel·les afectades → **supera el llindar (risc alt)**;
  - **StripDatamoshGlitch**: 2 flaixos en 0,5 s i 4 en 1 s, a tot el quadre → **risc alt**;
  - un sol flaix gran (risc «baix», s'avisa però es permet): Overexposure, burn, fadecolor, DreamyZoom, TVStatic, StaticFade, GlitchDisplace i similars;
  - patrons de soroll d'alt contrast que parpellegen, invisibles per a l'anàlisi per àrees i marcats a mà com a «baix» o «alt»: TVStatic, Drop_Zone_Flicker, old_tv_lost_signal, randomNoisex, static_wipe, GlitchMemories, parametric_glitch, burn0.
  - Amb contingut fotogràfic, els moviments ràpids (Swirl, Mosaic, Bounce, rotateTransition) també generen alternances de luminància. Per això **l'anàlisi s'ha de repetir sobre el vídeo exportat real** (vegeu el punt següent).
- **Política de producte**:
  - `risc: "alt"`: l'entrada queda amagada per defecte. Si es mostra (filtre «Mostra-ho tot»), en aplicar-la apareix un diàleg de confirmació amb el text «Aquesta transició té flaixos ràpids que poden afectar persones amb epilèpsia fotosensible».
  - `risc: "baix"`: només insígnia ⚠ i descripció.
  - **Comprovació en exportar**: l'export avisa si el projecte conté entrades `alt`. Opcionalment, pot fer una anàlisi de flaixos sobre el render final (amb `signalstats`/`blackframe` per cel·les o amb la mateixa anàlisi en Node sobre un *proxy* de 216 px) i mostrar on hi ha el problema a la línia de temps.
- **Lector de pantalla i teclat**:
  - la graella fa servir `role="listbox"` o una graella amb *roving tabindex* i fletxes;
  - cada targeta té un `aria-label` com ara «Remolí, transició de distorsió, 0,8 s, sense flaixos»;
  - una regió `aria-live` anuncia «Transició Remolí aplicada al tall 3»;
  - les zones tàctils fan com a mínim 44 px i el focus és visible;
  - el contrast de les insígnies compleix AA, i el risc no s'expressa només amb color: hi ha icona i text.

---

## 10. Pla d'implementació

1. **Fase 0 (*spike*, 1-2 dies)**:
   - compilar `altaveu-gl` a `node:20-alpine3.23` amb `mesa-dev`;
   - comprovar que `eglGetPlatformDisplay(EGL_PLATFORM_SURFACELESS_MESA)` funciona amb Mesa 25.2.7 d'Alpine;
   - repetir les mesures al servidor real;
   - corregir la versió d'ffmpeg al pla.
2. **Render GL**:
   - `tools/altaveu-gl/altaveu-gl.c` (amb protocol JSON d'uniforms, efectes d'una entrada i transicions d'A i B);
   - `lib/altaveu/render/gl.ts` (procés auxiliar, canonades, temps límit, reserva amb fos);
   - camí `gl` al registre i pre-render de finestres al planificador;
   - migrar `glitch`.
3. **Contracte**: ampliar `EntradaBiblioteca` (§5), crear `embolcallaGlsl` compartit i els tests purs.
4. **Importació**: script, unes 35 gl-transitions, noms i etiquetes en català, crèdits i LICENSE.
5. **Previsualitzacions i anàlisi**: script de generació de WebP i pòsters, anàlisi de flaixos i càlcul de `cost`. Els resultats es desen al repo.
6. **Galeria**: cerca, categories, favorits (API per usuari), filtres d'accessibilitat, moviment reduït, diàleg de risc i avís en exportar.
7. **Efectes GL i LUTs**: 10-15 estilitzats (glfx, three, pixi, GPUImage) i un generador de LUTs CC0 a partir dels presets d'ffmpeg.
8. **CI opcional**: comparació entre la previsualització de Chromium i `altaveu-gl` (PSNR).

## 11. Riscos

| Risc | Mitigació |
|---|---|
| EGL *surfaceless* no inicialitza a Alpine (musl, versió de Mesa) | Fase 0. Si falla: headless-gl compilat a Alpine + Xvfb (ES 1.00), o una imatge de render Debian-slim |
| +222 MB d'imatge | Acceptable (avui la imatge ja porta python3, ffmpeg i fonts). Alternativa: una imatge «render» separada |
| Shaders que fan caure llvmpipe o que són molt lents | Procés aïllat, temps límit, valors per defecte obligatoris, `cost` mesurat i reserva amb fos |
| Diferències entre la previsualització i el render (soroll *hash*) | `fidelitat: "soroll"` i comparació en CI |
| Llicències | Només MIT, BSD i CC0 verificades per fitxer. Fitxer de crèdits generat. lygia i Shadertoy exclosos |
| Node 20 sense suport | Fixar `alpine3.23` i planificar el pas a Node 22 o 24 |

---

## Annex A. Prototip `altaveu-gl` (EGL *surfaceless* + GLES 3)

Fragments essencials del prototip que es va fer servir per a les mesures:

```c
EGLDisplay d = eglGetPlatformDisplay(EGL_PLATFORM_SURFACELESS_MESA, EGL_DEFAULT_DISPLAY, NULL);
eglInitialize(d, NULL, NULL);
EGLint ca[] = { EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT, EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_NONE };
eglChooseConfig(d, ca, &cfg, 1, &nc); eglBindAPI(EGL_OPENGL_ES_API);
EGLint xa[] = { EGL_CONTEXT_MAJOR_VERSION, 3, EGL_NONE };
EGLContext ctx = eglCreateContext(d, nc ? cfg : EGL_NO_CONFIG_KHR, EGL_NO_CONTEXT, xa);
eglMakeCurrent(d, EGL_NO_SURFACE, EGL_NO_SURFACE, ctx);       // sense superfície: es dibuixa a un FBO
// Embolcall del fragment shader (idèntic al de l'editor WebGL2):
//   #version 300 es / precision highp float; / #define texture2D texture
//   in vec2 _uv; out vec4 _o; uniform sampler2D from, to; uniform float progress, ratio;
//   vec4 getFromColor(vec2 uv){return texture(from,uv);}  vec4 getToColor(vec2 uv){return texture(to,uv);}
//   <font gl-transitions>   void main(){ _o = transition(_uv); }
// Bucle: llegeix W×2H RGBA (A dalt, B baix) → glTexSubImage2D ×2 → progress → glDrawArrays → glReadPixels → stdout
```

Canonada de prova:

```sh
ffmpeg -i A.mp4 -i B.mp4 -filter_complex "[0][1]vstack,vflip,format=rgba" -f rawvideo - \
 | altaveu-gl 1080 1920 30 Swirl.glsl \
 | ffmpeg -f rawvideo -pix_fmt rgba -s 1080x1920 -r 30 -i - -vf vflip -c:v libx264 -preset veryfast out.mp4
```

## Annex B. Reproduir les mesures

Els scripts eren al *scratchpad* de la sessió, que és efímer. Aquí se'n descriu el contingut per poder-los refer:

- `bench-gl.cjs`: headless-gl, puja A i B, dibuixa, fa `readPixels` i treu la mitjana de 20 fotogrames. S'executa amb `xvfb-run -a`.
- `e2e-gl.cjs`: ffmpeg rawvideo → headless-gl → x264, 30 fotogrames.
- `altaveu-gl.c`: el prototip EGL (annex A).
- `bench-js.mjs`: port a mà de Swirl, Dreamy i CrossZoom amb 4 *worker_threads* i `SharedArrayBuffer`.
- `bench-ck.cjs`: CanvasKit 0.42 amb `RuntimeEffect` i el `.sksl` del paquet gl-transitions.
- `bench-chromium.cjs`: Playwright amb `headless_shell` (`--use-angle=swiftshader`) i WebGL2.
- **xfade custom**: Swirl reescrit amb `st/ld` i `a0..b2(x,y)` sobre `gbrp`. Per obtenir el temps per fotograma, al temps total es resta el d'una canonada `fade` i es divideix pels 30 fotogrames de la transició.
- `flaixos.cjs`: anàlisi de flaixos amb headless-gl a 216×384, 30 fps i 6×6 cel·les, per a les 125 transicions.
- `apksize.py`: tancament de dependències i mida instal·lada a partir de l'APKINDEX d'Alpine 3.23.
