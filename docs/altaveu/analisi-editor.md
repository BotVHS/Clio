# Altaveu — Anàlisi de producte i arquitectura de l'editor de clips de plens

> Document d'anàlisi (no és codi de producció). Complementa el document de disseny visual que es fa en paral·lel. La implementació ha de seguir tots dos.
> Data: 2026-10-11 · Branca: `claude/video-editor-municipal-plens-xfm6m9`

## 0. Resum executiu

**Altaveu** és una secció nova de l'espai municipal (pestanya al costat de «Plens») que converteix moments dels plens transcrits en clips per a xarxes socials. Té tres peces:

1. **Modal ràpid** dins del visor del ple: clic dret / pressió llarga sobre una intervenció → «Genera clip per a xarxes». Funciona **sense descarregar res**: fa servir el reproductor de YouTube que ja hi ha i la transcripció per dibuixar la línia de temps. En exportar, crea un clip a la cua.
2. **Cua** (`/altaveu`): llista de clips amb estat, progrés, accions (obrir a l'editor, reintentar, duplicar, descarregar, compartir, eliminar).
3. **Editor complet** (`/altaveu/[clipId]`): edició sobre una **còpia local del tros** del ple descarregada amb **±60 s de marge** per poder recuperar context (allargar el tall endavant o enrere sense tornar a descarregar), subtítols de la transcripció editables, quatre formats (9:16, 1:1, 4:5, 16:9) amb reenquadrament, rètol del regidor, ganxo/títol, barra de progrés, i **render final al servidor amb ffmpeg + libass**.

Decisions clau:

- **Render al servidor** (ffmpeg natiu, ja és a la imatge). La previsualització al client és un `<video>` (proxy 540p) + overlay CSS que reprodueix el mateix model de coordenades; no ffmpeg.wasm (CSP + COOP/COEP trencarien l'iframe de YouTube, i a mòbil és inviable).
- **Tots els temps de l'edició són segons absoluts del ple** (no del fitxer). Canviar o ampliar la font no obliga a recalcular res.
- **Descàrrega pròpia exacta**: `yt-dlp -J` per obtenir les URL de vídeo/àudio i `ffmpeg -ss … -i URL` amb recodificació → la font comença exactament al segon demanat (amb `--download-sections` sense recodificar el tall cau al fotograma clau anterior i el desfasament és desconegut). Una sola passada genera **font 1080p** (render) i **proxy 540p** (edició al mòbil).
- **Temps per paraula**: el worker de RunPod ja els sap calcular (`words: true`), però **el pipeline no els demana i `normalitzarSortidaRunpod` els descarta**. Cal activar-los per als plens nous i desar-los en una taula a part (`MunicipiPleParaules`) per no inflar el JSON de `transcripcio` que es baixa el visor. Per als plens antics: repartiment proporcional (MVP) i re-alineació del tros per clip a RunPod (Fase 2).
- **L'ffmpeg d'Alpine porta `--enable-libass --enable-libfreetype --enable-libfontconfig --enable-libfribidi --enable-libharfbuzz --enable-libx264`** (verificat a l'APKBUILD d'aports). El que falta són **fonts**: la imatge `node:20-alpine` no en té cap. Es serveixen des de `public/fonts/altaveu/` (mateixos TTF per a libass via `fontsdir` i per al navegador via `@font-face`, compatible amb la CSP `font-src 'self'`).

---

## 1. Què hi ha ja al repositori (punt de partida)

| Peça | On | Rellevància per a Altaveu |
|---|---|---|
| `MunicipiPle` | `prisma/schema.prisma:2959` | `youtubeId`, `youtubeUrl`, `duradaSegons`, `transcripcio` (Json `PleTranscripcio`), `parlants`, `parlantsRegidors`, `segmentsRegidors`, `analisi` (IA). |
| `PleTranscripcio` / `PleSegment` | `lib/municipi-plens.ts:118-132` | `segments: { start, end, speaker, text }[]`. **No hi ha `words`.** |
| Worker RunPod | `runpod/plens-worker/handler.py` | WhisperX amb alineació wav2vec2. Paràmetre opcional `words` (per defecte `false`) que afegeix `words: [{word,start,end}]` a cada segment. |
| Pipeline | `lib/municipi-plens-pipeline.ts` | `submitJob` **no envia `words: true`**; `normalitzarSortidaRunpod` (`lib/municipi-plens.ts:394`) **no copia `words`**. Patró de cua BullMQ `municipi-plens` + cua en memòria (`pendents`/`enCurs`/`bombejar`), `AbortController` per cancel·lar, `runYtdlp`/`ytdlpBaseArgs` (cookies, `PLENS_YTDLP_ARGS`, `--js-runtimes node`), `recuperarPlens()` en arrencar, neteja diària (`netejarAudiosAntics`, cron a `instrumentation-node.ts:121`). Tot reaprofitable. |
| Torns | `lib/municipi-grups.ts:307-352` | `tornsEfectius()` → `TornEfectiu { regidorId, speaker, start, end, text, paraules, segments[] }`; `regidorDelSegment()`, `grupEnData()` (grup **el dia del ple**). |
| Visor | `components/municipi/plens/PleVisor.tsx` | `TornItem` (línia 1264) és on s'enganxa el menú contextual. Ja hi ha **mode selecció múltiple de torns** (`modeSeleccio`) → reaprofitable per enviar diversos torns a Altaveu. |
| Reproductor YouTube | `components/municipi/plens/YoutubePlayer.tsx` | Control per `postMessage` sense l'script de l'IFrame API (CSP). Només exposa `seek`. Caldrà afegir `play`, `pause`, `mute` i consulta de `currentTime` (ja es rep per `infoDelivery`). |
| Fitxers | `lib/drive-storage.ts` | `resolvePhysicalPath()` (protecció contra *path traversal*), `ensureDir()`, `DRIVE_ROOT_PATH`. |
| Servei amb Range | `lib/drive-preview.ts:335` `serveFile()` | Ja serveix MP4 amb 206/Range/ETag (exemple: `app/api/parlament/espais/[slug]/sessions/[id]/videos/[videoId]/route.ts`). Reaprofitable tal qual. |
| Vídeos del Parlament | `lib/parlament-videos-descarrega*.ts` | Patró de descàrrega d'MP4 amb ffmpeg (`argsFfmpegVideo`, `-progress pipe:1`, `+faststart`), control d'**espai lliure** al disc (`espaiLliureGb`, `minLliureGb`). |
| Permisos | `lib/municipi-permissions.ts` | **Ja hi ha (commit 73d513c)** el grup `altaveu` amb `altaveu` (NONE/VIEW/EDIT, `parent: "plens"`) i `altaveu.eliminar` (NONE/EDIT), i valors als rols per defecte (Assessor: EDIT; Consulta: VIEW). Vegeu §4.9. |
| Anàlisi IA | `lib/municipi-plens-ia.ts` | `momentsClau[{inici,titol}]`, `confrontacions[{grupA,grupB,intensitat,inici}]`, `votacions[{punt,resultat,vots,inici}]`, `citesClau` → font de **clips suggerits** (Fase 2). |
| Notificacions | `lib/notificacions.ts` | `notify([userId], { tipus, titol, url })`. Caldrà un valor nou a l'enum `NotificacioTipus` (p. ex. `ALTAVEU`). |
| CSP | `next.config.mjs:57` | `font-src 'self'`, `media-src 'self' blob: https:`, `frame-src https://www.youtube-nocookie.com`, `script-src` sense `wasm-unsafe-eval`. |
| Fonts | `public/fonts/informe/*.ttf` | Precedent de TTF servits des de `public/`. |
| Infra | `docker-compose.prod.yml` | Redis 7 disponible en producció (`REDIS_URL`). Instància única: els workers corren dins el procés Next (`lib/workers.ts`). |

### 1.1 Comprovació d'ffmpeg a Alpine

L'APKBUILD de `community/ffmpeg` (aports) compila amb `--enable-libass --enable-libfontconfig --enable-libfreetype --enable-libfribidi --enable-libharfbuzz --enable-libx264 --enable-libvidstab --enable-libzimg` → hi ha els filtres `ass`, `subtitles`, `drawtext`, `drawbox`, `scdet`, `loudnorm`, `gblur`, `zscale`. **No hi ha cap font instal·lada** a `node:20-alpine`: sense `fontsdir` libass no pinta res (o avisa `fontselect: failed to find any fallback`).

S'han provat localment (ffmpeg 6.1 amb libass) totes les comandes d'aquest document sobre un vídeo sintètic 1920×1080: render 9:16 de 8 s en ~6 s amb `-preset veryfast` en 4 nuclis; la versió amb fons difuminat, ~9 s.

**Canvis al `Dockerfile` (etapa `runner`)**:

```dockerfile
# Altaveu: fontconfig (catàleg de fonts per a libass) + fonts de reserva amb cobertura àmplia
RUN apk add --no-cache fontconfig ttf-dejavu font-noto
# Les fonts de marca dels subtítols viuen a public/fonts/altaveu (ja es copia public/)
ENV ALTAVEU_FONTS_DIR=/app/public/fonts/altaveu
```

- **Fonts de marca** (OFL, TTF estàtics, no variables —libass gestiona millor els pesos estàtics—): `Inter` (400/600/800/900), `Montserrat` (700/800/900), `Archivo Black` o `Anton` (ganxos), `Atkinson Hyperlegible` (plantilla accessible). Es copien a `public/fonts/altaveu/` amb les llicències (com `public/fonts/informe/`).
- `font-noto` / `ttf-dejavu` només com a **reserva** (caràcters fora del joc: ŀ, accents rars, guions tipogràfics). Els emojis en color **no** els renderitza libass; MVP: es filtren dels subtítols i textos (avís a l'editor).

---

## 2. Benchmark

| Eina | Què fa bé | Té sentit per a plens | No té sentit / no cal |
|---|---|---|---|
| **CapCut** | Subtítols automàtics amb plantilles animades (paraula ressaltada), reenquadrament 9:16, plantilles, línia de temps multipista, efectes | Plantilles de subtítols «karaoke» i paraula a paraula; *safe zones*; gestos mòbils (pinça a la línia de temps, arrossegar a la previsualització) | Efectes, transicions, música de tendència, filtres de bellesa: fora de to institucional |
| **Descript** | Editar el vídeo **editant el text**; eliminar «ehm» i silencis; *Studio Sound* | **Molt**: tenim transcripció. Tallar seleccionant frases, esborrar paraules = esborrar tros, saltar silencis | Clonació de veu (*Overdub*): èticament inacceptable en política |
| **Premiere Rush** | Línia de temps simple, exportació multi-format del mateix projecte | **Un projecte → diversos formats** amb reenquadrament independent per format | Gestió de mitjans locals, multicàmera |
| **Opus Clip** | IA que detecta els «moments virals», puntuació, auto-reframe amb detecció de cara, ganxos generats | Suggeriments a partir de l'anàlisi IA ja existent (`momentsClau`, `confrontacions`, `votacions`); ganxos amb LLM | Puntuació de «viralitat» opaca: millor justificar el suggeriment amb la dada de l'anàlisi |
| **VEED** | Subtítols, barra de progrés, títols, *brand kit*, traducció | Barra de progrés, kit de marca de l'espai (logo, colors del grup), exportació d'SRT | Avatars, teleprompter |
| **Kapwing** | Edició col·laborativa al navegador, «Smart Cut» de silencis, redimensionar | Col·laboració (diversos assessors sobre la cua), detecció de silencis | Plantilles de mems |
| **Riverside Magic Clips** | Clips curts automàtics a partir de gravacions llargues amb transcripció i parlants | És el model més semblant: font llarga + diarització → clips per parlant. Rètol automàtic del parlant | Gravació remota |
| **Headliner / Audiogram** | Clips d'àudio amb ona i subtítols | Plens amb mala imatge: fons gràfic + ona + subtítol (Fase 3) | — |

**Conclusió**: l'avantatge diferencial de Clio és que ja coneix **qui parla, de quin grup és el dia del ple, què es vota i quins són els moments clau**. L'editor no ha de competir en efectes; ha de ser **ràpid, precís en el tall i ric en context polític** (rètols correctes, rèpliques, votacions, compromisos).

---

## 3. Casos d'ús específics de plens

| # | Cas | Descripció | Requereix | Fase |
|---|---|---|---|---|
| C1 | **Frase destacada** | 10-45 s d'una intervenció amb subtítols grans i ganxo a dalt | Tall + subtítols + ganxo + rètol | MVP |
| C2 | **Moment viral** | Instant tens o enginyós; sovint cal context abans | Ampliar marges, subtítols karaoke | MVP |
| C3 | **Rèplica / contrarèplica seqüencial** | A diu X → B respon. Tram de A + tram de B, eliminant el que hi ha entremig (president donant la paraula) | Múltiples trams dins la mateixa font; rètol a cada canvi de parlant; color de subtítol per parlant | MVP (si cap dins font+marge) / Fase 2 (trams llunyans: multi-font) |
| C4 | **Rèplica en pantalla dividida** | 9:16 amb A a dalt i B a baix, alternant qui està «actiu» | Composició de 2 fonts/trams simultanis | Fase 2 |
| C5 | **Compilat d'un regidor** | «El que ha dit X sobre habitatge aquest mandat»: trams de diversos plens | Multi-font i multi-ple, títols de secció amb data | Fase 2 (mateix ple) / Fase 3 (diversos plens) |
| C6 | **Votació** | Moment de la votació + targeta gràfica de resultat per grups (colors dels grups) | `analisi.votacions[].vots`, overlay de targeta | Fase 2 |
| C7 | **Citació amb text** | Targeta estàtica/animada amb la frase literal, foto i nom (per a X/Bluesky/Instagram carrusel) | Render d'imatge (PNG) o vídeo curt sense vídeo de font | Fase 2 |
| C8 | **Abans / després (promesa vs. realitat)** | «Ho va prometre el 2024» + «el 2026 vota en contra». Lligat als **compromisos** de l'anàlisi IA | Multi-ple, rètol de data, targeta de compromís | Fase 3 |
| C9 | **Resum del ple en 60 s** | 4-6 moments clau amb títols de punt de l'ordre del dia | `momentsClau` + multi-font + títols de secció | Fase 3 |
| C10 | **Pregunta sense resposta** | Pregunta de l'oposició + silenci/evasiva del govern amb comptador | Trams + text superposat | Fase 2 |
| C11 | **Clip horitzontal per a web/YouTube/X** | 16:9 sense retall, subtítols i rètol | Format 16:9 | MVP |
| C12 | **Audiograma** | Quan la imatge del ple és dolenta (càmera fixa de lluny) | Fons + ona + subtítol | Fase 3 |

---

## 4. Catàleg de funcions

### 4.1 MVP (s'implementa ara)

| Funció | Detall | Justificació |
|---|---|---|
| **Secció Altaveu + cua** | Pestanya `Altaveu` (icona `Megaphone`) a `MunicipiTabs` si `can("altaveu")`. Llista amb estats `PENDENT → DESCARREGANT → PREPARANT → LLEST` (+ `AMPLIANT`, `ERROR`, `CANCELLAT`, `ARXIVAT`) i exportacions `PENDENT → RENDERITZANT → COMPLETAT/ERROR`. Progrés i fase en text («Descarregant el tros · 42%», «Renderitzant 9:16 · 73%»), posició a la cua. Filtres: estat, ple, regidor, autor. Accions: obrir, duplicar, reintentar, cancel·lar, descarregar, compartir, eliminar. Sondeig cada 3 s mentre hi ha feines actives. | Requisit explícit; reprodueix el patró de Plens que els usuaris ja coneixen |
| **Envia des de Plens** | (a) Menú contextual del torn (clic dret / pressió llarga 500 ms / botó «⋯» per accessibilitat i teclat) → «Genera clip per a xarxes» (obre el modal) i «Envia a la cua d'Altaveu» (crea directament amb valors per defecte). (b) Amb el **mode selecció** existent: «Envia N torns a Altaveu» → un clip per torn o un sol clip amb tots (si són contigus o dins de ±60 s). | La transcripció és el punt d'entrada natural |
| **Modal ràpid** | Vegeu §4.8. Línia de temps de la transcripció, ±10 s per defecte, commutador 9:16 / 16:9 (+1:1, 4:5 al desplegable), guia de retall arrossegable sobre el reproductor de YouTube, plantilla de subtítols, «Exporta» i «Obre a l'editor». | Requisit explícit; el 70% dels clips no necessitaran l'editor complet |
| **Tall in/out + recuperar context** | Nanses d'entrada i sortida sobre la línia de temps de la font (tall ± 60 s). Botons «−5 s / +5 s» a cada extrem, «Inici del torn», «Fi del torn», «Frase anterior/següent» (salta al límit de segment/paraula). Si es vol anar més enllà del marge: «Amplia la font» (redescàrrega, estat `AMPLIANT`, l'edició es conserva perquè els temps són absoluts). | **El problema principal**: el tall talla algú mentre parla |
| **Detector de tall a mitja frase** | Avís visual si l'entrada/sortida cau dins d'una paraula o a menys de 300 ms d'una paraula, amb proposta «Ajusta al silenci més proper» (energia mínima de l'ona en ±1,5 s). | Prevé el defecte més comú dels clips polítics |
| **Múltiples trams (jump cuts)** | «Divideix al capçal» (S) i «Elimina tram»; esborrar paraules des de l'editor de text elimina el tros corresponent (estil Descript, limitat a paraules amb temps). | Rèplica/contrarèplica seqüencial (C3) i treure els «doncs, eh…» sense cost extra al model |
| **Subtítols de la transcripció** | Generació automàtica en crear el clip (instantània de la transcripció, no s'actualitza sola). Partició en línies (màx. caràcters per format), editables: text, temps (arrossegant les vores al timeline), dividir/fusionar, majúscules, eliminar. Paraula activa ressaltada (karaoke) si hi ha temps per paraula; si no, repartiment proporcional (§5.4). «Regenera des de la transcripció». Exportació addicional **.srt/.vtt**. | Requisit; 85% dels vídeos socials es veuen sense so |
| **Plantilles de subtítols** | 4 plantilles: *Clàssic* (2 línies, blanc amb contorn), *Ressaltat* (karaoke, paraula activa amb el color del grup o de la marca), *Paraula a paraula* (1-3 paraules grans al centre), *Caixa* (fons opac, màxima llegibilitat/accessible). Ajustos: font, mida, posició vertical, color de ressaltat, majúscules, color per parlant. | Ràpid i coherent; l'estil lliure va a Fase 2 (kit de marca) |
| **Formats** | `9:16` (1080×1920), `1:1` (1080×1080), `4:5` (1080×1350), `16:9` (1920×1080). Un clip té **enquadrament independent per format**; es poden exportar diversos formats del mateix clip. | Reels/TikTok/Shorts, feed d'Instagram/Facebook, X/web |
| **Reenquadrament** | Modes: `retall` (crop amb centre X/Y i zoom 1-3×), `encaixat` (vídeo sencer amb bandes de color), `difuminat` (vídeo sencer sobre el mateix vídeo ampliat i difuminat). Arrossegar per moure, pinça/roda per zoom, doble toc per centrar. Avís si la resolució efectiva és < 540 px d'ample. | Càmeres de ple: plans oberts on el regidor no és al centre |
| **Talls de pla (detecció)** | Durant la preparació s'executa `scdet` sobre el proxy i es desen els temps dels canvis de càmera. MVP: es mostren com a marques al timeline i serveixen de punts d'*snap*. | Plens multicàmera: base per a l'enquadrament per pla de la Fase 2 |
| **Rètol del regidor** | Automàtic a cada canvi de parlant dins del clip (4 s): nom, línia 2 = `sigles del grup · càrrec` **segons el grup el dia del ple** (`grupEnData`), barra amb el color del grup. Editable (text, durada, posició, amagar). Parlants no identificats: «Parlant 3» editable. | Context polític correcte = credibilitat |
| **Ganxo / títol** | Text superior (p. ex. «L'alcaldessa admet que no hi ha pressupost») amb durada configurable (per defecte, tot el clip o els 3 primers segons). 2 plantilles. | Retenció dels 2 primers segons |
| **Barra de progrés** | Dalt o baix, color, gruix. | Retenció; trivial amb ffmpeg |
| **Àudio** | Normalització a −14 LUFS (`loudnorm`), filtre passa-alts 80 Hz, fosa d'entrada/sortida, microfoses de 20 ms a cada tall intern. | Àudio de plens desigual entre micròfons |
| **Exportació al servidor** | Render ffmpeg a la cua, H.264 High + AAC, `+faststart`. Badge «Exportació desactualitzada» si l'edició ha canviat després del render (hash). | Qualitat i consistència; el mòbil no pot renderitzar |
| **Descàrrega i compartir** | Descàrrega directa (Content-Disposition amb nom `AAAA-MM-DD-regidor-ganxo-9x16.mp4`). A mòbil, **«Comparteix»** amb Web Share API nivell 2 (`navigator.share({ files })`) → obre Instagram/TikTok/WhatsApp directament. Text suggerit per a la publicació amb l'enllaç al moment del ple (`https://youtu.be/<id>?t=<s>`). | El flux real a mòbil és «exporto i publico des del mateix telèfon» |
| **Desat automàtic + desfer/refer** | Vegeu §6. | Imprescindible en mòbil (canvis d'app, trucades) |
| **Notificació** | Notificació a la campana quan una exportació acaba o falla (enum nou `ALTAVEU`). | El render pot trigar minuts al NAS |

### 4.2 Fase 2

| Funció | Justificació |
|---|---|
| **Re-alineació per paraula del tros** (RunPod `words: true` només sobre l'àudio del clip) | Karaoke precís als plens transcrits abans d'activar `words`; cost de cèntims |
| **Multi-font** (trams de qualsevol punt del ple, no només dins font ± marge) i taula `MunicipiClipFont` | Rèpliques llunyanes, compilats d'un mateix ple (C3, C5) |
| **Pantalla dividida** (C4) i **picture-in-picture** | Rèpliques visualment potents |
| **Enquadrament per pla i fotogrames clau** (pan/zoom animat; enquadrament diferent a cada canvi de càmera detectat) | Plens multicàmera |
| **Targeta de votació** (C6) amb `analisi.votacions` | Contingut molt demanat, dades ja disponibles |
| **Targeta de cita** (C7) PNG/MP4 | Contingut per a X/Bluesky/carrusel |
| **Kit de marca de l'espai** (logo, colors, fonts, intro/outro, marca d'aigua) i plantilles pròpies (`altaveu.marca`) | Coherència de comunicació del grup |
| **Clips suggerits** a partir de `momentsClau`, `confrontacions`, `votacions`, `citesClau` i resultats de la Cerca Global | Opus-like però explicable |
| **Ganxo i text de publicació amb IA** (LLM ja configurat a l'espai) | Estalvi de temps |
| **Previsualització de fotograma renderitzat** (PNG del servidor en el temps del capçal) | Verificació WYSIWYG abans d'exportar |
| **Eliminació automàtica de silencis i crosses** («eh», «doncs») | Ritme |
| **Proposar correcció a la transcripció** des d'un subtítol editat | Retroalimentació a Plens |
| **Font manual** (pujar un MP4 propi si YouTube bloqueja) | Mitigació de risc |
| **Desa al Drive** (crear `DriveNode` amb l'exportació) | Integració amb l'arxiu |
| **Reducció de soroll** (`afftdn`/`arnndn`) | Plens amb ressò |

### 4.3 Fase 3

| Funció | Justificació |
|---|---|
| Compilats multi-ple (C5), **promesa vs. realitat** (C8) lligat a compromisos, **resum del ple en 60 s** (C9) | Màxim valor polític, però requereix multi-font madur |
| Auto-reframe amb detecció de cares/parlant actiu | Cost alt de CPU/model; poc necessari si hi ha enquadrament per pla |
| Audiograma (C12) | Casos de vídeo dolent |
| Font des de les sessions del **Parlament** (MP4 ja local) | Reutilitza l'editor per a un altre mòdul |
| Flux d'aprovació (`altaveu.aprovar`) i calendari de publicació | Equips grans |
| Publicació directa a xarxes (API de Meta/TikTok/YouTube) | Requereix OAuth i revisions d'app; el compartir del mòbil cobreix el 90% |
| Eina MCP `crear_clip_altaveu` | Que Claude proposi clips des de les anàlisis |
| Traducció de subtítols (castellà/anglès) | Abast |
| Emojis en color (render previ a PNG i `overlay`) | libass no els suporta |

### 4.4 Tipus de clip i els seus orígens

`origenTipus`: `TORN` (menú del torn), `SELECCIO` (mode selecció), `MOMENT_IA` (Fase 2), `CERCA` (Fase 2), `MANUAL` (des de l'editor, triant interval).

### 4.5 Límits per defecte (configurables per entorn)

| Variable | Defecte | Rang | Ús |
|---|---|---|---|
| `ALTAVEU_MARGE_SEGONS` | 60 | 10-300 | Marge descarregat a cada costat del tall |
| `ALTAVEU_MAX_TALL_SEGONS` | 600 | 15-1800 | Durada màxima d'un clip |
| `ALTAVEU_CONCURRENCIA_DESCARREGA` | 2 | 1-4 | Preparacions simultànies (I/O + 1 encode) |
| `ALTAVEU_CONCURRENCIA_RENDER` | 1 | 1-3 | Renders simultanis (CPU) |
| `ALTAVEU_FFMPEG_THREADS` | 0 (auto) | 0-16 | `-threads` per protegir l'app web |
| `ALTAVEU_NICE` | 10 | 0-19 | Prioritat del procés ffmpeg |
| `ALTAVEU_FONT_RETENCIO_DIES` | 14 | 1-365 | Dies sense editar → s'esborren font/proxy (estat `ARXIVAT`, l'edició es conserva) |
| `ALTAVEU_EXPORT_RETENCIO_DIES` | 60 | 1-3650 | Dies que es guarden les exportacions |
| `ALTAVEU_MIN_LLIURE_GB` | 10 | 0-… | No es comença cap feina amb menys espai |
| `ALTAVEU_MAX_GB_ESPAI` | 50 | — | Quota per espai municipal |
| `ALTAVEU_FONTS_DIR` | `/app/public/fonts/altaveu` | — | `fontsdir` de libass |
| `ALTAVEU_PRESET` | `veryfast` | x264 | Velocitat/qualitat del render |

### 4.6 Rutes de l'aplicació

- `/municipi/[slug]/altaveu` (o `/altaveu` amb subdomini): cua.
- `/municipi/[slug]/altaveu/[clipId]`: editor a pantalla completa (sense la capçalera de l'app a mòbil).
- Modal: dins de `/municipi/[slug]/plens/[id]` (no és una ruta).

### 4.7 Estats

```
Clip:      PENDENT ─► DESCARREGANT ─► PREPARANT ─► LLEST ◄─┐
              │             │              │         │      │
              └─────────────┴──────────────┴─► ERROR │      │
                                     CANCELLAT ◄─────┤      │
                                                     ├─► AMPLIANT ─┘
                                                     └─► ARXIVAT (font esborrada per retenció; «Restaura» → PENDENT)
Exportació: PENDENT ─► RENDERITZANT ─► COMPLETAT | ERROR | CANCELLAT
```

- Si el clip es crea amb `exportar: ["9:16"]` (modal), en arribar a `LLEST` s'encuen automàticament les exportacions demanades.
- Mentre el clip no és `LLEST` l'editor s'obre igualment en **mode lectura de la transcripció** (es pot editar text, ganxo i rètols; el vídeo apareix quan la font està llesta).

### 4.8 Modal ràpid (detall)

1. **Obertura**: des del `TornItem` (clic dret, pressió llarga o botó «⋯»). Rep `torn.start/end`, `regidorId`, segments.
2. **Interval inicial**: `[max(0, start − 10), min(durada, end + 10)]`, ajustat al silenci/límit de segment més proper (±1 s).
3. **Previsualització sense descàrrega**: el `YoutubePlayer` del visor (o una instància nova dins el modal) es mostra **sencer en 16:9** i, a sobre, una capa amb la **guia de retall** del format triat: rectangle 9:16 (o 1:1, 4:5) arrossegable horitzontalment, exterior enfosquit al 55%. No s'amaga ni es retalla el reproductor de YouTube (les polítiques de l'API de YouTube no permeten tapar ni modificar el reproductor; a més, retallar l'iframe amb CSS deixa la interfície de YouTube a mig quadre). L'iframe té `pointer-events: none` mentre s'arrossega la guia; el modal té els seus propis controls play/pausa/bucle via `postMessage` (cal afegir `play()`, `pause()` al `YoutubePlayerHandle`).
4. **Línia de temps**: no hi ha miniatures (no hi ha vídeo local): blocs de segments colorejats pel grup del parlant, text de les paraules quan s'amplia, nanses in/out amb *snap* a segments/paraules, marcador del capçal (actualitzat per `infoDelivery`, ~4 Hz; s'interpola amb `performance.now()` mentre reprodueix). Bucle: quan `t ≥ out` → `seekTo(in)`.
5. **Subtítols**: previsualització dels subtítols sobre la guia (overlay HTML) amb la plantilla triada.
6. **Accions**: «Exporta» → `POST /altaveu/clips` amb `exportar: [format]` → toast «Clip a la cua · L'avisarem quan estigui llest» amb enllaç. «Obre a l'editor» → crea el clip sense exportar i navega a l'editor (que mostrarà «Preparant la font…»).
7. **Mòbil**: el modal és un *bottom sheet* a pantalla completa; el reproductor a dalt, la línia de temps a baix amb nanses grans (44 px).

### 4.9 Permisos

Ja definit al commit 73d513c (no cal tornar-ho a fer, només validar):

| Clau | Nivells | Pare | Significat |
|---|---|---|---|
| `altaveu` | NONE / VIEW / EDIT | `plens` | VIEW: veure la cua, previsualitzar i **descarregar/compartir** exportacions. EDIT: crear clips (modal, menú del torn, selecció), editar, ampliar la font, exportar, duplicar, cancel·lar i reintentar. Els clips d'altri també són editables (treball d'equip); queda registrat a l'auditoria. |
| `altaveu.eliminar` | NONE / EDIT | `altaveu` | Esborrar clips i exportacions d'altri. **L'autor sempre pot esborrar els seus.** |

Proposta addicional:

- **No** separar `altaveu.exportar` a l'MVP: exportar és la finalitat d'editar; separar-ho obliga a un flux d'aprovació que no existeix. Si es vol limitar el consum de CPU, millor una **quota d'exportacions per dia i espai** (configurable).
- Fase 2: `altaveu.marca` (NONE/EDIT, pare `altaveu`) — editar el kit de marca i les plantilles de l'espai.
- Fase 3: `altaveu.aprovar` (NONE/EDIT) — si s'implementa el flux d'aprovació, llavors sí que l'exportació «final» quedaria subjecta a aprovació.
- Comprovació a les API: `requireMunicipiApi(slug, "altaveu", "VIEW"|"EDIT")`; la dependència de `plens` ja la resol el catàleg (`parent`). A més, el clip s'ha de filtrar sempre per `espaiId`.
- Auditoria (`audit()`): crear, exportar, descarregar, eliminar.

---

## 5. Arquitectura

### 5.1 Visió de conjunt

```
Visor del ple ──(modal / menú torn)──► POST /altaveu/clips ──► MunicipiClip (PENDENT)
                                                              │
                                     cua "municipi-altaveu" ◄─┘  (BullMQ o memòria)
                                              │
                    feina "preparar" ─────────┤ yt-dlp -J → ffmpeg (font 1080p + proxy 540p)
                                              │ + sprite de miniatures + ona + scdet + pòster
                                              ▼
                                     MunicipiClip (LLEST) ──► Editor (proxy via Range + overlay CSS)
                                              │                      │ PATCH edicio (autosave)
                                              │                      ▼
                    feina "renderitzar" ◄── POST /exportacions ── MunicipiClipExport (PENDENT)
                                              │ ASS generat + filter_complex → MP4
                                              ▼
                                     MunicipiClipExport (COMPLETAT) ──► descàrrega / compartir / notificació
```

Mòduls nous (noms orientatius, seguint les convencions del repo):

| Fitxer | Contingut |
|---|---|
| `lib/altaveu.ts` | **Part pura** (importable des del client, testejable): tipus `EdicioClip`, esquema zod, `migrarEdicio()`, formats i dimensions, geometria del reenquadrament, mapatge temps ple → sortida, generació de línies de subtítols, repartiment proporcional, plantilles, hash d'edició. |
| `lib/altaveu-ass.ts` | Generació del fitxer ASS (pura, testejable amb *snapshots*). |
| `lib/altaveu-ffmpeg.ts` | Construcció d'arguments d'ffmpeg (pura) — com `argsFfmpegVideo` al Parlament. |
| `lib/altaveu-pipeline.ts` | Servidor: cua, workers, descàrrega, preparació, render, neteja, recuperació en arrencar. |
| `lib/altaveu-db.ts` | Selects i serialització de clips/exportacions. |
| `app/api/municipi/[slug]/altaveu/**` | Rutes (§8). |
| `components/municipi/altaveu/**` | Cua, editor, modal, overlay de previsualització, línia de temps. |
| `__tests__/altaveu*.test.ts` | Geometria, subtítols, ASS, arguments d'ffmpeg, migració d'edició. |

### 5.2 Descàrrega del tros (preparació)

**Interval de la font**: `fontInici = max(0, tallInici − M)`, `fontFi = min(duradaSegons, tallFi + M)`, `M = ALTAVEU_MARGE_SEGONS` (60). Arrodonit a 0,001 s.

**Per què no `--download-sections` sense més**: yt-dlp passa `-ss` a ffmpeg amb `-c copy`; el tall comença al **fotograma clau anterior** (a YouTube, fins a 2-5 s abans) i el desfasament real queda desconegut o s'implementa amb *edit lists* que no tots els reproductors/filtres respecten. Per a un editor on el temps és la dada principal, cal que el segon 0 del fitxer sigui exactament `fontInici`.

**Opció recomanada (A)** — dues ordres, totes dues amb `ytdlpBaseArgs()` (cookies, `--js-runtimes node`, etc.):

1. Resoldre les URL directes i les capçaleres:

```bash
yt-dlp --no-playlist --no-warnings -J \
  -f "bv*[height<=1080][vcodec^=avc1]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]" \
  "https://www.youtube.com/watch?v=$YOUTUBE_ID"
# → requested_formats[0].url (vídeo), requested_formats[1].url (àudio), http_headers, width, height, fps
#   (si és un format combinat: .url)
```

2. Una sola passada d'ffmpeg que llegeix amb *seek* HTTP (Range) i **recodifica** (tall exacte), generant **dues sortides**:

```bash
nice -n 10 ffmpeg -hide_banner -nostdin -loglevel error -y -progress pipe:1 \
  -user_agent "$UA" -headers "$HEADERS" -ss 1234.000 -i "$VIDEO_URL" \
  -user_agent "$UA" -headers "$HEADERS" -ss 1234.000 -i "$AUDIO_URL" \
  -t 245.000 -map 0:v:0 -map 1:a:0 \
    -c:v libx264 -preset veryfast -crf 18 -g 25 -keyint_min 25 -sc_threshold 0 -pix_fmt yuv420p \
    -c:a aac -b:a 160k -ar 48000 -movflags +faststart  font.mp4 \
  -t 245.000 -map 0:v:0 -map 1:a:0 -vf "scale=-2:540" \
    -c:v libx264 -preset veryfast -crf 27 -g 12 -keyint_min 12 -sc_threshold 0 -pix_fmt yuv420p -profile:v main \
    -c:a aac -b:a 96k -movflags +faststart  proxy.mp4
```

- `font.mp4`: 1080p (o la qualitat original si és menor), GOP d'1 s → base del render.
- `proxy.mp4`: 540p, GOP de ~0,5 s → *scrubbing* fluid al navegador mòbil, ~1-1,5 Mbps (un tros de 4 min ≈ 30-45 MB).
- El progrés surt de `-progress pipe:1` (`out_time_us / durada`), igual que al mòdul del Parlament.
- Prova local: 20 s 1080p → les dues sortides en 10 s (1,9× temps real en 4 nuclis). Al NAS cal esperar ~0,5-1× temps real: un tros de 4 min (clip d'1-2 min + marges) ≈ 4-8 min. Per això el marge és configurable i la preparació comença **en el moment de crear el clip**, abans que l'usuari obri l'editor.

**Opció B (reserva)** si la lectura directa falla (403 de googlevideo, URL caducades):

```bash
yt-dlp … -f "<mateix selector>" --download-sections "*1234.000-1479.000" --force-keyframes-at-cuts \
  --merge-output-format mp4 -o raw.mp4 URL
# i després ffmpeg -i raw.mp4 → font.mp4/proxy.mp4 com a dalt (sense -ss)
```

Funciona però recodifica dues vegades i és més lent; només com a reintent automàtic.

**Derivats** (a partir del proxy, barats):

```bash
# Sprite de miniatures per a la línia de temps: 1 fotograma cada 2 s, 160 px d'alt, 20 columnes
ffmpeg -i proxy.mp4 -vf "fps=1/2,scale=-2:90,tile=20x7" -q:v 5 -frames:v 1 sprite.jpg    # files = ceil(n/20)

# Pòster (fotograma a la meitat del tall)
ffmpeg -ss $MEITAT -i proxy.mp4 -frames:v 1 -vf scale=-2:360 -q:v 4 poster.jpg

# Ona: PCM mono 8 kHz per stdout → Node calcula pics cada 20 ms (50/s) → ona.json (Int8 0-127)
ffmpeg -i proxy.mp4 -vn -ac 1 -ar 8000 -f s16le -

# Canvis de pla (talls de càmera)
ffmpeg -i proxy.mp4 -vf "scdet=threshold=10:sc_pass=0,metadata=print:file=-" -an -f null -
```

**Ampliar més enllà del marge**: `POST …/accions { accio: "ampliar", inici, fi }` → estat `AMPLIANT`; es descarrega el **nou interval complet** (més simple i robust que concatenar trossos), es reemplacen font/proxy/derivats atòmicament (escriure a `tmp/` i `rename`), i l'edició no es toca (temps absoluts). L'editor ho mostra com una barra «Ampliant la font… podeu continuar editant el text».

**Fitxers** (relatius a `DRIVE_ROOT_PATH`, fora del Drive d'usuari):

```
altaveu/<espaiId>/<clipId>/font.mp4
altaveu/<espaiId>/<clipId>/proxy.mp4
altaveu/<espaiId>/<clipId>/sprite.jpg · sprite.json (columnes, interval, mida de cel·la)
altaveu/<espaiId>/<clipId>/ona.json
altaveu/<espaiId>/<clipId>/poster.jpg
altaveu/<espaiId>/<clipId>/exports/<exportId>.mp4 · <exportId>.jpg · <exportId>.srt
altaveu/<espaiId>/<clipId>/tmp/…   (s'esborra sempre en acabar/fallar)
```

### 5.3 Model de dades (Prisma)

```prisma
model MunicipiClip {
  id      String         @id @default(cuid())
  espaiId String
  espai   EspaiMunicipal @relation(fields: [espaiId], references: [id], onDelete: Cascade)
  pleId   String
  ple     MunicipiPle    @relation(fields: [pleId], references: [id], onDelete: Cascade)
  autorId String?
  autor   User?          @relation("MunicipiClipAutor", fields: [autorId], references: [id], onDelete: SetNull)
  /// Darrer usuari que n'ha desat l'edició
  editorId String?

  titol String?

  /// PENDENT | DESCARREGANT | PREPARANT | LLEST | AMPLIANT | ERROR | CANCELLAT | ARXIVAT
  estat   String  @default("PENDENT")
  /// 0-100
  progres Int     @default(0)
  fase    String?
  error   String?
  intents Int     @default(0)

  /// TORN | SELECCIO | MOMENT_IA | CERCA | MANUAL
  origenTipus String  @default("TORN")
  /// Interval de la intervenció d'origen (segons del ple) — per a «Torna al torn»
  origenInici Float
  origenFi    Float
  /// Índexs de segments d'origen, clau del moment IA... (lliure, curt)
  origenRef   String?
  /// Regidor principal (filtre de la cua, nom de fitxer)
  regidorId   String?

  /// Desnormalitzat de edicio.trams per a la llista i els filtres
  tallInici Float
  tallFi    Float
  duradaSegons Float

  /// Tros descarregat (segons del ple). null = encara no n'hi ha
  fontInici    Float?
  fontFi       Float?
  fontPath     String?
  proxyPath    String?
  fontMida     Int?
  proxyMida    Int?
  fontAmplada  Int?
  fontAlcada   Int?
  fontFps      Float?
  spritePath   String?
  onaPath      String?
  posterPath   String?
  /// Canvis de pla detectats (segons del ple): number[]
  plans        Json?
  /// Format de vídeo triat a yt-dlp (diagnòstic): "137+140"
  fontFormat   String?

  /// EdicioClip versionat (lib/altaveu.ts)
  edicio   Json
  /// Concurrència optimista: cada PATCH l'incrementa
  revisio  Int      @default(0)
  editatAt DateTime?

  /// Exportacions a encuar quan la font estigui llesta (p. ex. ["9:16"])
  exportarEnLlest String[] @default([])

  exportacions MunicipiClipExport[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([espaiId, estat])
  @@index([espaiId, createdAt])
  @@index([pleId])
  @@index([estat, updatedAt])
}

model MunicipiClipExport {
  id      String       @id @default(cuid())
  clipId  String
  clip    MunicipiClip @relation(fields: [clipId], references: [id], onDelete: Cascade)
  autorId String?
  autor   User?        @relation("MunicipiClipExportAutor", fields: [autorId], references: [id], onDelete: SetNull)

  /// "9:16" | "1:1" | "4:5" | "16:9"
  format  String
  /// PENDENT | RENDERITZANT | COMPLETAT | ERROR | CANCELLAT
  estat   String  @default("PENDENT")
  progres Int     @default(0)
  fase    String?
  error   String?
  intents Int     @default(0)

  /// Hash de l'edició (part rellevant per a aquest format) + font: si canvia, l'export queda desactualitzat
  edicioHash String
  /// Còpia de l'edició usada (traçabilitat i re-render idèntic)
  edicio     Json

  path      String?
  srtPath   String?
  posterPath String?
  mida      Int?
  durada    Float?
  amplada   Int?
  alcada    Int?
  renderMs  Int?
  descarregues Int @default(0)

  createdAt   DateTime  @default(now())
  completatAt DateTime?

  @@index([clipId, format])
  @@index([estat, createdAt])
}

/// Temps per paraula de la transcripció d'un ple (separat de `transcripcio` per no
/// inflar el JSON que descarrega el visor). Es regenera en cada transcripció nova.
model MunicipiPleParaules {
  pleId     String      @id
  ple       MunicipiPle @relation(fields: [pleId], references: [id], onDelete: Cascade)
  /// ParaulesPle (lib/municipi-plens.ts)
  dades     Json
  /// "runpod" (transcripció del ple sencer) — per a la Fase 2 també les re-alineacions per clip viuen a l'edició
  font      String      @default("runpod")
  createdAt DateTime    @default(now())
}
```

Relacions inverses a afegir: `EspaiMunicipal.clips`, `MunicipiPle.clips`, `MunicipiPle.paraules MunicipiPleParaules?`, `User.clipsAltaveu`, `User.exportsAltaveu`. Valor nou `ALTAVEU` a `enum NotificacioTipus`.

**Format de `MunicipiPleParaules.dades`** (compacte: un ple de 3 h ≈ 25.000 paraules ≈ 0,6 MB):

```ts
export interface ParaulesPle {
  versio: 1;
  /** Mateix índex que transcripcio.segments; null si el segment no en té */
  segments: Array<Array<[inici: number, fi: number, paraula: string]> | null>;
}
```

Canvis al pipeline de plens (prerequisit de l'MVP, petit): afegir `words: true` a l'entrada de `submitJob`; una funció nova `extreureParaules(output)` a `lib/municipi-plens.ts` (pura) i fer `upsert` de `MunicipiPleParaules` a `desarResultat`; esborrar-la quan es retranscriu. El visor no la carrega mai.

### 5.4 Esquema de l'edició (`edicio` Json, versionat)

Principis: **temps en segons absoluts del ple** (Float, precisió 0,01 s); **posicions en coordenades normalitzades 0-1 del quadre de sortida** (independents de la resolució); **mides tipogràfiques en píxels de la sortida a 1080 px d'ample de referència** (escalades per format); `id` estables (nanoid) per a cada element per al desfer/refer i el React key.

```ts
// lib/altaveu.ts
export type FormatClip = "9:16" | "1:1" | "4:5" | "16:9";

export const FORMATS: Record<FormatClip, { w: number; h: number; safe: Marges }> = {
  "9:16": { w: 1080, h: 1920, safe: { dalt: 0.10, baix: 0.20, esquerra: 0.06, dreta: 0.12 } }, // UI de Reels/TikTok
  "1:1":  { w: 1080, h: 1080, safe: { dalt: 0.05, baix: 0.05, esquerra: 0.05, dreta: 0.05 } },
  "4:5":  { w: 1080, h: 1350, safe: { dalt: 0.05, baix: 0.08, esquerra: 0.05, dreta: 0.05 } },
  "16:9": { w: 1920, h: 1080, safe: { dalt: 0.05, baix: 0.08, esquerra: 0.05, dreta: 0.05 } },
};
interface Marges { dalt: number; baix: number; esquerra: number; dreta: number }

export interface EdicioClipV1 {
  versio: 1;

  /** Trams que es conserven, ordenats i sense solapar (segons del ple). MVP: tots dins [fontInici, fontFi]. */
  trams: Tram[];

  /** Format que es mostra a l'editor (els altres formats conserven el seu enquadrament) */
  formatActiu: FormatClip;
  /** Enquadrament per format; si falta un format, es deriva del per defecte */
  enquadres: Partial<Record<FormatClip, Enquadre>>;

  subtitols: Subtitols;
  /** Rètols de parlant (lower thirds) */
  retols: Retol[];
  /** Ganxo/títol, cites i altres textos lliures */
  textos: TextSuperposat[];
  barraProgres: BarraProgres;
  audio: AudioClip;

  /** Text suggerit per a la publicació (no es renderitza) */
  publicacio?: { text: string; enllacAlMoment: boolean };
}

export interface Tram {
  id: string;
  inici: number;  // segons del ple
  fi: number;     // segons del ple (> inici + 0.2)
  /** Fase 2: id de MunicipiClipFont; absent = la font del clip */
  fontId?: string;
}

export interface Enquadre {
  /** retall: crop; encaixat: vídeo sencer amb bandes; difuminat: vídeo sencer sobre fons difuminat */
  mode: "retall" | "encaixat" | "difuminat";
  /** Centre del retall en coordenades normalitzades del vídeo FONT (0-1) */
  cx: number;
  cy: number;
  /** 1 = el retall més gran possible amb la relació d'aspecte de sortida; màx. 3 */
  zoom: number;
  /** Color de les bandes (mode encaixat), #rrggbb */
  fons?: string;
  /** Fase 2: fotogrames clau (temps absolut del ple) amb interpolació lineal o «salt» a cada pla */
  claus?: Array<{ t: number; cx: number; cy: number; zoom: number; interp: "lineal" | "salt" }>;
}

export type PlantillaSubtitolsId = "classic" | "ressaltat" | "paraula" | "caixa";

export interface EstilText {
  font: FontId;             // "inter-800" | "montserrat-900" | "archivo-black" | "atkinson-700" ...
  mida: number;             // px de sortida per a 1080 px d'ample (es reescala per a 16:9)
  color: string;            // #rrggbb
  colorRessaltat?: string;  // paraula activa (karaoke)
  contorn: number;          // px (0 = sense)
  colorContorn: string;
  ombra: number;            // px
  caixa?: { color: string; opacitat: number; farciment: number; radi: number };
  majuscules: boolean;
  alineacio: "esquerra" | "centre" | "dreta";
  interlineat: number;      // 1.0-1.5
}

export interface Subtitols {
  activat: boolean;
  plantilla: PlantillaSubtitolsId;
  estil: EstilText;
  /** Posició vertical del centre de la caixa de text (0 = dalt, 1 = baix), per format */
  posicioY: Partial<Record<FormatClip, number>>;
  /** Partició */
  maxCaractersLinia: number;   // p. ex. 26 (9:16), 32 (1:1, 4:5), 42 (16:9)
  maxLinies: 1 | 2 | 3;
  paraulesPerGrup?: number;    // plantilla «paraula»: 1-3
  /** Color del text per parlant (rèpliques): regidorId|speaker → #rrggbb */
  colorPerParlant?: Record<string, string>;
  linies: LiniaSubtitol[];
  /** D'on surten els temps per paraula */
  origenTemps: "paraules" | "proporcional" | "realineat";
}

export interface LiniaSubtitol {
  id: string;
  inici: number;               // segons del ple
  fi: number;
  /** Text tal com es mostrarà; «\n» = salt de línia explícit (no es fa ajust automàtic) */
  text: string;
  /** Temps per paraula (alineats amb les paraules de `text` separades per espais); absent = proporcional al render */
  paraules?: Array<{ t: string; inici: number; fi: number }>;
  parlant?: string | null;     // regidorId o speaker
  /** Editat a mà (no es sobreescriu en «Regenera») */
  manual?: boolean;
  /** Reducció de mida per encabir-la (calculada al client amb la mètrica real de la font) */
  escala?: number;             // 0.6-1
}

export interface Retol {
  id: string;
  inici: number;
  fi: number;
  regidorId?: string | null;
  nom: string;
  /** «PSC · Portaveu» (grup el dia del ple + càrrec) */
  linia2?: string;
  color: string;               // color del grup
  plantilla: "barra" | "targeta";
  /** Posició de l'angle inferior esquerre (normalitzada a la sortida), per format */
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
  /** Fase 2 */
  foto?: boolean;
}

export interface TextSuperposat {
  id: string;
  tipus: "ganxo" | "titol" | "cita" | "lliure";
  inici: number;
  fi: number;
  text: string;
  estil: EstilText;
  /** Centre normalitzat a la sortida, per format */
  posicio: Partial<Record<FormatClip, { x: number; y: number }>>;
  ampladaMax: number;          // fracció de l'amplada útil (0-1)
  animacio: "cap" | "fosa" | "puja";
}

export interface BarraProgres {
  activat: boolean;
  posicio: "dalt" | "baix";
  color: string;
  gruix: number;               // px de sortida
}

export interface AudioClip {
  normalitzar: boolean;        // loudnorm −14 LUFS
  volum: number;               // dB, −20..+10
  fosaEntrada: number;         // s
  fosaSortida: number;         // s
}

export type EdicioClip = EdicioClipV1;              // unió de versions quan n'hi hagi més
export function migrarEdicio(raw: unknown): EdicioClip { /* switch(raw.versio) → valida amb zod */ }
```

Regles i funcions pures clau (totes a `lib/altaveu.ts`, compartides client/servidor):

- **Durada de sortida**: `Σ (tram.fi − tram.inici)`.
- **`pleASortida(t)`**: si `t` cau dins el tram *k*: `offset_k + (t − tram_k.inici)`; si cau en un buit → `null`. Els subtítols/rètols/textos es retallen als trams i es divideixen si un tram els parteix.
- **Geometria del retall** (idèntica al client i al servidor): font `sw×sh`, sortida `W×H`, `A = W/H`, `S = sw/sh`.
  - `zoom = 1`: si `A < S` → `ch = sh, cw = sh·A`; si no → `cw = sw, ch = sw/A`.
  - `cw /= zoom; ch /= zoom` (arrodonits a parell).
  - `x = clamp(cx·sw − cw/2, 0, sw − cw)`, `y = clamp(cy·sh − ch/2, 0, sh − ch)` (arrodonits a enter).
  - Resolució efectiva = `cw` px d'ample; avís si `cw < 0.5·W`.
- **Hash d'exportació**: `sha1(JSON canònic de { trams, enquadres[format], subtitols, retols, textos, barraProgres, audio, fontInici })`.
- **Generació de línies de subtítols** (`generarLinies(segments, paraules?, trams, opcions)`):
  1. Agafa els segments que intersequen els trams; si hi ha paraules amb temps, les usa; si no, **repartiment proporcional**: el temps del segment `[s,e]` es reparteix entre les paraules segons pes `max(2, nº de caràcters alfanumèrics) + 3 si acaba en signe de puntuació` (les pauses de puntuació s'assignen a la paraula anterior). Marca `origenTemps: "proporcional"`.
  2. Agrupa paraules en línies: nova línia si se supera `maxCaractersLinia`, hi ha una pausa > 0,6 s, canvia el parlant, o hi ha `.?!` (i `,;:` si la línia ja té ≥ 60% de la llargada). Durada mínima 0,8 s, màxima 6 s, buit mínim entre línies 0,04 s.
  3. Parteix en `maxLinies` amb `\n` explícit (equilibrant la llargada de les dues línies).
  4. Neteja: elimina emojis, normalitza `l.l` → `l·l`, cometes tipogràfiques.

### 5.5 Cua de feines

Seguint exactament el patró de `lib/municipi-plens-pipeline.ts`:

- **Cua BullMQ `municipi-altaveu`** amb dos noms de feina: `preparar` (`{ clipId, intent }`, `jobId: prep-<clipId>-<intent>`) i `renderitzar` (`{ exportId }`, `jobId: exp-<exportId>`). Opcions: `attempts: 1` (el pipeline desa `ERROR` i l'usuari reintenta), `removeOnComplete: { age: 3600, count: 500 }`, `removeOnFail: { age: 86400 }`, `lockDuration: 120_000`.
- **Un Worker** amb `concurrency = CONC_DESCARREGA + CONC_RENDER` i **dos semàfors en procés** (`semPreparar`, `semRender`) perquè una preparació llarga no bloquegi els renders i a l'inrevés. Sense Redis: **dues cues en memòria** (`pendentsPrep`, `pendentsRender`, `bombejar()`), igual que `pendents/enCurs`.
- **Prioritat**: renders abans que preparacions (l'usuari està esperant); dins de cada tipus, FIFO. Posició a la cua calculada a la BD (`count` d'estats actius anteriors per `createdAt`) i retornada a la llista.
- **Cancel·lació**: `Map<id, AbortController>` → `child.kill("SIGKILL")` (com `runYtdlp`) + estat `CANCELLAT` + esborrar `tmp/`. Les feines comproven l'estat a la BD entre passos (`estatActual()`), com fa `seguir()`.
- **Arrencada**: `startAltaveuWorker()` des de `instrumentation-node.ts` (al costat de `startPlensWorker`), i `recuperarAltaveu()`: torna a encuar clips en `PENDENT|DESCARREGANT|PREPARANT|AMPLIANT` i exportacions en `PENDENT|RENDERITZANT` (els fitxers a mitges de `tmp/` es descarten).
- **Protecció de la màquina**: `nice -n ALTAVEU_NICE`, `-threads`, no començar si `espaiLliureGb() < ALTAVEU_MIN_LLIURE_GB` (reutilitzar la funció del Parlament movent-la a un mòdul comú), quota per espai, límit de durada.
- **Neteja** (cron diari a `instrumentation-node.ts`, p. ex. `50 3 * * *`):
  - Clips `LLEST` amb `editatAt`/`updatedAt` > `ALTAVEU_FONT_RETENCIO_DIES` → esborrar font/proxy/sprite/ona, estat `ARXIVAT` (es pot restaurar: torna a descarregar).
  - Exportacions `COMPLETAT` > `ALTAVEU_EXPORT_RETENCIO_DIES` → esborrar fitxer, marcar `path = null` (la fila es conserva com a historial).
  - Clips `ERROR|CANCELLAT` > 7 dies → esborrar fitxers.
  - Directoris `tmp/` orfes.
- **Notificació**: en acabar o fallar un render, `notify([autorId], { tipus: "ALTAVEU", titol: "Clip exportat: …", url: "/municipi/<slug>/altaveu?clip=<id>" })`.

### 5.6 Render amb ffmpeg

Passos del worker `renderitzar`:

1. Carrega clip + exportació; verifica que la font cobreix tots els trams (si no → error «Cal ampliar la font»).
2. Genera `tmp/<exportId>.ass` amb `lib/altaveu-ass.ts` (PlayRes = resolució de sortida; temps **de sortida**).
3. Construeix el `filter_complex` amb `lib/altaveu-ffmpeg.ts` (temps de trams convertits a temps del fitxer: `t − fontInici`).
4. Executa ffmpeg amb `-progress pipe:1` (progrés = `out_time / duradaSortida`), escriu a `tmp/` i fa `rename` a `exports/`.
5. Genera pòster i `.srt` (temps de sortida).
6. Desa mida, durada, `renderMs`; estat `COMPLETAT`; notifica.

#### 5.6.1 Fitxer ASS generat (exemple 9:16, plantilla «ressaltat»)

```ass
[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Inter,77,&H0000E5FF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,0,2,80,130,420,1
Style: RetolNom,Inter,53,&H00FFFFFF,&H00FFFFFF,&H00814C0F,&H80000000,-1,0,0,0,100,100,0,0,3,18,0,1,70,70,430,1
Style: Ganxo,Archivo Black,84,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,26,0,8,70,130,200,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:03.20,Sub,,0,0,0,,{\k40}Això {\k35}no {\k60}és {\k45}cert, {\k90}senyora
Dialogue: 1,0:00:00.00,0:00:04.00,RetolNom,,0,0,0,,{\fad(250,250)}Maria Puig\N{\fs38\b0}ERC · Portaveu
Dialogue: 2,0:00:00.00,0:00:03.00,Ganxo,,0,0,0,,{\fad(200,300)}«Això no és cert»
```

Detalls:

- Colors ASS en `&HAABBGGRR` (alfa invertit: `00` = opac). Funció `hexAAss("#FFE500", opacitat)`.
- **Karaoke**: `{\kNN}` en centisegons; `PrimaryColour` = color de la paraula ja dita/activa, `SecondaryColour` = color de la pendent. Si hi ha `paraules[]` amb temps, `NN = round((fi_i − inici_i)·100)` i el buit entre paraules s'afegeix a la paraula anterior; si no, el repartiment proporcional de §5.4.
- **Plantilla «paraula a paraula»**: un `Dialogue` per paraula activa, amb el grup de 1-3 paraules i l'activa acolorida (`{\c&H..&}`) i amb un petit «pop» (`{\t(0,80,\fscx108\fscy108)\t(80,160,\fscx100\fscy100)}`).
- **`WrapStyle: 2`** (sense ajust automàtic): els salts de línia els decideix `generarLinies` (`\N`) → **mateixa partició** al navegador (`white-space: pre`).
- **Mida de font**: libass interpreta `Fontsize` com l'alçada `ascender + descender` (mètriques *win*/*hhea*), no com la «em» de CSS. Cada font del catàleg porta `factorAss = (ascender + |descender|) / unitsPerEm` (Inter ≈ 1,21) i `FontsizeASS = midaCSS × factorAss`. Al catàleg de fonts (`lib/altaveu.ts`) s'han de mesurar amb `fontkit`/`opentype` un cop i guardar-ho com a constant. Validació visual amb el «fotograma renderitzat» (Fase 2) i amb tests de captura.
- **Contorn**: ASS `Outline` = px a cada costat; CSS equivalent `-webkit-text-stroke: 2·outline` amb `paint-order: stroke fill`.
- **Rètol** amb `BorderStyle=3` (caixa opaca darrere el text; amb libass el color de la caixa és `OutlineColour`, no `BackColour`, i el farciment és el valor d'`Outline`) i una barra de color del grup com un segon `Dialogue` de dibuix vectorial (`{\p1}m 0 0 l 12 0 l 12 110 l 0 110{\p0}`) posicionat amb `\pos`.
- **Escapament**: `{`, `}` i `\` del text d'usuari s'escapen (`\{`, `\}`, `\\` no és vàlid a ASS → substituir per `＼`); salts de línia → `\N`.

#### 5.6.2 Comanda de render 9:16 amb retall, dos trams, subtítols, rètol, ganxo i barra (provada)

Font 1920×1080, trams `[fontInici+1.20, fontInici+6.40]` i `[fontInici+8.00, fontInici+14.50]`, retall `zoom=1.25` → `cw=486, ch=864, x=690, y=108`:

```bash
nice -n 10 ffmpeg -hide_banner -nostdin -loglevel error -y -progress pipe:1 \
  -i font.mp4 \
  -f lavfi -i "color=c=0xFFE500:s=1080x12:r=25" \
  -filter_complex "\
[0:v]trim=start=1.20:end=6.40,setpts=PTS-STARTPTS[v0];\
[0:a]atrim=start=1.20:end=6.40,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=5.18:d=0.02[a0];\
[0:v]trim=start=8.00:end=14.50,setpts=PTS-STARTPTS[v1];\
[0:a]atrim=start=8.00:end=14.50,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=6.48:d=0.02[a1];\
[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][ac];\
[vc]crop=486:864:690:108,scale=1080:1920:flags=lanczos,setsar=1,\
ass=tmp/EXP.ass:fontsdir=/app/public/fonts/altaveu[vs];\
[vs][1:v]overlay=x='-W+W*t/11.70':y=H-12:shortest=1,format=yuv420p[vout];\
[ac]highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:d=0.15,afade=t=out:st=11.40:d=0.3,aresample=48000[aout]" \
  -map "[vout]" -map "[aout]" \
  -c:v libx264 -preset veryfast -crf 20 -profile:v high -level 4.1 -r 25 \
  -c:a aac -b:a 128k -movflags +faststart \
  -metadata title="Ganxo del clip" -metadata comment="Ple <data> · youtu.be/<id>?t=<s>" \
  tmp/EXP.mp4
```

Notes:

- Amb un sol tram s'estalvia el `concat` (`trim`/`atrim` directes).
- La barra de progrés es fa amb `overlay` d'una font `color` que es desplaça (`x = −W + W·t/D`); el `drawbox` no accepta temps a l'amplada.
- `-r` = fps de la font (limitat a 30). Per a 16:9 `scale=1920:1080`.
- Mida orientativa: 60 s 1080×1920 CRF 20 de ple (imatge estàtica) ≈ 8-20 MB.
- Si es preveu render només de 9:16 amb font 1080p, la resolució efectiva és 607 px d'ample (escalada 1,78×). És acceptable a mòbil; per això el zoom es limita i s'avisa.

#### 5.6.3 Variants d'enquadrament

```bash
# encaixat (bandes de color) — 16:9 dins de 9:16
[vc]scale=1080:-2,pad=1080:1920:0:(oh-ih)/2:color=0x0F172A,setsar=1,ass=…[vs]

# difuminat (provada)
[vc]split=2[a][b];\
[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=30,eq=brightness=-0.08[bg];\
[b]scale=1080:-2[fg];\
[bg][fg]overlay=x=0:y=(H-h)/2,setsar=1,ass=…[vs]
# Optimització: difuminar a 1/4 de resolució i escalar (gblur a 1080×1920 és car): 
# [a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=sigma=8,scale=1080:1920[bg]

# Fase 2 — pan animat (només x/y; crop admet expressions de t, però no w/h variables):
crop=486:864:'if(lt(t,4),690,if(lt(t,6),690+(t-4)*120,930))':108
# Zoom animat → scale amb eval=frame + crop, o zoompan; no MVP.
```

#### 5.6.4 Fotograma de previsualització (Fase 2)

La mateixa cadena amb `-ss <t_sortida>` aplicat després del `concat` (`trim` addicional) i `-frames:v 1 -f image2 -c:v png` → resposta `image/png`. Serveix per verificar al mòbil que el render final quadra amb la previsualització.

### 5.7 Servei de fitxers

Rutes autenticades (`requireMunicipiApi(slug, "altaveu", "VIEW")` + filtre per `espaiId`), servides amb **`serveFile()` de `lib/drive-preview.ts`** (Range 206, `Accept-Ranges`, ETag, HEAD), com la ruta de vídeos del Parlament:

- `GET|HEAD …/clips/[id]/media/proxy` → `proxy.mp4` inline (editor).
- `GET|HEAD …/clips/[id]/media/font` → `font.mp4` inline (escriptori amb bona connexió: commutador «Alta qualitat»).
- `GET …/clips/[id]/media/sprite`, `…/media/ona`, `…/media/poster` → `Cache-Control: private, max-age=86400` + ETag.
- `GET|HEAD …/clips/[id]/exportacions/[expId]/fitxer[?descarrega=1]` → inline (previsualització) o `attachment` amb nom net.
- `GET …/clips/[id]/exportacions/[expId]/srt` → `text/plain` (`.srt`) i `?format=vtt`.

Totes amb `export const dynamic = "force-dynamic"` i comprovació d'`id` amb regex com fa la ruta del Parlament.

### 5.8 Previsualització al client

**Element base**: `<video playsinline muted={false} preload="auto" src=".../media/proxy">` dins un contenidor amb la relació d'aspecte del format i `overflow: hidden`.

**Reenquadrament**: el `<video>` es dimensiona amb la mateixa geometria de §5.4: escala `s = Wvista / cw`; `width = sw·s`, `height = sh·s`, `transform: translate(−x·s, −y·s)` (amb `will-change: transform`). Modes encaixat/difuminat: un segon `<video>` (mateix `src`, `muted`) com a fons amb `filter: blur(24px) brightness(0.92)` escalat — a mòbil gama baixa, substituir per un `<canvas>` que copia un fotograma cada 500 ms o pel pòster difuminat.

**Overlays**: capa HTML absoluta amb `font-size` en `cqw` (*container query units*) o un factor `s = Wvista / W` aplicat a les mides de sortida; mateixos TTF via `@font-face` des de `/fonts/altaveu/`; `white-space: pre` (salts explícits). Rètols, textos i barra de progrés són components purs `f(tSortida, edicio, format)` → DOM.

**Sincronització**:

- `requestVideoFrameCallback` (Chrome, Safari ≥ 15.4) per obtenir `mediaTime` exacte; reserva `requestAnimationFrame` + `currentTime`.
- Estat React només quan canvia la línia/rètol actiu; el progrés del karaoke i la barra es pinten amb **variables CSS** (`--progres`) actualitzades directament al DOM, sense re-render.
- **Trams**: en reproduir, si `currentTime` entra en un buit → `currentTime = inici del tram següent` (salt visible de ~50-150 ms; acceptable a l'editor, el render és perfecte). Opcional: precarregar el següent tram en un segon `<video>` i alternar (doble búfer) per a talls nets — Fase 2.
- Temps: el `<video>` treballa en temps de fitxer; `tPle = tFitxer + fontInici`; `tSortida = pleASortida(tPle)`.

**Rendiment mòbil**: proxy 540p amb GOP 0,5 s (seeks ràpids); `transform` en lloc de canviar `width/left`; miniatures amb un sol sprite (posicions de `background-position`); ona dibuixada en un `<canvas>` amb només el rang visible; llista de subtítols virtualitzada; arrossegar el capçal fa `fastSeek()` on existeix (Safari/Firefox) i `currentTime` amb *throttle* de 60 ms; `preload="auto"` només a Wi‑Fi (`navigator.connection.saveData`).

**Alternatives avaluades**:

| Opció | Pros | Contres | Decisió |
|---|---|---|---|
| **ffmpeg.wasm** al navegador | Render sense servidor | Necessita `SharedArrayBuffer` → COOP/COEP `require-corp`, que **bloqueja l'iframe de YouTube** i altres recursos; CSP actual sense `wasm-unsafe-eval`; 25-30 MB de wasm; 10-50× més lent que natiu; a iOS es queda sense memòria amb vídeos d'1-2 min 1080p; libass a wasm cal compilar-lo a part | **No** |
| **WebCodecs + Canvas** (render al client) | Ràpid amb acceleració, sense servidor | Cal reimplementar el compositor i el *muxer* MP4 (mp4-muxer), subtítols i àudio (AudioEncoder AAC no és a tot arreu; Safari parcial); resultat diferent per dispositiu; bateria | **No** per a l'exportació; **potser** a la Fase 3 per a la previsualització fotograma a fotograma |
| **Render al servidor** (ffmpeg natiu) | Ja hi és, determinista, libass, ràpid, el mòbil només descarrega | CPU del NAS; cal cua | **Sí** |
| **Previsualització = render real a baixa resolució** | WYSIWYG perfecte | Latència de segons a cada canvi | Només com a «fotograma de comprovació» (Fase 2) |

### 5.9 Modal ràpid: què passa en exportar

1. Client: construeix una `EdicioClip` per defecte (`trams = [{in, out}]`, `enquadres[format] = { mode: "retall", cx, cy: 0.5, zoom: 1 }` del retall triat a la guia, plantilla de subtítols, rètol automàtic, ganxo opcional).
2. `POST /altaveu/clips { pleId, origen, inici, fi, edicio, exportar: ["9:16"] }`.
3. Servidor: valida (durada, permisos, ple `COMPLETAT`), **genera les línies de subtítols al servidor** (font de veritat: transcripció + paraules) si el client no les ha enviat, crea el clip (`PENDENT`, `exportarEnLlest = ["9:16"]`) i encua `preparar`.
4. Preparació → `LLEST` → encua automàticament `renderitzar` per a cada format de `exportarEnLlest`.
5. Notificació «Clip exportat» amb enllaç a la cua (on es pot descarregar/compartir o obrir a l'editor per retocar).

---

## 6. UX d'edició (interaccions)

### 6.1 Estructura comuna

Panells: **Previsualització** (amb guia de zones segures commutables), **Línia de temps**, **Eines** (Tall · Subtítols · Format · Text · Rètol · Àudio · Exporta) i **Transcripció del tros** (text clicable de font ± marge, amb les paraules fora del tall en gris).

### 6.2 Mòbil (vertical)

- Disposició: previsualització a dalt (≈ 45% de l'alçada), línia de temps al mig, barra d'eines inferior amb pestanyes; cada eina obre un *bottom sheet* que no tapa la previsualització.
- **Línia de temps**: arrossegament horitzontal per desplaçar; **pinça** per fer zoom temporal (de 3 s a tota la font visible); capçal fix al centre (model CapCut: es mou el contingut, no el capçal) → precisió amb el polze.
- **Nanses in/out**: zona tàctil de 44×64 px; en arrossegar, **lupa** amb la paraula sota la nansa i el temps; *snap* (paraula, segment, canvi de pla, silenci) amb **vibració** curta (`navigator.vibrate(8)` a Android); mantenir premut 400 ms desactiva el *snap* temporalment (mode fi).
- Botons de context a la nansa seleccionada: «−1 frase», «−5 s», «+5 s», «+1 frase», «Al silenci».
- **Previsualització**: un dit arrossega el retall; pinça fa zoom del retall; doble toc el centra; toc sobre un subtítol/rètol/text el selecciona (contorn) i obre la seva eina; arrossegar un text el mou (amb *snap* a les zones segures i a l'eix central).
- **Editar subtítols**: llista de línies a la pestanya Subtítols; toc → camp de text amb el teclat; «Divideix aquí» al cursor; les vores de cada línia són arrossegables a la pista de subtítols.
- **Esborrar paraules** (jump cut): a la transcripció, seleccionar paraules (pressió llarga + arrossegar) → «Treu del clip».
- Gest enrere del sistema = tancar el *sheet* actiu, no sortir de l'editor (`history.pushState` per a cada sheet).
- **Pantalla completa** de previsualització amb la rotació del dispositiu per als formats 16:9.

### 6.3 Escriptori

- Disposició en 3 columnes: transcripció del tros (esquerra) · previsualització (centre) · propietats de l'element seleccionat (dreta); línia de temps multipista a baix (Vídeo/trams, Subtítols, Rètols, Textos, Ona, marques de pla).
- **Teclat**: `Espai` play/pausa · `J/K/L` enrere/pausa/endavant (repetir accelera) · `←/→` 1 fotograma, `Maj+←/→` 1 s, `Alt+←/→` paraula anterior/següent · `I`/`O` marcar entrada/sortida al capçal · `S` dividir · `Supr` eliminar tram/element · `Ctrl/Cmd+Z`, `Ctrl/Cmd+Maj+Z` · `+/-` zoom de la línia de temps · `1-4` canviar de format · `Ctrl/Cmd+E` exportar · `?` ajuda de dreceres.
- Roda: desplaçament; `Ctrl+roda` / pinça del trackpad: zoom temporal; `Alt+arrossegar` desactiva el *snap*.
- Clic a una paraula de la transcripció = salt del capçal; doble clic = selecciona la línia de subtítol; selecció de text + `Supr` = treure paraules.
- Arrossegar i deixar elements a la línia de temps (moure rètols i textos en el temps, estirar-ne la durada).

### 6.4 Snapping (ordre de prioritat)

1. Límits de paraula (si hi ha temps per paraula) — inici de la primera / fi de l'última paraula, més un coixí configurable de 0,15 s.
2. Límits de segment i de torn (`tornsEfectius`).
3. Silencis (mínims de l'ona de ≥ 250 ms per sota del 8% del pic local).
4. Canvis de pla (`plans`).
5. Capçal i extrems d'altres elements.

Radi d'*snap* en píxels (10 px), no en segons, perquè funcioni a qualsevol zoom.

### 6.5 Desfer/refer i desat automàtic

- L'estat de l'editor és una `EdicioClip` immutable; cada acció és un *reducer*. **Historial** de fins a 100 passos; els arrossegaments continus es **fusionen** en un sol pas (inici del gest → fi del gest). Desfer també funciona per a canvis de format i enquadrament.
- **Desat automàtic**: *debounce* d'1,5 s després de l'últim canvi i en `visibilitychange = hidden` (crític a mòbil) amb `fetch(..., { keepalive: true })`. `PATCH { revisio, edicio }`; el servidor respon `{ revisio: n+1 }` o **409** amb la versió actual si un altre usuari ha desat → diàleg «Algú altre ha editat aquest clip: veure els seus canvis / sobreescriure».
- Esborrany local a `localStorage` (clau per clip) com a xarxa de seguretat si falla la xarxa; en tornar a obrir, si l'esborrany és més nou que la `revisio` del servidor, es proposa recuperar-lo.
- Indicador «Desat · fa 3 s» / «Desant…» / «Sense connexió: es desarà en tornar».

---

## 7. Riscos i mitigacions

| Risc | Impacte | Mitigació |
|---|---|---|
| **YouTube bloqueja yt-dlp** (signatura, PO token, «Sign in to confirm you're not a bot») | No es poden preparar clips | Ja hi ha `PLENS_YTDLP_COOKIES` i `--js-runtimes node`: reutilitzar `ytdlpBaseArgs()`; refer la imatge actualitza yt-dlp (documentar-ho i afegir un avís a la UI quan l'error sigui de bot); reintent amb l'opció B; serialitzar descàrregues (concurrència 2) i **reutilitzar fonts** de clips del mateix ple que se solapen (Fase 2: caché per ple); Fase 2: **font manual** (pujar l'MP4). Els plens descarregats per a la transcripció ja demostren que el canal és accessible. |
| **URL de googlevideo amb caducitat o lligades a IP** | Error a mitja descàrrega | Resoldre-les just abans de l'ffmpeg (mateixa màquina); `-reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 30`; reintent automàtic una vegada |
| **CPU del NAS** | L'app web va lenta durant renders | `nice`, `-threads`, concurrència de render 1, preset `veryfast`, límits de durada, prioritat a renders curts, temps estimat visible; mètrica `renderMs` per ajustar; horari de manteniment no cal |
| **Disc** | Ple el volum de dades | Retenció (font 14 dies, export 60 dies), quota per espai, `ALTAVEU_MIN_LLIURE_GB`, proxy petit, esborrat de `tmp/` en errors, `ARXIVAT` restaurable |
| **Upscale en 9:16** (607 px → 1080) | Imatge tova | Font sempre a la màxima qualitat ≤1080p; avís de resolució efectiva; recomanar `difuminat`/`encaixat` en plans oberts; limitar zoom |
| **Desfasament previsualització ↔ render** | Subtítols tallats o en un altre lloc | Mateixa geometria i partició de línies (codi compartit), mateixos TTF, `WrapStyle: 2`, `factorAss` per font, tests de captura d'ASS, fotograma de comprovació (Fase 2) |
| **Temps per paraula absents** (plens antics) | Karaoke imprecís | Proporcional ponderat (MVP) + marca «temps aproximats» + re-alineació del tros (Fase 2) |
| **Errors de transcripció/diarització** | Subtítol o rètol equivocat → dany reputacional | Subtítols sempre revisables abans d'exportar; rètol amb el grup **el dia del ple**; avís si el parlant no està identificat; checklist abans d'exportar («He revisat els subtítols») opcional |
| **Drets i ús de la imatge** | Reclamacions | Les sessions plenàries són públiques (art. 70 LBRL) i els càrrecs electes en exercici tenen una expectativa de privacitat molt reduïda; la gravació pot ser de l'Ajuntament (propietat intel·lectual) → l'ús és de **cita i crítica política** (art. 32 LPI): fragments breus, amb atribució i enllaç al vídeo complet. Mitigacions: metadades i text de publicació amb `youtu.be/<id>?t=` i data del ple; **avís especial per a públic/ciutadans** (torns de precs del públic): advertir abans d'exportar si el parlant no és un regidor; no permetre edicions que alterin el sentit (no hi ha reordenació de trams a l'MVP: sempre cronològics; la Fase 2 la marcarà visualment); registre d'auditoria de qui exporta què |
| **Manipulació / descontextualització** | Credibilitat del grup | Trams sempre en ordre cronològic (MVP), indicador visual de *jump cut* opcional (flaix de 2 fotogrames, Fase 2), enllaç al context complet |
| **Accessibilitat dels subtítols** | Exclusió, penalització de plataformes | Plantilla *Caixa* d'alt contrast, mida mínima 48 px a 1080 d'ample, màx. 2 línies i ~17 caràcters/s (avís si una línia supera la velocitat de lectura), evitar majúscules en textos llargs, font *Atkinson Hyperlegible* disponible; export **.srt/.vtt** perquè les plataformes ofereixin subtítols tancats; ganxo i rètol també en text alternatiu a la descripció. L'editor: tot accessible per teclat, `aria-label` a les nanses, alternatives als gestos (botons ±) |
| **Polítiques de l'API de YouTube** (modal) | Incompliment si es tapa o retalla el reproductor | Al modal, el reproductor es mostra sencer i la guia de retall és una capa semitransparent; l'edició real es fa sobre la còpia local |
| **Mida de `transcripcio`** si s'hi posen les paraules | Visor lent | Taula separada `MunicipiPleParaules` |
| **Concurrència d'edició** | Pèrdua de canvis | `revisio` optimista + 409 |
| **Reinici del servidor a mig render** | Feines penjades | `recuperarAltaveu()` en arrencar; `tmp/` atòmic |

---

## 8. Endpoints API

Base: `/api/municipi/[slug]/altaveu`. Tots amb `requireMunicipiApi(slug, "altaveu", nivell)`, validació zod i filtre per `espaiId`. Temps en segons del ple (Float).

| Mètode | Ruta | Nivell | Cos | Resposta |
|---|---|---|---|---|
| GET | `/clips?estat=&pleId=&regidorId=&autor=me&q=&cursor=&limit=30` | VIEW | — | `{ clips: ClipResum[], seguent: string \| null, actius: number }` — `ClipResum = { id, titol, estat, progres, fase, error, posicioCua, ple: { id, titol, dataPle, youtubeId }, regidor, tallInici, tallFi, duradaSegons, posterUrl, autor, createdAt, updatedAt, exportacions: ExportResum[] }` |
| GET | `/estat` | VIEW | — | `{ actius: number, perEstat: Record<string, number>, discGb: { usat, quota } }` (insígnia de la pestanya i sondeig lleuger) |
| POST | `/clips` | EDIT | `{ pleId, origen: { tipus, inici, fi, ref? }, inici, fi, titol?, regidorId?, edicio?: EdicioClip, plantilla?: PlantillaSubtitolsId, format?: FormatClip, enquadre?: Enquadre, exportar?: FormatClip[] }` | `201 { clip: ClipDetall }` · `422` durada/interval invàlid · `409` ple no transcrit · `507` sense espai/quota |
| POST | `/clips/lot` | EDIT | `{ pleId, torns: Array<{ inici, fi, regidorId?, ref? }>, mode: "un-per-torn" \| "un-sol-clip", plantilla?, format?, exportar? }` | `201 { clips: ClipResum[] }` |
| GET | `/clips/[id]` | VIEW | — | `ClipDetall = ClipResum & { edicio, revisio, font: { inici, fi, amplada, alcada, fps, proxyUrl, fontUrl, spriteUrl, spriteMeta, onaUrl } \| null, plans: number[], context: { segments: Array<PleSegment & { idx, regidorId }>, paraules: ParaulesTros \| null, torns: TornEfectiu[] }, regidors: Array<{ id, nom, carrec, grup: { id, nom, sigles, color } \| null }>, permisos: { editar, eliminar } }` — `context` només del rang font ± marge (o tall ± marge si encara no hi ha font) |
| PATCH | `/clips/[id]` | EDIT | `{ revisio: number, titol?: string, edicio?: EdicioClip }` | `{ revisio, tallInici, tallFi, duradaSegons, exportsDesactualitzats: string[] }` · `409 { revisio, edicio, editor, editatAt }` · `422` trams fora de la font (`{ cal: "ampliar", inici, fi }`) |
| DELETE | `/clips/[id]` | EDIT (autor) / `altaveu.eliminar` | — | `204` (cancel·la feines i esborra fitxers) |
| POST | `/clips/[id]/accions` | EDIT | `{ accio: "cancellar" }` · `{ accio: "reintentar" }` · `{ accio: "ampliar", inici, fi }` · `{ accio: "restaurar" }` · `{ accio: "duplicar", titol? }` · `{ accio: "regenerar-subtitols", conservarManuals: boolean }` | `{ clip: ClipResum }` (duplicar: `201 { clip }`) |
| GET/HEAD | `/clips/[id]/media/proxy` · `/media/font` | VIEW | — | `video/mp4` amb Range (206) |
| GET | `/clips/[id]/media/sprite` · `/media/ona` · `/media/poster` | VIEW | — | `image/jpeg` · `application/json` (`{ hz: 50, pics: number[] }`) · `image/jpeg` |
| POST | `/clips/[id]/exportacions` | EDIT | `{ formats: FormatClip[], revisio: number }` | `202 { exportacions: ExportResum[] }` (si el clip no és `LLEST`, s'afegeixen a `exportarEnLlest`) · `409` revisió antiga · `429` quota diària |
| GET | `/clips/[id]/exportacions` | VIEW | — | `{ exportacions: ExportResum[] }` — `ExportResum = { id, format, estat, progres, fase, error, mida, durada, amplada, alcada, desactualitzada, url, descarregaUrl, srtUrl, posterUrl, createdAt, completatAt }` |
| DELETE | `/clips/[id]/exportacions/[expId]` | EDIT (autor) / `altaveu.eliminar` | — | `204` (cancel·la si és en curs) |
| GET/HEAD | `/clips/[id]/exportacions/[expId]/fitxer[?descarrega=1]` | VIEW | — | `video/mp4` amb Range; amb `descarrega=1`, `attachment; filename="2026-09-30-maria-puig-aixo-no-es-cert-9x16.mp4"` (compta `descarregues`, auditoria) |
| GET | `/clips/[id]/exportacions/[expId]/srt[?format=vtt]` | VIEW | — | `application/x-subrip` / `text/vtt` |
| GET | `/clips/[id]/subtitols.srt?format=srt\|vtt` | VIEW | — | Subtítols actuals de l'edició (temps de sortida) |
| POST | `/clips/[id]/fotograma` *(Fase 2)* | VIEW | `{ format, t: number /* s de sortida */, revisio }` | `image/png` |
| POST | `/clips/[id]/realinear` *(Fase 2)* | EDIT | — | `202 { clip }` (feina RunPod `words: true` sobre l'àudio del tros) |
| GET | `/plantilles` | VIEW | — | `{ subtitols: Plantilla[], retols, textos, fonts: Array<{ id, familia, pes, url, factorAss }> }` (MVP: constants; Fase 2: + kit de marca de l'espai) |
| PUT | `/marca` *(Fase 2)* | `altaveu.marca` | `{ logo?, colors, fonts, intro?, outro? }` | `{ marca }` |
| GET | `/suggeriments?pleId=` *(Fase 2)* | VIEW | — | `{ suggeriments: Array<{ tipus: "moment" \| "confrontacio" \| "votacio" \| "cita", inici, fi, titol, motiu, regidorIds }> }` |

Canvis a rutes existents:

- `GET /api/municipi/[slug]/plens/[id]`: afegir `paraulesDisponibles: boolean` (perquè el modal sàpiga si pot fer *snap* a paraules) i, opcionalment, `GET /api/municipi/[slug]/plens/[id]/paraules?inici=&fi=` (VIEW `plens`) per al modal: retorna les paraules d'un rang (≤ 15 min) en format `ParaulesTros = Array<[inici, fi, paraula, segIdx]>`.

---

## 9. Pla d'implementació suggerit (ordre)

1. Prerequisits: `words: true` al pipeline + `MunicipiPleParaules`; Dockerfile (`fontconfig`, `ttf-dejavu`, `font-noto`) i `public/fonts/altaveu/` amb factors ASS mesurats; enum `ALTAVEU`.
2. `lib/altaveu.ts` + `lib/altaveu-ass.ts` + `lib/altaveu-ffmpeg.ts` amb tests (geometria, línies, ASS, arguments).
3. Migració Prisma (`MunicipiClip`, `MunicipiClipExport`, `MunicipiPleParaules`).
4. `lib/altaveu-pipeline.ts` (cua, preparació, render, neteja, recuperació) + crons.
5. API (§8) i serveis de media.
6. Cua (`/altaveu`) + pestanya.
7. Modal ràpid al visor (menú del torn, `YoutubePlayer` amb play/pausa) + enviament en lot des del mode selecció.
8. Editor (previsualització + overlay, línia de temps, eines, desat automàtic, desfer/refer, compartir).
