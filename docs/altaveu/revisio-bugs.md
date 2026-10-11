# Altaveu — revisió de bugs funcionals

Abast: `lib/altaveu/**`, `components/altaveu/**`, `app/api/altaveu/**`, les rutes d'app i
integracions. Els bugs purament visuals o de seguretat s'anoten però es deixen als agents
corresponents. Tests de regressió: `__tests__/altaveu-bugs-captures.test.ts` (26 tests) i `__tests__/altaveu-bugs-pendents.test.ts` (6 tests).

Verificació: `npx vitest run __tests__/altaveu` en verd (35 fitxers, 806 tests; una fallada
transitòria a `altaveu-preparacio-ffmpeg` es devia a una edició en curs d'un altre agent a
`fonts/comu.ts` i passa en tornar-la a executar) · `npx tsc --noEmit -p .` sense errors ·
`next lint` d'Altaveu sense avisos. Flux real reproduït amb PostgreSQL 16 (BD nova
`clio_bugs`, port 5499) i ffmpeg: pujada → preparació real (vídeo i imatge amb pòster) →
projecte nou amb marca amb logo i un clip en revers → exportació FINAL (COMPLETAT, MP4 i
manifest a `exports/`) → fotograma de comprovació (revers pre-renderitzat, logo visible).

## Bugs coneguts (docs/altaveu/bugs-captures.md)

| # | Bug | Sev. | Fitxer:línia | Estat |
|---|-----|------|--------------|-------|
| 1 | `ensureDir` crea el directori PARE: `exports/` no existia i el `rename` fallava (ENOENT al 97 %) en tots els projectes nous | Alta | `lib/altaveu/render/feina.ts:454` | Corregit (`fs.mkdir(..., { recursive: true })`); verificat amb el flux real |
| 2 | Miniatures d'imatges 404: la ruta rebutjava `poster` per als recursos IMATGE | Mitjana | `app/api/altaveu/recursos/[id]/media/[tipus]/route.ts:64` | Corregit (el pòster és vàlid per a tots els tipus; la resta de coherència es manté) |
| 3 | El logo de la marca no surt al visor: `projecteDetall` no inclou el recurs del logo (no és a `VideoProjecteRecurs`) i l'accés `?projecte=` el rebutjava | Mitjana | `lib/altaveu/db.ts:580`, `lib/altaveu/acces.ts:377` | Corregit (s'hi afegeix el recurs LLEST, sense comptar a «preparació»; l'accés via projecte accepta el logo de la seva marca). **Seguretat**: l'ampliació d'accés és mínima (només el logo de la marca assignada a un projecte visible), però convé que l'agent de seguretat la revisi |
| 4 | El visor no carregava `public/fonts/altaveu/fonts.css`: el ganxo en «Archivo Black» sortia amb la font de reserva | Mitjana | `components/altaveu/motor/fonts-document.ts` (nou), `Visor.tsx:280`, `AltaveuApp.tsx:114` | Corregit (enllaç únic + `document.fonts.load` de les cares; `entorn.ts` ja repinta a `loadingdone`) |
| 5 | La transcripció de l'editor mostrava «SPEAKER_04» en lloc del regidor | Baixa | `components/altaveu/editor/TranscripcioSync.tsx:117`, `lib/altaveu/base.ts` (`nomParlant`) | Corregit (regidor del context; si no, «Parlant N») |
| 6 | Menú contextual del ple fora de pantalla: `BodyPortal` munta el node en un efecte posterior i el `useLayoutEffect` sortia sense mida i no es tornava a executar | Baixa | `components/altaveu/rapid/TornContextMenu.tsx:131` | Corregit (callback ref + `ResizeObserver`; `offsetWidth/Height` no depenen de l'escala de l'animació; `posicioMenu` pura i testejada) |

## Limitacions anotades pels paquets

