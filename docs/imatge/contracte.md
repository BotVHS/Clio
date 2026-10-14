# Altaveu Imatge: contracte de la Fase 0.1

> Arquitectura, model de document, operacions, registres, servidor i repartiment per paquets de les fases 1-5.
> Data: 2026-10-14 · Pla: `docs/imatge/pla.md` · Precedent: `docs/altaveu/v3-contracte.md` (mateix patró de registres per paquets).
> **Contracte congelat**: després d'aquesta fase, els fitxers de §8 només es toquen amb coordinació.

Objectiu: que ~100 agents (5 fases × 20 tasques, ~20 alhora) implementin l'editor **sense editar els mateixos fitxers**. Per això:

1. el **model** (`DocumentImatge` v1, operacions, historial, `.clio-img`, Prisma, DTO) ja inclou els camps de totes les tasques; el que falti va a `ext["fN.tMM.nom"]` amb esquema registrat;
2. tot el que és ampliable és un **registre**: cada eina, filtre, ajust, mode de fusió, estil, format, plantilla, panell, ordre, capa del visor i diàleg és un **fitxer propi** declarat al **fitxer de paquet de la tasca** (`paquets/fN/tMM.ts(x)`, ja creats buits, un per tasca i capa);
3. hi ha una llista de **fitxers compartits** (§8) que ningú no toca sense coordinar.

Restriccions de producte (totes les tasques): res de pagament ni d'IA (algorismes clàssics); processament al navegador (WebGL2 + WASM + Web Workers + OffscreenCanvas; WebGPU només opcional amb reserva) o a la CPU del servidor, sense GPU al servidor; fluid en gràfiques integrades i mòbil; català a tota la UI amb la direcció visual de `docs/altaveu/revisio-ui.md` (grisos `studio-*`, un sol accent, densitat pro, Geist Mono per als números, microcopy curt, res de pastilles ni colors per a tot).

---

## 0. Decisions clau

| Decisió | Per què |
|---|---|
| **Model normalitzat** (`capes: Record<id, Capa>` + `arrel`/`fills`), no un arbre niat | Les operacions toquen només la capa que canvia (compartició estructural), les diferències són petites i un id identifica una capa per sempre. Índex 0 = la de més avall. |
| **Tessel·les de 256 px adreçades per SHA-256** del binari canònic | Deduplicació (capes duplicades, versions, historial i plantilles comparteixen píxels), historial per parells de hashes, càrrega i pujada incrementals, memòria cau immutable. |
| **Píxels en l'espai codificat del document, alfa no premultiplicada** a l'emmagatzematge | Com Photoshop per defecte (fusió en l'espai codificat); el motor premultiplica en pujar a la GPU. 8 bits = `rgba8`, 16 bits = `rgba16`. |
| **Operacions = dades amb l'abans i el després** | Desfer és aplicar la inversa; les operacions són JSON (MCP, servidor, col·laboració F5.3). `aplica` és pura i estricta (detecta operacions fora d'ordre). |
| **`SessioEdicio` sense React** és l'única API de modificació | Eines, panells, ordres, MCP i tests fan servir la mateixa API (gestos, desfer/refer, `BitmapEditable` amb còpia en escriptura). |
| **Registres isomòrfics a `lib/`** (fusió, filtres, ajustos, estils, formats, plantilles, extensions) amb **GLSL + CPU** a la mateixa definició | Paritat navegador/servidor per construcció; el render del servidor (CPU) i el motor WebGL2 llegeixen el mateix registre. |
| **Un fitxer de paquet per tasca** (`paquets/fN/tMM.ts` a lib i `.tsx` a l'editor), ja creats i importats | 20 agents per fase sense conflictes de fusió als índexs. |
| **Reaprofitament d'Altaveu**: `VideoRecurs` (bitmaps font i imatges col·locades), `VideoMarca` (+ columna `imatge`), `VideoActiu` (pinzells, patrons, estils…), permisos `altaveu*`, `lib/altaveu/acces.ts` | Una sola biblioteca de mitjans, un sol kit de marca, les mateixes regles d'antifiltració entre municipis, sense permisos nous. |
| **Cap permís nou** | Els d'Altaveu (`altaveu`, `.eliminar`, `.marca`, `.aprovar`, `.organitzacio`) cobreixen l'editor d'imatges; F5.10 en pot proposar d'específics (quotes) amb coordinació. |
| **Migració `20261116120000_altaveu_imatge`** (no `2026101…`) | Les taules `Video*` es creen a `20261110…`/`20261111…`; un nom anterior faria fallar una BD nova (claus foranes). Idempotent. |

---

## 1. Arquitectura

```
lib/imatge/                    (pur, isomòrfic: navegador, workers i servidor)
  model/        base, hash, tesselles, document, consultes, migracions, validacio, operacions, historial, fitxer (.clio-img)
  sessio.ts     SessioEdicio (API de modificació)
  registre/     tipus, index (congelat), params, valida, paquets/{base,f1..f5}/tMM.ts
  fusio/ filtres/ ajustos/ estils/ formats/ plantilles/ eines/   (un fitxer per entrada)
  marca.ts      MarcaImatge (kit de marca per a imatge)
  api.ts        DTO + llista de rutes
  acces.ts db.ts               (NOMÉS servidor)
  render/ (F1.18) text/ (F4.1) vector/ (F4.4) pinzells/ (F2.7) seleccio/ (F2.6) color/ (F3.17) …   (de cada tasca, §7)
components/imatge/             (navegador)
  editor/       EditorImatge.tsx (carcassa), api.ts (ApiEditorImatge)
  registre/     tipus, index (congelat), paquets/{base,f1..f5}/tMM.tsx
  motor/        (Fase 0.2) compositor WebGL2 per tessel·les, viewport, pool de workers, magatzem de tessel·les del navegador
  eines/ panells/ ordres/ projectes/ useImatge.ts
app/(app)/altaveu/imatge/      page.tsx (llista) · p/[id]/page.tsx (editor a pantalla completa)
app/api/altaveu/imatge/**      rutes (§6.4)
```

**Flux d'edició.** L'editor carrega `ProjecteImatgeDetall` (document sense píxels), crea `SessioEdicio(document, magatzem)` i el motor demana les tessel·les visibles (`GET …/tesselles/[hash]`, immutables, memòria cau HTTP + IndexedDB). Cada gest de l'usuari produeix operacions; el motor escolta `CanviSessio.ops` i només recompon les tessel·les afectades. Desar = `PATCH` amb `revisio` (concurrència optimista) → el servidor respon les tessel·les que li `falten` → el client les puja (`PUT`). Exportar = al navegador (format del registre amb `CtxFormat` del navegador) o al servidor (render CPU, cua).

**Render.** El motor (0.2) i el render CPU (F1.18) implementen el **mateix algorisme de composició**: per a cada capa, en ordre de pintat, contingut → filtres intel·ligents → màscara raster × màscara vectorial → estils (sota/sobre) → opacitat i farciment → fusió amb el fons (W3C Compositing; grups «pas a través» o aïllats; màscares de retall amb la base del grup). Les capes d'ajust apliquen l'ajust al resultat de sota dins del seu grup. Text, formes i objectes es rasteritzen a la resolució de la vista (navegador: OffscreenCanvas/Canvas2D; servidor: `@napi-rs/canvas`, ja és dependència) i es guarden en memòria cau per transformació.

**Pressupostos de rendiment** (els fixa 0.3 i els vigila la Fase 6): arrencada de l'editor < 1 s amb el document a la vista (miniatura primer), pinzell a 60 Hz amb gràfica integrada (120 Hz on n'hi hagi), memòria GPU limitada per LOD de tessel·les, res de textures flotants obligatòries (16 bits: `RGBA16F` si `EXT_color_buffer_half_float`; si no, 8 bits a la vista i 16 al servidor).