| Bug | Sev. | Fitxer:línia | Estat |
|-----|------|--------------|-------|
| El fotograma de comprovació no executava els passos previs de l'exportació (fonts/Lottie pujats, pre-renders —rampes, revers, seqüències niades, text ric—, efectes i transicions GL): fallava o sortia diferent | Mitjana | `lib/altaveu/render/fotograma.ts:52-70` | Corregit. Per caber als 10 s, els pre-renders, efectes GL i finestres GL es limiten als clips que toquen la finestra (`render/finestra-clips.ts`, marge de 5 s per a les transicions) i fan servir la mateixa memòria cau de pre-renders que l'exportació |
| La procedència (G6) perdia els clips re-apuntats als recursos sintètics `gl-<clip>` dels efectes GL | Mitjana | `lib/altaveu/render/efectes-gl.ts` (`desfesRecursosGl`), `feina.ts:408` | Corregit (el manifest es construeix amb els recursos originals) |
| `@napi-rs/canvas` només era dependència transitiva | Baixa | `package.json` | Corregit (`^0.1.80`, la versió del lockfile; el lockfile només afegeix l'entrada) |

## Caça sistemàtica

| Bug | Sev. | Fitxer:línia | Estat |
|-----|------|--------------|-------|
| Desat concurrent: si dues crides esperaven el mateix desat (autodesat + exportar/Ctrl+S), totes dues en reprendre's enviaven la mateixa `revisio` i la segona rebia un 409 → «conflicte» fals que bloquejava l'editor | Alta | `components/altaveu/editor/useEdicio.ts:138` | Corregit (bucle `while (enCurs.current)`) |
| Restaurar una versió (`/versions/[vid]/restaura`) no sincronitzava `VideoProjecteRecurs` (mitjans de la versió invisibles a l'editor i 404 a través del projecte), ni `formatPrincipal`/`duradaSegons`, i el pas APROVAT→ESBORRANY no netejava `aprovatPer/At/Revisio` ni en deixava registre | Mitjana | `app/api/altaveu/projectes/[id]/versions/[vid]/restaura/route.ts:35-47` | Corregit (transacció com al PATCH, `reobreSiAprovat`; recursos inexistents s'ometen). Pendent: no es valida l'àmbit de la versió (`validaEdicio`) — vegeu seguretat |
| «Regenerar subtítols» modificava l'edició d'un projecte APROVAT sense tornar-lo a ESBORRANY (G2) | Mitjana | `app/api/altaveu/projectes/[id]/accions/route.ts:134` | Corregit |
| Les exportacions diferides (`exportarEnLlest`, recursos encara en preparació) perdien la seqüència: s'exportava la principal | Mitjana | `lib/altaveu/db.ts:386`, ruta `projectes/[id]/exportacions`, `feina.ts` (re-encuat) | Corregit (`SortidaExport.sequenciaId` opcional) |
| `encuaExportarEnLlest` encuava amb intent 1 i `VideoExport.intents` = 0: la represa després d'un reinici no trobava el job (`exp-<id>-0`) i en podia afegir un de duplicat | Baixa | `lib/altaveu/db.ts` (`encuarRender(e.id, 0)`) | Corregit |
| Neteja per retenció: en esborrar files d'exportació (previsualitzacions, errors) quedaven orfes el `.manifest.json` i el `.sonoritat.json` | Baixa | `lib/altaveu/cua.ts:394` | Corregit (`esborrarFitxersExport`) |
| Fuga de memòria de vídeo: si `VideoDecoder.flush()` fallava, els `VideoFrame` ja rebuts no es tancaven | Mitjana | `components/altaveu/motor/Descodificador.ts:118` | Corregit |
| Fuga de textures WebGL: en mode exacte (WebCodecs, scrub/pausa) cada `VideoFrame` és un objecte nou i la clau per objecte creava una textura per fotograma que no s'esborrava mai | Mitjana | `components/altaveu/motor/Compositor.ts:486` | Corregit (una textura per clip, reutilitzada i esborrada a `destrueix`) |
| El paràmetre `lot` es perd a les exportacions diferides | Baixa | ruta `projectes/[id]/exportacions` (`nouLotId`), `lib/altaveu/db.ts` (`encuaExportarEnLlest`), `feina.ts` (re-encuat) | Corregit (`SortidaExport.lotId`; les sortides diferides es creen amb el mateix `lotId`) |
| `trossosProcedencia` només recorria les pistes de primer nivell: els clips de dins de seqüències niades no sortien al manifest (ni se'n carregaven els recursos) | Baixa | `lib/altaveu/render/procedencia.ts` (`trossosProcedencia`, `preparaProcedencia`) | Corregit (recorregut recursiu, ≤ 8 nivells, amb el tram visible i el temps de sortida compost per `tLiniaDe`) |
| A `feina.ts` (i al fotograma) els pre-renders es feien abans dels efectes GL: un clip amb rampa/revers I efecte GL perdia l'efecte GL | Baixa | `lib/altaveu/render/finestres-gl.ts` (`preparaRenderGl`, opció `prerenders`), `feina.ts`, `fotograma.ts` | Corregit (ordre: efectes GL → pre-renders → finestres de transició GL) |
| `recuperarAltaveu` amb diversos processos: tornava a PENDENT (i a encuar) un render RENDERITZANT actiu en un altre procés | Mitjana | `lib/altaveu/cua.ts` (`prenLease`, `leaseAlie`, `recuperarAltaveu`), `prisma/schema.prisma` + migració `20261114120000_altaveu_lease_render` | Corregit (lease per procés `VideoExport.procesId/leaseFins` de 90 s renovat cada 30 s; la represa només toca els renders amb lease caducat o propi, i `executaRender` no duplica un render amb lease aliè). Verificat contra PostgreSQL |
| La retenció podia arxivar un recurs reproduïble (DRIVE/YouTube) que una marca fa servir de logo/intro/outro | Baixa | `lib/altaveu/cua.ts` (`recursosDeMarques`, `netejarAltaveu` §1) | Corregit (no s'arxiven i se'n renova `usatAt`) |

## Anotat per als altres agents

- **Visual** (bugs-captures, menors): rectangle blanc residual en redimensionar el visor; hover de la galeria a mòbil; la insígnia «Exportacions» compta mitjans en preparació; «Exportats 0» amb l'exportació més recent en curs.
- **Seguretat**: l'ampliació d'accés del logo de marca (`acces.ts:377`); la restauració de versions no torna a validar l'àmbit dels recursos.
- **Global**: `/api/dashboard` dona 500 sense Meilisearch/Redis.