---

## 2. Model de document (`lib/imatge/model/document.ts`, v1)

`DocumentImatge` (zod `DocumentSchema`, tipus inferits):

| Camp | Contingut |
|---|---|
| `versio` | `1` (`DOCUMENT_VERSIO`) |
| `amplada`, `alcada`, `resolucio` | llenç en px (≤ 30 000 per costat, ≤ 300 MP) i ppp |
| `espaiColor`, `profunditat` | `srgb` \| `display-p3`; `8` \| `16` (determina el format de tots els bitmaps) |
| `fons` | color del llenç o `null` (transparent) |
| `arrel`, `capes` | ordre de pintat de l'arrel i diccionari id → capa |
| `objectes` | documents incrustats dels objectes intel·ligents (recursiu, ≤ 8 nivells) |
| `canals` | canals alfa (`CanalAlfa`: bitmap a8/a16, color i opacitat de la superposició, tinta plana) |
| `camins` | camins desats i un de treball (`CamiDesat`) |
| `guies`, `quadricula` | guies (h/v, per artboard) i quadrícula |
| `seleccio` | `Seleccio` o `null`: **màscara raster per tessel·les** (a8/a16) + `limits` + `cami` opcional (vector exacte del marc/llaç) |
| `capaActiva` | per reobrir igual (no entra a l'historial) |
| `estilsText` | estils de caràcter i paràgraf amb nom |
| `metadades` | títol, autoria, copyright, `marcaId`, `plantillaId`, valors dels `camps` de plantilla, `procedencia`, perfil ICC |
| `ext` | extensions `fN.tMM.nom` (§5.10) |

**Capes** (`CapaSchema`, unió per `tipus`). Comú a totes: `id`, `nom`, `visible`, `opacitat`, `farciment` (no afecta els estils), `fusio` (27 modes + `pas-a-traves` només grups), `bloquejos` (`transparencia`, `pixels`, `posicio`, `artboard`, `tot`, `marca`), `etiqueta` (color del panell), `retall` (màscara de retall amb la de sota), `enllac` (capes enllaçades), `mascara` (raster: bitmap, activa, enllaçada, densitat, desenfocament), `mascaraVectorial`, `estils` (`EstilsCapa`: llista d'efectes amb `tipus` del registre d'estils i `params`), `fusioAvancada` (canals, «si es fusiona», knockout), `notes`, `ext`.

| `tipus` | Camps propis |
|---|---|
| `pixels` | `bitmap: BitmapTessellat` (origen enter: moure no re-tessel·la) |
| `grup` | `fills`, `obert` |
| `artboard` | `fills`, `obert`, `rect`, `fons`, `predefinit` (només a l'arrel) |
| `text` | `text: TextCapa` (`mode` punt/paràgraf/camí, `paragrafs[].trams[]` amb `EstilCaracter` complet i OpenType, `EstilParagraf`, `caixa`, `cami`, `orientacio`, `deformacio`, `antialias`), `transformacio` |
| `forma` | `cami` (subcamins amb booleans), `farcimentForma: Pintura`, `trac: Trac`, `transformacio`, `primitiva` (forma viva) |
| `objecte` | `font` (`incrustat` → `objectes[id]`; `projecte` → altre ImatgeProjecte; `recurs` → VideoRecurs), `contingut`, `transformacio`, `deformacio` (`Malla`: distorsió, perspectiva, deformació), `filtres` (filtres intel·ligents, també ajustos), `mascaraFiltres`, `cache` |
| `ajust` | `ajust` (id del registre), `params` |
| `farciment` | `pintura` (color, degradat amb editor complet, patró) |
| `recurs` | imatge de la biblioteca d'Altaveu col·locada sense incrustar: `recursId`, `fitxerRevisio`, `contingut`, `retallFont`, `transformacio` |

Geometria: `Matriu` afí `[a,b,c,d,e,f]` (convenció Canvas/SVG), `Malla` per a deformacions, `Cami` amb nanses absolutes. Colors: `ColorDoc { r,g,b,a 0..1, espai? }`.

**Invariants** (`validaEstructura`): cada capa referenciada exactament una vegada des de l'arrel (sense òrfenes ni cicles), artboards només a l'arrel, ≤ 32 nivells, formats de bitmap coherents amb la profunditat (píxels `rgba8/16`, màscares/canals/selecció `a8/16`), objectes incrustats existents, ids únics a canals/camins/guies, un sol camí de treball, límits de `LIMITS_DOCUMENT`.

**Consultes i constructors** (`consultes.ts`): `documentNou`, `capaPixelsNova`, `grupNou`, `mascaraNova`, `propsComunes`, `estilCaracterDefecte`, `textSenzill`, `fillsDe`, `posicioDe`, `capesEnOrdre`, `descendents`, `artboards`, `recursosDocument`, `projectesEnllacats`, `actiusDocument`, `bitmapsDocument`, `tessellesDocument`.

### 2.9 Migracions

`parseDocument(raw)` accepta qualsevol versió coneguda i **sempre retorna la vigent**, normalitzada i vàlida; `provaDocument` és la versió sense excepcions (`codi: "VERSIO_FUTURA"` si el document és d'una versió posterior: un client antic no ha de desar el que no entén). `MIGRACIONS[n]` porta de vN a vN+1. La **v0** és el format d'intercanvi pla (capes en llista amb `pare`), útil per a l'MCP i importadors senzills. Pujar de versió és una decisió de coordinació (afegir migració + test + `DOCUMENT_VERSIO`).

---

## 3. Tessel·les i fitxer `.clio-img` (`lib/imatge/model/tesselles.ts`, `fitxer.ts`)

- `BitmapTessellat { format, x, y, tesselles: { "tx,ty": hash }, buit }`: graella dispersa de tessel·les de **256×256** alineada a l'origen del bitmap; `(x,y)` enters al document. Tessel·la absent = `buit` (0 transparent; les màscares noves fan servir 1 = tot visible). Totes les tessel·les són completes (també a les vores).
- **Binari canònic `.ctl`**: capçalera de 16 bytes (`"CTL1"`, format u8 `0 rgba8 · 1 rgba16 · 2 a8 · 3 a16`, 3 reservats, amplada u16 LE = 256, alçada u16 LE = 256, 4 reservats) + píxels per files, canals intercalats, 16 bits little-endian, alfa no premultiplicada. **Hash = SHA-256 (hex) del binari** (`hashTessella`). `sha256Hex` és pur i síncron; la Fase 6 el pot substituir per WASM/`crypto.subtle` amb el mateix resultat (el test fixa vectors).
- Tessel·la tota a zero (o al valor buit d'una màscara) **no es desa**: la diferència surt amb `despres: null`.
- `MagatzemTesselles { obte, posa, te, carrega? }`; `MagatzemMemoria` (tests, servidor, base del navegador). Al servidor: fitxer `DRIVE_ROOT_PATH/altaveu/imatge/tesselles/<h0h1>/<h2h3>/<hash>.ctl.gz` (`camiRelatiuTessella`) + fila `ImatgeTessella`.
- `BitmapEditable`: lectura/escriptura de píxels en coordenades del document amb còpia en escriptura; `canvis()` desa les tessel·les noves i retorna la diferència per a una operació `tesselles`.

**`.clio-img`** = ZIP (com OpenRaster):

| Entrada | Contingut |
|---|---|
| `mimetype` | `application/vnd.clio.imatge`, primera entrada, sense comprimir |
| `manifest.json` | `{ format: "clio-img", versioFormat: 1, versioDocument, generador, creat, document, tesselles: { [hash]: { format } } }` |
| `tesselles/<h0h1>/<hash>.ctl` | binari canònic, DEFLATE |
| `miniatura.png`, `previsualitzacio.png` | opcionals (≤ 512 px; aplanada a mida real) |

Lectura (`llegeixClioImg`): ≤ 200 000 entrades, manifest ≤ 64 MB, cada tessel·la amb la mida exacta del seu format i SHA-256 igual al nom, totes les tessel·les referenciades presents, document validat amb `parseDocument` (i migrat).

---

## 4. Operacions, historial i sessió

### 4.1 Operacions (`model/operacions.ts`)

| `op` | Dades | Inversa |
|---|---|---|
| `tesselles` | `desti` (`capa`, `mascara`, `mascara-filtres`, `cache-objecte`, `canal`, `seleccio`), `canvis: { clau, abans, despres }[]`, `origen?` | intercanvia abans/després |
| `capa.crea` / `capa.elimina` | `capa`, `descendents`, `pare`, `index` | l'una de l'altra |
| `capa.mou` | `id`, `de`, `a` (pare + índex) | intercanvia |
| `capa.props` | `id`, `abans`, `despres` (camps superficials; no `id`/`tipus`/`fills`) | intercanvia |
| `doc.props` | `abans`, `despres` (tot menys `capes`/`arrel`/`objectes`/`versio`) | intercanvia |
| `objecte.posa` | `id`, `abans`, `despres` (document incrustat o null) | intercanvia |
| `grup` | `ops` | inverses en ordre invers |

`aplica(doc, op, { estricte })` és pura (compartició estructural) i en mode estricte comprova l'estat `abans`. Constructors: `opPropsCapa`, `opPropsDocument`, `opCreaCapa`, `opEliminaCapa`. `compacta(ops)` fusiona les operacions d'un gest per objectiu (tessel·les del mateix destí, props de la mateixa capa) quan commuten. **No s'afegeixen tipus d'operació sense coordinació**: tota funció es compon amb aquests (un filtre = `tesselles`; una transformació lliure de píxels = `tesselles` + `origen`; el text = `capa.props`; mida del llenç = `doc.props` + `tesselles`/`capa.props` per capa).

### 4.3 Historial (`model/historial.ts`)

`Historial { passos, cursor, limit (200), instantanies, descartats }`; `registra` (descarta la branca de refer i els passos més antics), `desfesPas`, `refesPas`, `saltaA`, `afegeixInstantania`, `tessellesHistorial` (les tessel·les vives que no es poden alliberar). Un **pas = un gest** (ops ja compactades).

### 4.4 Sessió d'edició (`lib/imatge/sessio.ts`): l'API per a les eines

```ts
const s = new SessioEdicio(doc, magatzem);
s.executa(ops, "Nom del pas", "origen");          // un pas
s.iniciaGest("Pinzell", "pinzell"); s.aplicaGest(op); s.confirmaGest() | s.cancelaGest();
s.desfes(); s.refes(); s.saltaA(n); s.instantania("nom"); s.substitueix(doc);
s.bitmap(desti): BitmapEditable                    // píxels amb còpia en escriptura
s.selecciona(ids); s.capaActiva; s.capesSeleccionades
s.subscriu((c: CanviSessio) => …)                  // { motiu, ops, versio }: el motor invalida només el que toquen
s.tessellesVives()                                 // document + historial (recollida d'escombraries del magatzem)
```

Regles per a les eines: tot gest de punter és `iniciaGest` → `aplicaGest`* → `confirmaGest` (o `cancelaGest` en `pointercancel`/Esc); la previsualització en viu que no és el resultat final (p. ex. un filtre amb el diàleg obert) es fa al motor, no al document; els càlculs pesats (PatchMatch, seam carving, licuar, desenfocaments grans) van en un worker (pool de 0.2) i en tornen `CanviTessella[]`.

---

## 5. Registres

### 5.1 Del model (`lib/imatge/registre/`, isomòrfics)

| Registre | Tipus | Exemple real (paquet base) | Consulta |
|---|---|---|---|
| Modes de fusió | `ModeFusioDef { id, nom, grup, glsl ("vec3 fusio(vec3 b, vec3 s)"), cpu, especial? }` | `fusio/normal.ts`, `fusio/multiplica.ts` | `modeFusio(id)` (sense implementació → normal + avís) |
| Filtres | `FiltreDef { id, nom, categoria, params, glsl (passades de "vec4 filtre(vec2 p)"), uniforms?, cpu, marge, neutre?, pesat?, wasm?, mostres }` | `filtres/desenfoca-caixa.ts` (2 passades, premultiplicat) | `filtre(id)` |
| Ajustos | `AjustDef { id, nom, params, glsl ("vec4 ajust(vec4 c)"), cpu (in situ), neutre?, icona?, mostres }` | `ajustos/inverteix.ts` | `ajust(id)` |
| Estils de capa | `EstilCapaDef { id, nom, params, posicio, glsl ("vec4 estil(vec2 p)"), cpu, marge, mostres }` | `estils/superposicio-color.ts` | `estilCapa(id)` |
| Formats | `FormatDef { id, nom, extensions, mimes, entorns, detecta?, importa?, exporta?, opcions?, capes }` amb `CtxFormat` injectat (descodifica/codifica/aplana) | `formats/clio-img.ts` | `format(id)`, `formatPer(ext\|mime)`, `detectaFormat(bytes)` |
| Plantilles | `PlantillaImatgeDef { id, nom, categoria, mides, camps, crea(EntradaPlantilla), bloquejada? }` | `plantilles/cita-quadrada.ts` (cita política amb la marca) | `plantilla(id)` |
| Extensions | `ExtensioDef { clau, ambit, esquema }` | `f4.t12.camp` (camp de plantilla lligat a una capa) | `extensio(clau)` |

**Convencions GLSL/CPU (paritat).** Valors 0..1 en l'espai codificat, alfa no premultiplicada a l'entrada i a la sortida (els filtres de veïnatge premultipliquen internament). GLSL ES 3.00; cada paràmetre `id` arriba com a `u_<id>` (`uniformsParams`: numero/enter/boolea → float, opció → índex, color → vec4, punt → vec2); l'entorn dona `u_font`, `u_original`, `u_mida`, `u_escala`, `u_capa`, `mostra(p)`, `mostraCapa(p)`. La CPU rep `ImatgeF32` amb `marge` px de context (processament per tessel·les). **Cada entrada porta `mostres`** (entrada → sortida esperada): el test de contracte comprova la CPU contra les mostres i que tots els uniforms del GLSL tenen valor; el motor (0.2) executa les mateixes mostres amb WebGL2 al banc de paritat del navegador (0.3/F7). Paràmetres: `ParamDef` (numero, enter, boolea, opcio, color, punt, corba, actiu, json) → `esquemaParams`, `paramsPerDefecte`, `resolParams`; la UI dels paràmetres es genera d'aquí (F1.6).

### 5.2 De l'editor (`components/imatge/registre/`)

`ApiEditorImatge` (`components/imatge/editor/api.ts`): `sessio`, `editable`, `projecte`, `eina`/`setEina`, `opcionsEina`/`setOpcionsEina`, `colors`/`setColors`, `vista` (`escala`, `desplacament`, `aDocument`, `aPantalla`, `setEscala`, `encaixa`, `repinta`), `dialegs.obre/tanca`, `avis`, `mobil`.

| Clau del paquet | Tipus | On es pinta | Exemple |
|---|---|---|---|
| `eines` | `EinaImatge { id, nom, icona, tecla, grup, ordre, cursor, opcions, BarraOpcions, CapaVisor, edita, activa/desactiva, avall/mou/amunt/cancela(api, PunterImatge), teclat }` | barra d'eines, visor | `eines/mou.tsx` (V, gest = un pas, fletxes) |
| `panells` | `PanellImatge { id, nom, icona, zona, ordre, Component({api}), inicial, mobil, disponible }` | panells acoblables (F1.1) / full inferior (F1.2) | `panells/PanellInfo.tsx` |
| `ordres` | `OrdreImatge { id, nom, drecera, menu {menu, seccio, ordre}, executa, disponible, edita, paleta, enCamps }` | dreceres, menús, paleta | `ordres/historial.ts` (`mod+z`, `mod+shift+z`/`mod+y`) |
| `visor` | `CapaVisorImatge { id, ordre, visible, Component }` | sobre el llenç | — |
| `dialegs` | `DialegImatge { id, Component({api, onTanca, props}) }` | `api.dialegs.obre(id, props)` | — |
| `espais` | `EspaiTreballImatge { id, nom, panells }` | espais de treball (F1.1) | `basic` |

`PunterImatge` normalitza ratolí, llapis i dit: posició al document i a la pantalla, `pressio`, `inclinacioX/Y`, `gir`, `tipus`, `botons`, `mod`, `t` i `agrupats` (getCoalescedEvents). Cada eina amb `tecla` genera l'ordre `eina.<id>`. Dreceres: `mod+alt+shift+tecla` (`taulaDreceres(personalitzades)`), compatibles amb Photoshop (taula de tecles a §7).

### 5.9 Validació contra els registres

`validaDocumentRegistres(doc)` (`registre/valida.ts`): errors si un ajust, filtre intel·ligent o estil no existeix o té paràmetres invàlids, o si una clau `ext` no és registrada (l'API respon 422 `codi: "REGISTRE"`); avisos per als modes de fusió sense implementació.

### 5.10 Extensions

Dades pròpies d'una tasca que no són al model: `ext["fN.tMM.nom"]` (document o capa), esquema zod registrat al paquet de la tasca (`extensions: [{ clau, ambit, esquema }]`). Prohibit fer servir `ext` d'una altra tasca sense acord.

### 5.11 Regles comunes dels registres

- **Un id repetit substitueix** l'entrada anterior (els paquets posteriors guanyen; la base perd sempre): així una tasca pot reemplaçar un exemple.
- Ids: el de la taula de §7 per a eines, panells i ordres de menú estàndard; la resta, prefix `fN.tMM.`.
- Components pesats amb `next/dynamic` (`ssr: false`): l'editor no ha de créixer per cada panell.

---

## 6. Servidor

### 6.1 Prisma (migració `prisma/migrations/20261116120000_altaveu_imatge`, idempotent)

| Model / camp | Funció |
|---|---|
| `ImatgeProjecte` | document (Json, sense píxels), `versioModel`, `revisio`, `documentHash`, desnormalitzats (`amplada`, `alcada`, `capes`, `artboards`, `midaBytes`, `miniaturaPath`), àmbit, visibilitat, estat (flux d'aprovació), origen, `marcaId` → `VideoMarca`, `plantillaId`, aprovació, bloqueig, proposta MCP |
| `ImatgeProjecteMembre` | compartició (EDITOR/LECTOR) |
| `ImatgeProjecteRecurs` | recursos `VideoRecurs` referenciats (Restrict: no es poden esborrar mentre s'usen) |
| `ImatgeTessella` | hash, format, mida al disc |
| `ImatgeProjecteTessella` | tessel·les de cada projecte (document + versions): antifiltració i recollida d'escombraries |
| `ImatgeVersio` | versions (automàtiques o amb nom) |
| `ImatgeExport` | exportacions (navegador o servidor, cua amb lease, lot, procedència, `recursId` del clip de vídeo) |
| `ImatgeComentari`, `ImatgeAprovacio` | comentaris ancorats a punt/zona/capa i flux d'aprovació |
| `ImatgePlantilla` | plantilles de l'usuari/espai/globals (document + camps, `bloquejada`, `marcaId`) |
| `VideoMarca.imatge` (Json?) | ampliació del kit (`MarcaImatgeExtra`: variants de logo, paleta amb rols, tipografies, normes, plantilles bloquejades, peu legal) |

`VideoActiu.tipus` (text) admet els tipus nous `TIPUS_ACTIU_IMATGE` (PINZELL, PATRO, ESTIL_CAPA, DEGRADAT, MOSTRES, FORMA, ACCIO, PERFIL_ICC; FONT i LUT ja hi eren). Una imatge passa a l'editor de vídeo com a `VideoRecurs` `tipus: IMATGE`, `origenTipus: DERIVAT`, `origenMeta.imatgeProjecteId` (F5.7).

### 6.2 Accés i antifiltració (`lib/imatge/acces.ts`)

Les regles són les de `lib/altaveu/acces.ts` (font única): `nivellProjecte`, `potEliminarProjecte`, `potCompartir`, `potAprovar`, `potGestionarMarca` funcionen tal qual amb `ImatgeProjecte`. `filtreProjectesImatgeVisibles(ctx)` = el filtre del vídeo. `requireProjecteImatge(id, min)`: 404 si no es veu, 403 si es veu sense el nivell. `comprovaReferencies(ctx, doc, projecte)` / `comprovaRecursos` (pura): els recursos han d'existir, ser `IMATGE`, ser visibles (o ja ser al projecte) i compartir àmbit; els projectes enllaçats han de ser visibles i del mateix àmbit; un projecte sense àmbit **adopta** el de l'únic espai dels seus recursos. Marca: visible (`esVisibleMarcaPlantilla`) i sense àmbit o del mateix espai. **Tessel·les**: només es llegeixen a través d'un projecte visible que les referencia; el servidor **no** respon «ja la tinc» per a tessel·les d'altres projectes (cal pujar el cos), per no revelar contingut d'un altre municipi.

### 6.3 Kit de marca (`lib/imatge/marca.ts`)

`marcaImatgeDe({ id, nom, dades: MarcaV2, imatge })` → `MarcaImatge` (bàsics del vídeo + ampliació amb valors per defecte); `colorMarca(m, rol)`. Les capes de marca de les plantilles porten `bloquejos.marca` (només `altaveu.marca` les desbloqueja: F4.11 ho aplica a l'editor i a l'API).

### 6.4 API

Llista completa a la capçalera de `lib/imatge/api.ts` (amb el propietari de cada ruta). Fetes a la 0.1: `GET/POST /api/altaveu/imatge/projectes`, `GET/PATCH/DELETE /api/altaveu/imatge/projectes/[id]` (PATCH: validació de model + registres + referències, 409 amb `ErrorConflicteImatge`, versió opcional, torna a ESBORRANY si era APROVAT, respon `falten`). Auditoria amb les accions `ALTAVEU_PROJECTE_*` i `resource: "altaveu-imatge"` (F5.11 pot afegir accions pròpies).

### 6.5 Pàgines

`/altaveu/imatge` (llista, pestanya «Imatges» de la secció Altaveu) i `/altaveu/imatge/p/[id]` (editor a pantalla completa, `esRutaEditorAltaveu` ja el detecta). Muntatge municipal: `/municipi/[slug]/altaveu/imatge(/p/[id])` (`[[...ruta]]`).

---

## 7. Repartiment per paquets (fases 1-5)

**Convenció per a cada tasca FN.TT**: fitxers de paquet `lib/imatge/registre/paquets/fN/tTT.ts` i `components/imatge/registre/paquets/fN/tTT.tsx` (ja creats, només els edita la tasca); extensions `fN.tTT.*`; tests `__tests__/imatge-fN-tTT-*.test.ts`; components a `components/imatge/<carpeta>/**` i lògica pura a `lib/imatge/<carpeta>/**` segons la taula. «Reg.» indica on s'enganxa. Dependències dins de la mateixa fase: el propietari publica primer la interfície (tipus i funció buida) perquè els dependents puguin treballar en paral·lel.

Tecles de Photoshop: V mou/artboard · M marc · L llaç · W vareta/selecció ràpida · C retall · I comptagotes/regle/nota/comptador · J corrector · B pinzell/llapis/mesclador · S tampó · Y història · E esborradors · G galleda/degradat · O sobreexposar/cremar/esponja · P ploma · T text · A selecció de camins · U formes · H mà · R rotar vista · Z zoom · Q màscara ràpida · X/D colors.

### Fase 1 · Nucli de l'editor

| # | Tasca | Fitxers propis | Reg. | Depèn de |
|---|---|---|---|---|
| 1.01 | UI d'escriptori | `components/imatge/escriptori/**` (barra de menús des de `OrdreImatge.menu`, panells acoblables, espais de treball, barra d'opcions) · secció «disposició» d'`EditorImatge.tsx` (coordinada) · eines `ma` (H), `zoom` (Z), `rota-vista` (R) | eines, espais, ordres `visualitzacio.*` | 0.2 (viewport) |
| 1.02 | UI mòbil i tauleta | `components/imatge/mobil/**` (gestos de pinça/rotació, fulls inferiors, barra d'eines compacta, llapis amb pressió i rebuig de palmell) · secció «mòbil» d'`EditorImatge.tsx` | panells `mobil`, eines | 1.01 |
| 1.03 | Panell de capes | `components/imatge/capes/**` (arrossegar, grups, opacitat/farciment, bloquejos, enllaços, etiquetes, cerca/filtre, miniatures) · `lib/imatge/accions/capes.ts` (duplicar, agrupar, fusionar avall, aplanar: ops) | panell `capes`, ordres `capa.*` | — |
| 1.04 | 27 modes de fusió | `lib/imatge/fusio/<id>.ts` (25 restants; `dissoldre` amb `especial`) · menú de modes `components/imatge/fusio/SelectorFusio.tsx` | `fusio` | — |
| 1.05 | Màscares i retall | `lib/imatge/mascares/**` (raster/vectorial, densitat, desenfoc, aplicar/eliminar) · `components/imatge/mascares/**` (panell de propietats de màscara, Maj/Alt-clic) | panell `mascares`, ordres `capa.mascara-*` | 1.03 |
| 1.06 | Capes d'ajust i farciment | `components/imatge/params/**` (**editor genèric de `ParamDef`**, el fan servir F3) · `components/imatge/ajustos/**` (panell «Ajustos» i «Propietats» de l'ajust) · `lib/imatge/pintura/**` (rasterització de degradats i patrons, CPU+GLSL) | panells `ajustos`, `propietats-ajust`; ordres `capa.nova-ajust-*` | 1.03 |
| 1.07 | Historial | `components/imatge/historial/**` (panell, instantànies, saltar, «nou document des de l'estat») | panell `historial` | — |
| 1.08 | Transformació lliure | `lib/imatge/transforma/**` (remostreig bilineal/bicúbic/Lanczos CPU+GLSL, `Malla`) · `components/imatge/transforma/**` (nanses, perspectiva, deformació) | ordre `edicio.transforma` (`mod+t`), capa del visor | 0.2 |
| 1.09 | Escala segons el contingut | `lib/imatge/seam/**` (seam carving en worker; protecció per canal alfa) | ordre `edicio.escala-contingut` (`mod+alt+shift+c`), diàleg | 1.08 |
| 1.10 | Llenç i artboards | `lib/imatge/llenc/**` (mida d'imatge/llenç, rotació, retall, retallar en perspectiva, enderrocar) · eines `retall` (C), `artboard` (V) | ordres `imatge.*`, diàlegs | 1.08 |
| 1.11 | Regles, guies, quadrícula, imantació | `lib/imatge/imantacio/**` (pura: punts d'imantació, guies intel·ligents) · `components/imatge/guies/**` | capes del visor, ordres `visualitzacio.regles` (`mod+r`), `mod+;`, `mod+'` | 0.2 |
| 1.12 | Objectes intel·ligents i filtres intel·ligents | `lib/imatge/objectes/**` (convertir, editar contingut, actualitzar enllaçats, rasteritzar, `cache`) · `components/imatge/objectes/**` (llista de filtres intel·ligents sota la capa) | ordres `capa.objecte-*` | 1.03, 1.08 |
| 1.13 | Canals i canals alfa | `components/imatge/canals/**` · `lib/imatge/canals/**` (desar/carregar selecció ↔ canal) | panell `canals` | 2.06 (selecció, mateix model) |
| 1.14 | Obrir/importar | `lib/imatge/formats/{png,jpeg,webp,avif,heic,svg,pdf,psd}.ts` (importa) · `lib/imatge/psd/**` (lector PSD amb capes, pur) · descodificació al navegador `components/imatge/formats/**`; servidor amb `sharp` | `formats` | — |
| 1.15 | Exportar | `exporta` dels formats (PNG, JPEG, WebP, AVIF, SVG, PDF, PSD bàsic, `.clio-img`) · `lib/imatge/exporta/**` (per a web, per lots, mides de xarxa) · diàleg d'exportació · ruta `…/fitxer`, `…/exportacions` | `formats`, diàleg `exporta` (`mod+alt+shift+w`) | 1.14, 1.18 |
| 1.16 | Desat automàtic, versions, esborranys, conflictes | `components/imatge/desat/**` (hook de desat, IndexedDB, resolució de conflictes 409) · rutes `…/versions` | panell `versions`, ordre `fitxer.desa` (`mod+s`) | 1.18 |
| 1.17 | Integració amb Altaveu | `components/imatge/projectes/**` (llista completa, compartir, duplicar, membres, plantilles a la creació, mitjans d'Altaveu com a capa `recurs`) · rutes `duplica`, `membres` | pestanya de mitjans (panell `mitjans`) | — |
| 1.18 | API i servidor | `lib/imatge/render/**` (compositor CPU amb els registres) · `lib/imatge/servidor/**` (magatzem de tessel·les al disc, GC, miniatures, cua d'exportació amb lease) · rutes `tesselles/**`, `miniatura`, `exportacions` | — | 0.2 (algorisme), 1.04 |
| 1.19 | Paleta, dreceres, menús | `components/imatge/ordres/**` (paleta `mod+k`, editor de dreceres, preferències per usuari a `VideoPreferencies.dades.imatge`) | diàleg `paleta`, ordre `ajuda.dreceres` | 1.01 |
| 1.20 | Accessibilitat i català | `components/imatge/a11y/**` · revisió de textos de tots els paquets (només microcopy, amb coordinació) · `docs/imatge/accessibilitat.md` | — | totes (al final) |

### Fase 2 · Selecció i pintura

| # | Tasca | Fitxers propis | Reg. (eines/ordres) | Depèn de |
|---|---|---|---|---|
| 2.01 | Marc rectangular/el·líptic, fila/columna | `lib/imatge/seleccio/marc.ts` · `components/imatge/seleccio/marc/**` | eines `marc-rect`, `marc-ellipse`, `marc-fila`, `marc-columna` (M) | 2.06 |
| 2.02 | Llaç, poligonal, magnètic | `lib/imatge/seleccio/llac.ts` (magnètic: cost de vores, Dijkstra «intelligent scissors») | `llac`, `llac-poligonal`, `llac-magnetic` (L) | 2.06 |
| 2.03 | Vareta i selecció ràpida | `lib/imatge/seleccio/vareta.ts`, `rapida.ts` (creixement per vores, graph cut clàssic) | `vareta`, `seleccio-rapida` (W) | 2.06 |
| 2.04 | Gamma de colors, per to | `lib/imatge/seleccio/gamma.ts` | ordres `seleccio.gamma-colors`, `seleccio.focus` | 2.06 |
| 2.05 | Seleccionar i màscara | `lib/imatge/seleccio/refina.ts` (radi, decontaminar colors, matting clàssic) · espai de treball propi | diàleg `refina` (`mod+alt+r`) | 2.06 |
| 2.06 | Màscara ràpida i operacions | **`lib/imatge/seleccio/**` base** (unió/resta/intersecció, invertir, ampliar/contraure/vora/suavitzar, camí ↔ màscara, formigues) · `components/imatge/seleccio/formigues/**` | ordres `seleccio.*` (`mod+a`, `mod+d`, `mod+shift+i`), Q | 0.2 |
| 2.07 | Motor de pinzells | **`lib/imatge/pinzells/**`** (puntes, dinàmiques, pressió, inclinació, dispersió, textura, doble pinzell, interpolació de traç) · traç en worker/GPU · eina `pinzell` (B) | eina, panell `pinzells` | 0.2 |
| 2.08 | Biblioteca de pinzells | `lib/imatge/pinzells/biblioteca/**` (100+ predefinits) · `lib/imatge/pinzells/abr.ts` · actius `PINZELL` | panell `biblioteca-pinzells` | 2.07 |
| 2.09 | Llapis i esborradors | eines `llapis` (B), `esborrador`, `esborrador-fons`, `esborrador-magic` (E) · `lib/imatge/pinzells/esborrador*.ts` | eines | 2.07 |
| 2.10 | Mesclador i dits | `lib/imatge/pinzells/mesclador.ts`, `dits.ts` | `pinzell-mesclador` (B), `dits` | 2.07 |
| 2.11 | Galleda i degradats | `lib/imatge/pintura/galleda.ts` · editor de degradats `components/imatge/degradats/**` · actius `DEGRADAT` | `galleda`, `degradat` (G) | 1.06 |
| 2.12 | Tampó de clonar i de motiu | `lib/imatge/pinzells/clona.ts` · panell `origen-clonatge` | `tampo`, `tampo-motiu` (S) | 2.07 |
| 2.13 | Corrector, puntual, pegat | `lib/imatge/correccio/**` (Poisson/difusió, worker) | `corrector-puntual`, `corrector`, `pegat` (J) | 2.07 |
| 2.14 | Emplenat segons el contingut | `lib/imatge/patchmatch/**` (PatchMatch multiescala, worker, WASM opcional) · diàleg | ordre `edicio.emplena-contingut` | 2.06 |
| 2.15 | Ulls vermells, sobreexposar, cremar, esponja | `lib/imatge/pinzells/tonal.ts`, `ulls-vermells.ts` | `ulls-vermells` (J), `sobreexposar`, `cremar`, `esponja` (O) | 2.07 |
| 2.16 | Desenfocar, enfocar, dits locals | `lib/imatge/pinzells/local.ts` | `desenfoca-local`, `enfoca-local` | 2.07 |
| 2.17 | Història i història artístic | `lib/imatge/pinzells/historia.ts` (llegeix una instantània de l'historial) | `pinzell-historia`, `historia-artistic` (Y) | 2.07, 1.07 |
| 2.18 | Comptagotes, mostrejador, regle, nota, comptador | `components/imatge/mesura/**` · notes i comptadors a `ext["f2.t18.*"]` del document | `comptagotes`, `mostrejador`, `regle`, `nota`, `comptador` (I) | — |
| 2.19 | Selector de color, mostres, harmonies | `components/imatge/color/**` · `lib/imatge/color/harmonies.ts` · actius `MOSTRES` | panells `color`, `mostres`; ordres X, D | — |
| 2.20 | Simetria i perspectiva | `lib/imatge/pinzells/simetria.ts`, `perspectiva.ts` (transforma els punts del traç) | opcions del pinzell, capa del visor | 2.07 |

### Fase 3 · Ajustos, filtres i color

Ajustos a `lib/imatge/ajustos/<id>.ts`, filtres a `lib/imatge/filtres/<id>.ts` (GLSL + CPU + `mostres` obligatòries); diàlegs i panells a `components/imatge/filtres/<grup>/**`; ordres de menú `filtre.<id>` / `imatge.ajust.<id>` amb les dreceres de Photoshop (Nivells `mod+l`, Corbes `mod+m`, To/sat `mod+u`, Balanç `mod+b`, B/N `mod+alt+shift+b`, Inverteix `mod+i`, Dessatura `mod+shift+u`, darrer filtre `mod+alt+f`).

| # | Tasca | Entrades del registre | Altres fitxers | Depèn de |
|---|---|---|---|---|
| 3.01 | Nivells, corbes, exposició | ajustos `nivells`, `corbes`, `exposicio` | histograma `lib/imatge/analisi/histograma.ts` (el fan servir 3.05, 3.06) | 1.06 |
| 3.02 | Brillantor/contrast, vibració, to/sat, balanç | `brillantor-contrast`, `vibracio`, `to-saturacio`, `balanc-color` | | 1.06 |
| 3.03 | B/N, filtre fotogràfic, mesclador, cerca de color | `blanc-negre`, `filtre-fotografic`, `mesclador-canals`, `cerca-color` (LUT 3D, actius `LUT`, `.cube` com el vídeo) | | 1.06 |
| 3.04 | Invertir, posteritzar, llindar, mapa de degradat, correcció selectiva | `inverteix` (ja fet, base), `posteritza`, `llindar`, `mapa-degradat`, `correccio-selectiva` | | 1.06 |
| 3.05 | Ombres/llums, HDR tonificat, igualar i substituir color | filtres `ombres-llums`, `hdr-tonificat`, `iguala-color`, `substitueix-color` | | 3.01 |
| 3.06 | Camera Raw lleuger | filtre `camera-raw` (una passada GLSL amb tots els controls) · `components/imatge/camera-raw/**` | | 3.01, 3.02 |
| 3.07 | Desenfocaments | `desenfoca-gaussia` (separable), `-moviment`, `-radial`, `-lent`, `-superficie`, `-camp`, `-diafragma`, `-inclinacio` | (substitueix `desenfoca-caixa` si cal) | — |
| 3.08 | Enfocament | `mascara-enfocament`, `enfocament-intelligent` | | 3.07 |
| 3.09 | Soroll | `afegeix-soroll`, `redueix-soroll`, `pols-ratllades`, `mediana` | | — |
| 3.10 | Distorsió | `ondulacio`, `esfera`, `remoli`, `polars`, `ona`, `pessic`, `desplacament` | | — |
| 3.11 | Licuar | `lib/imatge/licuar/**` (camp de desplaçament per tessel·les) · espai de treball propi · filtre `licuar` (aplica el camp desat a `params`) | diàleg `licuar` (`mod+shift+x`) | 2.07 |
| 3.12 | Estilitzar | `relleu`, `troba-vores`, `difusio`, `solaritza`, `vent`, `extrudeix`, `contorn` | | — |
| 3.13 | Píxel, renderitzat, textura | `mosaic`, `cristal`, `punts`, `nuvols`, `fibres`, `destell`, `textura`, `vitrall` | | — |
| 3.14 | Galeria de filtres artístics | `aquarella`, `tall-paper`, `oli`, `esbos`, … · galeria `components/imatge/filtres/galeria/**` | | — |
| 3.15 | Correcció de lent | `correccio-lent` (distorsió, vinyeta, aberració) | | 1.08 |
| 3.16 | Punts de fuga | `lib/imatge/punts-fuga/**` · espai de treball propi · plans a `ext["f3.t16.plans"]` | | 1.08 |
| 3.17 | Gestió del color | `lib/imatge/color/**` (sRGB ↔ Display P3, ICC: lector i aplicació amb LUT, prova en pantalla, avís de gamma, CMYK amb perfil) · actius `PERFIL_ICC` | ordres `visualitzacio.prova` (`mod+y`), `mod+shift+y` | — |
| 3.18 | 16 bits i HDR | conversions 8 ↔ 16 bits (`doc.props` + tessel·les), camins del motor en mitja precisió (coordinat amb 0.2/F6) | ordre `imatge.mode-*` | 3.17 |
| 3.19 | Accions i lots | `lib/imatge/accions-auto/**` (gravar ordres, reproduir sobre la sessió; lot al servidor amb el render CPU) · actius `ACCIO` | panell `accions` | 1.19 |
| 3.20 | Biblioteca GLSL lliure | `lib/imatge/filtres/biblioteca/<id>.ts` (llicència, autoria i port CPU de cada shader; sense CPU no es publica) | | — |

### Fase 4 · Text, vectors, disseny i Aliança

| # | Tasca | Fitxers propis | Reg. | Depèn de |
|---|---|---|---|---|
| 4.01 | Text de punt i paràgraf, OpenType | **`lib/imatge/text/**`** (composició, salts de línia, trets OpenType; raster amb Canvas2D/OffscreenCanvas al navegador i `@napi-rs/canvas` al servidor) · eina `text` (T) · panells `caracter`, `paragraf` | eines, panells | 0.2 |
| 4.02 | Text en camí, deformat, vertical | `lib/imatge/text/cami.ts`, `deformacio.ts`, `vertical.ts` · eina `text-vertical` | | 4.01, 4.04 |
| 4.03 | Estils de text i ortografia | `components/imatge/text/estils/**` (`estilsText`) · `lib/imatge/text/ortografia/**` (diccionari català lliure, Hunspell en WASM o worker) | panells `estils-caracter`, `estils-paragraf` | 4.01 |
| 4.04 | Ploma, forma lliure, curvatura, selecció de camins | **`lib/imatge/vector/**`** (Bézier, mesura, aplanament, hit-test) · eines `ploma`, `ploma-lliure`, `curvatura` (P), `seleccio-cami`, `seleccio-directa` (A) · panell `camins` | | — |
| 4.05 | Formes | `lib/imatge/vector/formes.ts` (primitives vives) · eines `rectangle`, `ellipse`, `poligon`, `linia`, `forma-personalitzada` (U) · actius `FORMA` | | 4.04 |
| 4.06 | Booleans, traç, alinear i distribuir | `lib/imatge/vector/booleans.ts`, `trac.ts`, `lib/imatge/accions/alinea.ts` | ordres `capa.alinea-*`, `capa.distribueix-*` | 4.04 |
| 4.07 | Estils de capa | `lib/imatge/estils/<id>.ts` (ombra, resplendors, bisell, satí, superposicions, traç; `superposicio-color` ja és a la base) · diàleg `estils-capa` | `estils` | 1.06 |
| 4.08 | Biblioteca d'estils | `components/imatge/estils/biblioteca/**` · actius `ESTIL_CAPA` | panell `estils` | 4.07 |
| 4.09 | Patrons i textures | `lib/imatge/pintura/patrons/**` · actius `PATRO` | ordre `edicio.defineix-patro` | 1.06 |
| 4.10 | Plantilles de xarxes i artboards múltiples | `lib/imatge/plantilles/xarxes/**` (mides predefinides: Instagram, X, Facebook, TikTok, YouTube, WhatsApp, A4/A3) · rutes `plantilles` (CRUD `ImatgePlantilla`) | `plantilles` | 1.10 |
| 4.11 | Kit de marca d'Aliança | `lib/imatge/marca/**` (comprovacions de normes; `marca.ts` és contracte) · `components/imatge/marca/**` (panell de marca: logos, colors, fonts) · ruta `marques/[id]` (columna `imatge`) · bloqueig `bloquejos.marca` a l'editor i l'API | panell `marca` | — |
| 4.12 | Plantilles polítiques d'Aliança | `lib/imatge/plantilles/politiques/**` (cartell, cita, votació, comparativa, denúncia, acte; `cita` ja és a la base) · formulari de camps | `plantilles`, ext `f4.t12.camp` | 4.11 |
| 4.13 | Targetes de cita des de plens i Parlament | `lib/imatge/fonts/{ple,parlament}.ts` (cites des de transcripcions, respectant `potVeurePlens`) · acció des de la transcripció | | 4.12 |
| 4.14 | Gràfics de dades | `lib/imatge/grafics/**` (votacions, pressupostos, enquestes → formes i text editables) · dades a `ext["f4.t14.dades"]` | | 4.05 |
| 4.15 | Creació per lots | `lib/imatge/lots/**` (CSV → valors de camps → N projectes) · ruta `plantilles/[id]/lot` | | 4.12 |
| 4.16 | Mockups | `lib/imatge/plantilles/mockups/**` (objectes intel·ligents amb `deformacio`) | | 1.12 |
| 4.17 | Icones, il·lustracions, fotos de recurs | `lib/imatge/biblioteca/**` (icones lliures embegudes; Pexels/Pixabay amb `lib/altaveu/fonts/arxiu-extern.ts` i atribució a `procedencia`) · panell `biblioteca` | | — |
| 4.18 | Gestió de fonts | `lib/imatge/text/fonts.ts` (fonts d'Altaveu + actius `FONT`, càrrega al navegador i al render) | | 4.01 |
| 4.19 | Avisos de comunicació | `lib/imatge/avisos/**` (pur: mida de text, zona segura, contrast AA, normes de la marca) · capa del visor i panell `avisos` | | 4.11 |
| 4.20 | Procedència i marca d'aigua | `lib/imatge/procedencia/**` (manifest, `metadades.procedencia`, XMP a l'exportació, marca d'aigua invisible DCT opcional) | | 1.15 |

### Fase 5 · Col·laboració, flux i plataforma

| # | Tasca | Fitxers propis | Depèn de |
|---|---|---|---|
| 5.01 | Comentaris | rutes `comentaris/**` (`ImatgeComentari`), notificacions ALTAVEU, `components/imatge/comentaris/**` (pins al visor) | — |
| 5.02 | Aprovació i revisió pública | rutes `aprovacio`, `/api/public/altaveu/imatge/revisio/[token]/**`, pàgina `app/share/altaveu/imatge/[token]/page.tsx` (`potAprovar`, `exigirAprovacio` de `VideoConfiguracio`) | 5.01 |
| 5.03 | Edició simultània o bloqueig | ruta `bloqueig` (com G4 del vídeo); opcional: difusió d'operacions entre clients (les ops ja són JSON) | — |
| 5.04 | Biblioteques d'equip | `components/imatge/biblioteques/**` (actius per espai/organització amb `VideoActiu.global`) | — |
| 5.05 | Calendari | integració amb `VideoPublicacio` (camp nou només amb coordinació) o `ext` de projecte | — |
| 5.06 | MCP | `lib/imatge/mcp/**` + registre a l'MCP d'Altaveu (coordinat amb `lib/altaveu/mcp/**`): llistar, crear des de plantilla, aplicar operacions (format v0 o ops), exportar | — |
| 5.07 | Integració amb vídeo | ruta `a-video` (exportació → `VideoRecurs` DERIVAT), clip d'imatge a l'editor de vídeo | 1.15 |
| 5.08 | Drive | importar/exportar amb el Drive (`drive.exportar`) | 1.14, 1.15 |
| 5.09 | Premsa, plens i Parlament | `lib/imatge/fonts/premsa.ts` · entrades des d'aquestes seccions | 4.13 |
| 5.10 | Permisos i quotes | `lib/imatge/quotes.ts` (`midaBytes`, límits per espai) · permisos nous només amb coordinació | 1.18 |
| 5.11 | Auditoria | accions d'auditoria pròpies (coordinat amb `lib/audit-logger.ts`) | — |
| 5.12 | Sense connexió (PWA) | `components/imatge/fora-linia/**` (cua d'operacions a IndexedDB, service worker coordinat) | 1.16 |
| 5.13 | Importació Canva/Figma/SVG | `lib/imatge/formats/{svg-capes,figma,canva}.ts` (fitxers exportats; res de serveis de pagament) | 1.14, 4.04 |
| 5.14 | Impressió | `lib/imatge/impressio/**` (PDF/X, sang, marques de tall, CMYK amb 3.17) | 3.17, 1.15 |
| 5.15 | Comparació de versions | `components/imatge/versions/compara/**` | 1.16 |
| 5.16 | Cerca | ruta `cerca` (títols, textos de les capes, etiquetes) | — |
| 5.17 | Incorporació | `components/imatge/incorporacio/**` (primer ús, plantilles destacades) | — |
| 5.18 | Administració | pàgina d'administració (plantilles globals, marques, quotes) | 5.10 |
| 5.19 | Còpies de seguretat | `scripts/imatge/**` (còpia de tessel·les i documents, GC segur) | 1.18 |
| 5.20 | Documentació | `docs/imatge/**` (usuari i desenvolupador) | totes |

---

## 8. Fitxers compartits (no els editis sense coordinar)

**Contracte (només coordinació):** `lib/imatge/model/**`, `lib/imatge/sessio.ts`, `lib/imatge/document.ts`, `lib/imatge/marca.ts`, `lib/imatge/api.ts`, `lib/imatge/acces.ts`, `lib/imatge/db.ts`, `lib/imatge/registre/{tipus,index,params,valida}.ts`, `lib/imatge/registre/paquets/{base.ts,fN/index.ts}`, `components/imatge/registre/{tipus,index}.ts`, `components/imatge/registre/paquets/{base.ts,fN/index.ts}`, `components/imatge/editor/api.ts`, `prisma/schema.prisma` i les migracions, `lib/permissions-catalog.ts`, `lib/municipi-permissions.ts`, `lib/altaveu/acces.ts`.

**Seccions coordinades (canvis petits i localitzats):** `components/imatge/editor/EditorImatge.tsx` (motor: 0.2; disposició: F1.01; mòbil: F1.02; desat: F1.16; dreceres: F1.19), `components/imatge/motor/**` (0.2 i després Fase 6), `app/api/altaveu/imatge/projectes/{route.ts,[id]/route.ts}` (F1.18), `components/altaveu/AltaveuApp.tsx` i `app/(app)/municipi/[slug]/altaveu/[[...ruta]]/page.tsx` (pestanya i rutes), `lib/altaveu/mcp/**` (F5.06), `lib/audit-logger.ts` (F5.11).

Els exemples de `paquets/base.ts` (normal, multiplica, desenfoca-caixa, inverteix, superposicio-color, clio-img, cita, mou, info, desfés/refés) es poden **substituir** registrant el mateix id al paquet de la tasca; no s'editen.

---

## 9. Verificació

- `__tests__/imatge-contracte.test.ts`: validació del model (tots els tipus de capa, invariants, registres i extensions), migració v0 → v1 i versions futures, SHA-256 contra `node:crypto`, binari de tessel·la 8/16 bits, deduplicació, `BitmapEditable`, `desfes(aplica(d, op)) = d` per a cada tipus d'operació, mode estricte, compactació de gestos, historial (límit, branca de refer), `SessioEdicio` (gest, cancel·lació, tessel·les vives), `.clio-img` (anada i tornada, corrupció), registres (paquets de les 100 tasques, paràmetres, paritat CPU de les mostres, uniforms del GLSL), plantilla «Cita», dreceres de l'editor, antifiltració (`comprovaRecursos`, filtre de visibilitat) i DTO.
- Cada tasca: `npx vitest run __tests__/imatge`, `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit -p .` i `npx next lint --dir lib/imatge --dir components/imatge --dir app/api/altaveu/imatge`.
- Prisma: `DATABASE_URL=postgresql://a:b@localhost/c npx prisma validate` i `npx prisma generate`.

## 10. Pendent per a 0.2 i 0.3

- **0.2 Motor base**: `components/imatge/motor/**` (compositor WebGL2 per tessel·les amb l'algorisme de §1, LOD, magatzem del navegador amb IndexedDB i càrrega de `…/tesselles/[hash]`, pool de workers, viewport amb zoom/panoràmica real a `ApiEditorImatge.vista`, banc de paritat GLSL que executa les `mostres` dels registres) i substituir `VisorProvisional` a `EditorImatge.tsx`.
- **0.3**: revisió d'aquest contracte, fixtures de documents grans (`__tests__/fixtures/imatge/**`) i pressupostos de rendiment.
