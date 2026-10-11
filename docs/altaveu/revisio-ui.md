# Altaveu: revisió UI/UX crítica

> Abast: editor de vídeo, cua, modal ràpid «Genera clip per a xarxes» i menú contextual de la transcripció.
> Material: captures de `docs/altaveu/captures/*.png`, codi de `components/municipi/altaveu/**` i `docs/altaveu/disseny.md`.
> Objectiu: que Altaveu deixi de semblar «fet per una IA» i sembli una eina de producció feta per un equip amb criteri.
> Context: l'editor es refarà com a secció global multipista. Aquest document és el contracte visual d'aquesta refactorització. **No toca codi.**

Convencions: escala d'espaiat 1:1 en px (`px-12` = 12 px). Les referències `fitxer:línia` són relatives a `components/municipi/altaveu/` si no s'indica el contrari. Els identificadors `D1…` (diagnòstic) es fan servir a la llista prioritzada (§6).

---

## 0. Resum en una frase

Altaveu no té un problema de components, sinó de **criteri editorial**. Tot està dissenyat amb la mateixa intensitat. Cada control porta la seva explicació, cada estat té un color i una pastilla, i cada secció té una etiqueta en majúscules. El resultat és un catàleg de bones pràctiques aplicades sense jerarquia. Les eines professionals fan el contrari: **silenci per defecte, i color i text només quan alguna cosa demana atenció**.

---

## 1. Diagnòstic: els tics de «fet per IA»

### D1. Arc de Sant Martí d'estats (el tic més visible)
- **Cua** (`captures/cua-escriptori.png`): en una sola pantalla hi ha set colors semàntics: sky (Descarregant), indigo (Renderitzant), slate (A la cua), brand (Llest per editar), red ×2 (Error, Error d'exportació) i emerald (Exportat). A més, cada estat porta una icona pròpia i una pastilla amb vora (`estats.ts:43-55`, `ClipEstatBadge.tsx:7`).
- La barra resum repeteix els mateixos sis colors en segments, més una llegenda (`AltaveuCua.tsx:291-329`). Els filtres de sota tornen a mostrar els mateixos comptadors (`AltaveuCua.tsx:181-202`). **La mateixa informació apareix tres vegades** (llegenda, filtres i pastilla de cada fila).
- **Editor** (`captures/editor-escriptori.png`): conviuen sky (selecció, ona, interruptor, punts del format, indicador del rail), indigo (render), amber (mànecs, avisos, karaoke), emerald («Bona durada»), red (pista de parlant de Marta Puig, saturada a tota l'amplada, i zona eliminada), violet (rètols), teal (títol) i orange (Anna Soler). Són vuit tonalitats saturades al voltant d'un vídeo que hauria de ser l'únic element lluminós. Això contradiu `disseny.md §1.4`.
- **Dos blaus d'accent que competeixen**: `brand` (#0f4c81) per al botó primari i `sky-400` per a la selecció i el focus (`estudi.ts:18-24`). Indigo s'hi afegeix com a tercer blau per a «en curs».

### D2. Microcopy explicatiu a cada control
Gairebé cada control porta una frase d'ajuda a sota. Una eina pro dona per fet que l'usuari aprèn i amaga aquest text en *tooltips* o documentació:
- `editor/TranscripcioSync.tsx:307`: «Temps per paraula aproximats: el karaoke i la imantació a paraules poden anar lleugerament desfasats.» Ocupa el primer lloc de la columna (captura: dalt a l'esquerra).
- `editor/panells/PanellRetall.tsx:113`: «Els botons de ±10 s i ±1 s encaixen al límit de frase més proper.»
- `PanellRetall.tsx:136`: «Divideix al capçal (S) i elimina un tram, o selecciona paraules…».
- `PanellAltres.tsx:21`: «Ajuda a retenir: qui mira sap quant falta.» (un argument de màrqueting dins d'un interruptor)
- `PanellAltres.tsx:56, 73, 78, 120, 144`, `PanellFormat.tsx:45, 71, 124`, `PanellGrafics.tsx:61, 179, 310`, `PanellSubtitols.tsx:76, 153, 174, 224`.
- Modal (`captures/modal-916-escriptori.png`): «Arrossega el requadre per enquadrar qui parla.», «Paraula activa ressaltada, contorn gruixut. El més vist a Reels i TikTok.», «El ganxo que es veu durant tot el clip.» i «Espai reprodueix · I/O entrada i sortida» (`rapid/ClipRapidModal.tsx:743, 791, 811, 843`).
- Cua buida: tutorial de tres passos numerats amb cercles de color (`AltaveuCua.tsx:358-369`), a més d'un paràgraf que diu el mateix (l. 341-345).

### D3. Etiquetes de secció en majúscules espaiades a tot arreu
`text-[10px] font-bold uppercase tracking-[1.5px]` (`estudi.ts:23`, `controls.tsx:15`, `ClipRapidModal.tsx:674, 754, 801, 817`). A l'inspector apareixen dues capes seguides: capçalera «RETALL» (`editor/Inspector.tsx:286`) i secció «TALL» (`PanellRetall.tsx:33`). Al modal n'hi ha quatre: FORMAT, SUBTÍTOLS, TÍTOL A DALT i DURADA. Usada de manera puntual, aquesta tipografia diu «secció»; usada a cada bloc, diu «plantilla».

### D4. Valoracions i elogis automàtics
«Bona durada per a Reels i Shorts» en verd (`estats.ts:105-109`, `PanellRetall.tsx:72`) i «✓ Bona durada per a xarxes» al modal (`ClipRapidModal.tsx:457-460`). L'aplicació felicita l'usuari per no haver fet res. Un NLE només avisa quan hi ha un problema.

### D5. Avisos massa sorollosos
- Dues targetes ambre de 64 px, cadascuna amb el seu botó «Ajusta», per dir que el tall talla una paraula (`PanellRetall.tsx:83-97`, `controls.tsx:204-211`). El mateix avís ja surt com a ⚠ a la regla de la línia de temps.
- «Resolució baixa · 304 px» com a pastilla ambre sòlida sobre el vídeo (`editor/Visor.tsx:347`, `captures/editor-mobil.png`), tapant el contingut que s'està jutjant.
- Al modal, «Talla enmig d'una frase» apareix dues vegades en ambre amb l'enllaç «Ajusta» subratllat i ambre (`ClipRapidModal.tsx:905-908`).
- Errors de la cua: la targeta té vora vermella, hi ha una caixa vermella interior i una pastilla vermella. Són tres senyals per a un sol fet (`ClipFila.tsx:505, 578, 548`). A més, el missatge és tècnic: «ffmpeg ha acabat amb el codi 1 (memòria insuficient).»

### D6. Targetes per a tot, totes iguals
- La cua són set targetes de ~200 px d'alçada amb ombra, vora i 14 px de padding. Cadascuna dedica una línia sencera als botons, alineats a la dreta (`ClipFila.tsx:503-590`). Set clips ocupen 2.000 px. En una biblioteca de mitjans, en caben 7 a la vista amb files de 56 px.
- Al modal, el progrés d'exportació és una targeta dins d'un modal (`rapid/ExportProgres.tsx:47, 71, 95`).
- `ResumCua` és una targeta de tipus *dashboard* amb un KPI («44%») que no vol dir res: barreja descàrregues, renders, errors i clips acabats (`AltaveuCua.tsx:300`).

### D7. Pastilles (*pills*) i xips per a qualsevol metadada
Format exportat (`comuns.tsx:52-64`), estat, «Canvis sense exportar» i comptador de la pestanya. A la cua hi ha fins a quatre pastilles per fila («9:16», «1:1», «16:9», «Exportat»). A l'editor, la mateixa forma de pastilla serveix per al selector de format, el botó de render i els xips. **Quan tot és una pastilla, res no destaca.**

### D8. Jerarquia plana: tot té el mateix pes
- A la cua, la miniatura, el títol, la pastilla, la barra de progrés i el botó tenen el mateix pes visual. El percentatge apareix **tres cops** a la mateixa fila: sobre la miniatura, al text de la fase i a la dreta (`ClipFila.tsx:521, 569-572`; captura, fila Jordi Vila).
- A l'inspector, «Durada 1:04,0» a 18 px és més gran que el títol del panell, i els botons «Al capçal» són tan grans com els camps.
- Al modal, la columna dreta dona el mateix pes a FORMAT (targetes de 48 px amb descripció), SUBTÍTOLS, TÍTOL i DURADA (20 px). L'acció principal queda a baix de tot.

### D9. Densitat de consumidor en una eina de producció
- Inspector: camps de 34 px, botons de 30 px i una graella de 8 botons «−10 s / −1 s / +1 s / +10 s» (`PanellRetall.tsx:100-111`). Fa la feina que farien un camp arrossegable i dues tecles.
- Botó de reproducció: cercle blanc de 36 px (`editor/Transport.tsx:54`) i, al modal, un cercle *brand* de 36-44 px (`ClipRapidModal.tsx:542`). Són botons de reproductor de consum, no de *transport* d'NLE.
- Transcripció a 14 px amb interlineat 1,7 (`TranscripcioSync.tsx:302`): format de lectura, no de pista de treball.
- Rail de 10 icones sense text (`Inspector.tsx:22-32`). Algunes són ambigües: `Heading` per a «Títol», `Stamp` per a «Marca», `PanelBottom` per a «Rètols». És una navegació «mystery meat» que només s'entén passant el cursor per sobre.

### D10. Gris tintat de blau («navy dark mode»)
La paleta d'estudi és slate (`estudi.ts:8-15`): slate-950 (#020617) i slate-900 (#0f172a) són blau marí. `disseny.md §1.1` justifica el mode fosc dient que «el color del vídeo es jutja malament sobre blanc», però un fons blau tenyeix la percepció del vídeo igual. Resolve, Premiere i Final Cut fan servir **grisos neutres** (#1E1E1E–#2B2B2B) precisament per això. El blau marí és la paleta per defecte de mil *dashboards* generats.

### D11. Tipografia sense contrast funcional
- Una sola família (Geist), sense versió monoespaiada per als codis de temps, tot i que `app/fonts/GeistMonoVF.woff` ja és al repositori.
- **Quatre formats de temps diferents** en una mateixa sessió:
  - `formatDurada` dona «46.0 s» i «1:04» (`lib/altaveu.ts:944-949`, amb punt decimal i dos formats segons la durada).
  - `formatTempsPrecis` dona «31:40.0» (`lib/altaveu.ts:952`, amb punt).
  - `formatTC` dona «0:05,4» (`editor/util.ts:27`, amb coma).
  - L'escenari del modal mostra «00:30:27.5».
- A la cua conviuen «46.0 s», «1:04» i «45.0 s» a les miniatures (captura).

### D12. Decoració gratuïta
- Icona davant del títol del modal (`Clapperboard` en blau *brand*, `ClipRapidModal.tsx:499`) i avatar de color «MP» al subtítol.
- Cercle blanc amb ⇔ al centre de la finestra de retall (`rapid/EscenariRetall.tsx:210`, `Visor.tsx:428`), més una graella de terços sempre visible.
- Rectangle blanc dins la miniatura de la cua per indicar el format vertical (`ClipFila.tsx:513-517`). Visualment sembla un error.
- Modal amb `rounded-[16px]`, `shadow-2xl` i `backdrop-blur` (`ClipRapidModal.tsx:473, 490`). És l'estètica de les *landings*, no la de Clio (`rounded-card` = 12).
- Menú mòbil amb un botó primari blau de 48 px a dins (`rapid/TornContextMenu.tsx:164`): una crida a l'acció de màrqueting dins d'un menú.

### D13. Errors d'acabat visibles a les captures
- Regle de la línia de temps: l'etiqueta «Original» (9 px ambre, `editor/timeline/Timeline.tsx:423-426`) trepitja «0:05» i «1:10». A la captura es llegeix «Original▼05» i «Ⅎriginal».
- Pista de gràfics: dos rètols al mateix carril se superposen («Rètol: AnRètol: Marta»). Tots els rètols van a `y = top + carril + 2` sense apilar-se (`Timeline.tsx:929`).
- Pista de subtítols: blocs de 30-60 px amb text tallat («de ci», «Bona t», «Aquest pres») que no informen de res.
- La capçalera de pista surt com «Video» a la captura (el codi diu «Vídeo», `Timeline.tsx:656`). Cal verificar quina versió es va capturar.
- El selector de format porta punts blaus (`Transport.tsx:195`) que signifiquen «s'exportarà». No hi ha cap llegenda i no es poden descobrir.
- Cua mòbil: «Descarregant el vídeo · 46 % · act…» queda tallat, i el filtre «Error 2» queda mig fora de pantalla (`captures/cua-mobil.png`).
- Modal mòbil: el nom «Marta P…» es talla abans que la metadada «Ple ordinari de setembr…». S'hauria de prioritzar el nom (`captures/modal-mobil.png`).

### D14. Vocabulari inconsistent
Per a la mateixa acció es fa servir «Exporta» (botó), «Renderitzant» (estat) i «Error d'exportació». Hi ha tres verbs per a «afegir un clip»: «Genera clip per a xarxes», «Envia a la cua d'Altaveu» i «Clip per a xarxes». També «Retall» (eina) vs «Retalla» (mòbil) vs «Tall» (secció), i «Inici/Final» vs «Entrada/Sortida» dins el mateix panell (`PanellRetall.tsx:103`).

### D15. Crítica del document original (`docs/altaveu/disseny.md`)
El document és rigorós en accessibilitat i estats, però és l'origen de la majoria dels tics:
- **§1.2** defineix quatre tints d'estat, més sky, brand i amber per a l'editor, i en fixa l'ús com a caixes amb fons. Hauria de definir **quan no** fer servir color.
- **§3** dona a 11 estats la mateixa forma (pastilla, icona, color i barra). Hauria d'agrupar-los en tres nivells d'atenció.
- **§4.1** copia la fila de targeta de `PlensApp.tsx:815` (pensada per a una dotzena de plens a l'any) per a una cua de mitjans que pot tenir centenars d'elements.
- Especifica textos d'ajuda, «consells de novetat» (§14.1) i valoracions positives de durada com si fossin requisits.
- **No defineix cap regla de densitat** (alçades de fila, mides de control segons el context) ni cap regla tipogràfica per als números.
- Amb 1.217 línies, ho especifica tot amb la mateixa prioritat. És exactament el mateix problema que té la UI.

---

## 2. Direcció visual nova

### 2.1 Principis (cinc regles que ho decideixen tot)
1. **El vídeo és l'única cosa amb color.** La interfície de l'editor és gris neutre. El color queda reservat per a: un accent (selecció, focus, acció primària), el groc de retall i el vermell d'error. Els colors de grup només apareixen a la franja de parlant, dessaturats.
2. **Silenci per defecte.** No es mostra res que digui que tot va bé. Res de «Bona durada», «Desat ✓» permanent ni pastilla «Exportat» en verd. Els estats correctes són text gris.
3. **Una sola explicació, al lloc on es demana.** Les ajudes van a `title`/*tooltip* (amb la drecera) o a la documentació. Cap paràgraf d'ajuda sota els controls.
4. **Densitat d'NLE a l'editor, densitat de biblioteca a la cua.** Controls de 24-28 px i files de 28 px a l'editor. Files de 56 px a la cua.
5. **Els números són mono i sempre tenen el mateix format.** Un sol formatador de temps per a tota la secció.

### 2.2 Tokens de l'editor («estudi» v2)

Afegir a `tailwind.config.ts` (`theme.extend.colors.studio`) i substituir `ESTUDI` (`estudi.ts`):

| Token | Hex | Ús | Classe |
|---|---|---|---|
| `studio-0` | `#141414` | Fons darrere el visor, fons de la línia de temps | `bg-studio-0` |
| `studio-1` | `#1B1B1B` | Panells (inspector, transcripció, pistes) | `bg-studio-1` |
| `studio-2` | `#232323` | Capçaleres de panell, barra superior, capçaleres de pista | `bg-studio-2` |
| `studio-3` | `#2B2B2B` | Camps, botons, *popovers* | `bg-studio-3` |
| `studio-4` | `#343434` | *Hover* de botó o fila | `hover:bg-studio-4` |
| `studio-line` | `#2E2E2E` | Separadors d'1 px entre panells i files | `border-studio-line` |
| `studio-line-strong` | `#3D3D3D` | Vora de camp, vora de *popover* | `border-studio-line-strong` |
| `studio-text` | `#E6E6E6` | Text primari (13,9:1 sobre studio-1) | `text-studio-text` |
| `studio-text-2` | `#A3A3A3` | Etiquetes, valors secundaris (6,9:1) | `text-studio-text-2` |
| `studio-text-3` | `#858585` | Meta, unitats (4,7:1: AA a 11 px) | `text-studio-text-3` |
| `studio-mute` | `#5C5C5C` | Icones decoratives, text desactivat (no informatiu) | `text-studio-mute` |
| `accent` | `#4C8BD9` | Selecció, focus, pestanya activa, interruptor ON (5,0:1) | `text-accent`, `ring-accent` |
| `accent-fill` | `#2F6DB5` / *hover* `#3A7BC4` | Botó primari (text blanc 5,3:1) | `bg-accent-fill` |
| `trim` | `#E2B93B` | Mànecs i vora del tall, «fora del tall» al temps | `bg-trim` |
| `danger` | `#E5484D` | Error, zona eliminada (vora), avís bloquejant | `text-danger` |
| `warn` | `#D9A23A` | Icona d'avís (només icona + text curt, mai fons) | `text-warn` |

**Regles de color de l'editor**
- Prohibit a l'editor: `sky-*`, `indigo-*`, `emerald-*`, `violet-*`, `teal-*` i qualsevol fons tintat d'estat (`bg-*-500/10`).
- Estats en curs: text `studio-text-2` + barra d'1-2 px `bg-accent`. Ni fons ni vora de color.
- Avisos: icona `warn` de 12 px + text `studio-text-2` en una sola línia. Error: igual però amb `danger`.
- Interruptor ON: `bg-accent`. OFF: `bg-studio-4`.

**Color dels clips a la línia de temps** (to apagat, lluminositat ~35 %, perquè no competeixi amb el visor):

| Pista | Cos del bloc | Vora seleccionada | Text |
|---|---|---|---|
| Vídeo | miniatures a `opacity-90`, sense tint | `ring-1 ring-accent` | — |
| Parlants | `#2B2B2B` + franja superior de 3 px amb el color del grup | ídem | `text-[10px] text-studio-text-2` |
| Àudio | fons `#1F2A26`, ona `#7FA597` dins el tall i `#3F4A46` fora | ídem | — |
| Subtítols | `#2E2E2E` | ídem | `text-[10px] text-studio-text-2`, sense text si l'amplada és < 48 px |
| Gràfics (rètol/text) | `#3A3550` / `#2F4440` | ídem | `text-[10px] text-studio-text` |
| Zona eliminada | `bg-studio-0` + `border-x border-danger/70`, sense ratllat vermell | — | — |
| Fora del tall | `opacity-35`, sense ratllat | — | — |

### 2.3 Tipografia de l'editor
- Carregar Geist Mono (`app/fonts/GeistMonoVF.woff`) com a `--font-geist-mono` i afegir `fontFamily.mono` a Tailwind.
- **Tots els temps, durades, percentatges i valors numèrics**: `font-mono tabular-nums`.
- Mides:
  - Cos de l'editor: `text-[12px]`.
  - Etiquetes de propietat: `text-[11px] text-studio-text-2`, en **minúscula inicial** (sense `uppercase` ni `tracking`).
  - Capçalera de panell: `text-[12px] font-semibold text-studio-text`.
  - Codi de temps del transport: `font-mono text-[13px] font-medium`.
  - Regle: `font-mono text-[10px] text-studio-text-3`.
- Les majúscules espaiades queden prohibides a l'editor. A les pantalles clares, només s'usen una vegada per vista (p. ex. el títol de grup d'un formulari llarg).
- **Format de temps únic** (`lib/altaveu.ts`, substitueix `formatDurada`, `formatTempsPrecis` i `formatTC`):
  - Dins el clip: `m:ss,d` → `0:05,4` (coma decimal catalana, una xifra).
  - Referència al ple: `h:mm:ss` → `0:30:22` (sense decimals).
  - Durades a llistes: `m:ss` → `0:46` (mai «46.0 s»).

### 2.4 Mides i formes a l'editor
| Element | Mida |
|---|---|
| Barra superior | `h-40` |
| Capçalera de panell | `h-28 px-10`, `border-b border-studio-line` |
| Botó d'icona | `w-24 h-24` (barres) / `w-28 h-28` (transport), icona 14 px, `strokeWidth={1.75}` |
| Botó de text | `h-24 px-8 text-[12px]` |
| Camp / *scrubber* | `h-24 px-6 font-mono text-[12px] bg-studio-3 border border-studio-line-strong rounded-[4px]` |
| Fila de propietat | `min-h-28`, graella `grid-cols-[84px_1fr] gap-x-8 items-center` |
| Radi | `rounded-[4px]` controls, `rounded-[2px]` blocs de pista, `rounded-[6px]` *popovers*. Res de `rounded-full`, excepte els interruptors |
| Ombres | Cap dins l'editor. *Popovers*: `shadow-[0_6px_20px_rgba(0,0,0,0.45)]` |
| Separadors | Sempre 1 px `studio-line`. Ni targetes ni caixes dins dels panells |
| Focus | `focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent focus-visible:outline-offset-1` (1 px, no un *ring* de 2 px amb *offset*) |

### 2.5 Controls numèrics «scrubby»
Substitueix `CampNumeric` (`controls.tsx:131`):
- **El valor mateix és arrossegable**, no l'etiqueta: `cursor-ew-resize` a sobre del camp. Arrossegar horitzontalment ajusta el valor (1 px = 1 dècima; `Maj` ×10; `Alt` ×0,1). Un clic o `Intro` el fa editable. `Esc` cancel·la.
- Un caret `▾` de 10 px dins el camp obre una llista de valors ràpids (p. ex. «Al capçal», «Inici de frase»).
- Es mostra un indicador de modificació (punt `accent` de 4 px a l'esquerra de l'etiqueta) quan el valor difereix de l'original. Fer-hi clic restableix (igual que Figma o After Effects).
- Teclat: `↑/↓` ±pas, `Maj+↑/↓` ±10 pasos.

### 2.6 Tokens de la cua i de les pantalles clares
Es manté el sistema Clio (`bg-background`, `bg-surface`, `border-border`, `text-text-*`, `brand`). El que canvia és l'ús:
- **Un sol contenidor** `bg-surface border border-border rounded-card` amb files `divide-y divide-border`. Res de targeta per fila ni `shadow-card` per fila.
- Estat = **punt de 6 px + text de 12 px**, no pastilla. Només tres colors:
  - En curs: `bg-brand` + barra de 2 px `bg-brand`.
  - Error: `bg-red-600`, text `text-red-700`.
  - La resta (a la cua, per editar, exportat, cancel·lat, arxivat): `bg-slate-300`, text `text-text-secondary`.
  - «Per editar» es distingeix pel **pes** (`font-medium text-text-primary`), no pel color.
- Miniatures: `w-[64px] aspect-video rounded-[4px]`, durada `font-mono text-[10px]` a baix a la dreta.

---

## 3. Abans / després per pantalla

### 3.1 Editor (escriptori): `captures/editor-escriptori.png`

**Carcassa**
- Abans: grid transcripció 320 | visor | rail 48 + inspector 348, tot en slate.
- Després: mateixa estructura (és correcta), però en grisos neutres i amb panells separats per 1 px `studio-line`. Amplades:
  - transcripció `280px`;
  - inspector `320px` **sense rail**: pestanyes de text a dalt (vegeu Inspector);
  - línia de temps redimensionable, mínim 180 px.
- Panells redimensionables amb un separador d'1 px que, en *hover*, mostra una zona tàctil de 4 px (`cursor-col-resize`). Substitueix la nansa de 32 px de `EditorAltaveu.tsx:567`.

**Barra superior** (`EditorTopBar.tsx:147-182`)
- Treure:
  - el text «Cua» del botó Enrere (queda una icona `ChevronLeft` de 14 amb `title="Torna a Altaveu"`);
  - la pastilla «Exportat» i la pastilla «Canvis sense exportar» (l. 172);
  - la icona `Check` de «Desat»;
  - el selector de format (es mou al visor);
  - el botó Teclat (va al menú `?` o al menú «···»).
- Disposició `h-40 px-8 bg-studio-2`:
  - esquerra: `[‹] Altaveu / Marta Puig: «Aquest pressupost…»`, amb el nom de secció a `text-studio-text-3` i el títol a `text-[13px] font-medium` editable en fer-hi doble clic;
  - centre: res;
  - dreta: `Desat` (`text-[11px] text-studio-text-3`, només visible 2 s després de desar, o permanent si hi ha error) · `↶ ↷` · **[Exporta]**.
- Botó Exporta: `h-28 px-12 bg-accent-fill hover:bg-[#3A7BC4] text-white text-[12px] font-medium rounded-[4px]`. **No canvia de forma mentre s'exporta.** El progrés va en un indicador separat a l'esquerra del botó: `font-mono text-[11px] text-studio-text-2` «Exportant 62 %» + barra de 2 px `w-[64px] bg-accent` (clicable: obre la pestanya Sortida).

**Visor** (`Visor.tsx`)
- Capçalera del visor nova, `h-28 px-8 border-b border-studio-line`:
  - esquerra: selector de format compacte `[9:16 ▾]` (menú amb 9:16, 1:1, 4:5 i 16:9 i una marca «s'exporta» en text, no en punts);
  - dreta: `Ajusta ▾` (zoom del visor), `⊞` guies, `⤢` pantalla completa.
- «Resolució baixa · 304 px»: deixa de ser una pastilla sobre el vídeo. Passa a la capçalera del visor com a icona `warn` de 12 px + `font-mono text-[11px]` «304 px», amb *tooltip* «Resolució d'origen per sota de 1080 px: es veurà borrós».
- Etiqueta «Zona segura · …» (l. 336): s'elimina. Les guies s'expliquen soles.
- Cercle ⇔ central (l. 428): s'elimina. N'hi ha prou amb el cursor `grab` i la vora del requadre. La graella de terços només es mostra **mentre s'arrossega**.
- Fons del visor `bg-studio-0`, sense `shadow` ni `ring-white/10` al voltant del fotograma (l. 287). Si cal separar-lo del fons, n'hi ha prou amb un contorn d'1 px `#000`.

**Transport** (`Transport.tsx:62-97`)
- `h-36 bg-studio-1 border-t border-studio-line`.
- Esquerra: codi de temps `font-mono text-[13px] text-studio-text` «0:05,4» + `text-studio-text-3` « / 1:04,0». Quan el capçal és fora del tall, el temps es mostra en color `trim` amb el signe.
- Centre: `⏮ ◀◀ ▶ ▶▶ ⏭` com a **botons d'icona uniformes** de 28 px. El *play* no és un cercle blanc: icona `Play` de 16 px `fill-current text-studio-text`, i `text-accent` quan reprodueix.
- Dreta: `⟳` bucle, `1×`, separador. Guies i pantalla completa es mouen a la capçalera del visor.

**Inspector** (`Inspector.tsx`)
- Treure el rail d'icones. A dalt, **pestanyes de text** `h-28`, `text-[12px]`; l'activa amb `text-studio-text` i subratllat d'1 px `bg-accent`, les inactives amb `text-studio-text-2`:
  `Tall · Format · Subtítols · Gràfics · Àudio · Sortida`
  - Gràfics = Rètols + Títol + Marca (secció plegable per a cadascun).
  - Sortida = Publicació + Exporta.
  - De 10 icones es passa a 6 paraules.
- Treure la capçalera «RETALL» duplicada. La pestanya ja diu on ets.
- Seccions com a **grups plegables** amb capçalera `h-28 px-10 text-[11px] font-semibold text-studio-text-2` i un *chevron* de 10 px. Sense majúscules.

**Pestanya Tall** (substitueix `PanellRetall.tsx`)
```
Entrada    [ 0:30:22,5 ▾]  ⌖        ← scrubby, mono; ⌖ = «Al capçal (I)», icona 24 px
Sortida    [ 0:31:31,0 ▾]  ⌖
Durada       1:04,0                  ← text mono, sense mida especial
           ⚠ L'entrada talla una paraula · Ajusta     ← només si n'hi ha; 1 línia, 11 px
Encaixa a frases            [●]      ← interruptor, sense explicació
Font         0:30:12 – 0:31:41      +30 s abans · +30 s després
─────────────
Trams (2)                            ← només si n'hi ha més d'un
 1  0:00,0 – 0:24,3   0:24,3
 2  0:28,1 – 1:04,0   0:35,9   ↶ Recupera 0:03,8
```
- L'entrada i la sortida es mostren en **temps del ple** (que és el que identifica el moment). Desapareixen els valors negatius relatius a l'«original» («−0:02,5») i la línia «30:22 al ple».
- Eliminar:
  - la graella «Amplia el tall» de 8 botons: `,`/`.` mouen ±1 s i `Maj+,`/`Maj+.` ±10 s, i el *scrubber* fa la resta;
  - el text «Bona durada…»;
  - el botó «Torna al tall original» (substituït pel punt de modificat del *scrubber*, §2.5);
  - les dues targetes ambre;
  - el paràgraf «Talls interns».
- Els botons «Divideix» i «Elimina» ja existeixen a la barra de la línia de temps. No es dupliquen aquí.

**Transcripció** (`TranscripcioSync.tsx`)
- Capçalera `h-28`: «Transcripció» + `≈` (icona `studio-mute` de 12 px amb *tooltip* «Temps per paraula aproximats») + cerca + plega. S'elimina el paràgraf de la l. 307.
- Text a `text-[13px] leading-[1.55]`:
  - dins el tall, `text-studio-text`;
  - fora del tall, `text-studio-mute`;
  - paraula actual amb subratllat de 2 px `decoration-accent`, no amb fons.
- Capçalera de torn: franja de 2×12 px amb el color del grup, nom `text-[11px] font-medium`, grup i hora `font-mono text-[10px] text-studio-text-3`.

**Línia de temps** (`Timeline.tsx`, `pistes.tsx`)
- Barra d'eines `h-28`:
  - a l'esquerra, botons d'icona de 24 px amb *tooltip* i drecera: `⊹` imantació, `✂` divideix, `⌫` elimina. **Sense text** («Divideix», «Elimina el tram»).
  - al centre, res: el temps ja és al transport (s'elimina `CapcalTemps` duplicat, l. 628-630);
  - a la dreta, zoom amb `−`, un lliscador de 80 px i `+`, i «Ajusta» com a icona `⤢`.
- Capçaleres de pista `w-[120px] bg-studio-2`:
  - nom `text-[11px] text-studio-text-2`;
  - a la dreta, botons de 12 px (ull, cadenat, silenci) que només apareixen en *hover* o quan estan actius.
  - Etiquetes per a la refactorització multipista: `V1`, `A1`, `Parlants`, `Subtítols`, `Gràfics`.
- Regle `h-20`, marques `#3D3D3D` i etiquetes `font-mono text-[10px] text-studio-text-3`.
  - L'etiqueta «Original» desapareix: la línia discontínua `trim/50` s'explica amb un *tooltip*.
  - Cal **reservar 28 px de col·lisió** perquè cap etiqueta trepitgi un número.
- Tall: **sense vora de 2 px al voltant de tot el clip**. Només mànecs `w-[8px] bg-trim` a les vores i una línia superior d'1 px `trim`. Fora del tall, `opacity-35`.
- Zona eliminada: vores verticals d'1 px `danger`, interior `bg-studio-0`. El botó «↶» circular es substitueix per un *tooltip* en *hover* i l'opció «Recupera» al menú contextual del bloc.
- Pista de parlants a 16 px, cos neutre amb franja de color de 3 px (taula §2.2). **El vermell saturat de 1.500 px desapareix.**
- Gràfics: carrils apilats automàticament quan dos blocs es trepitgen (assignació de carril per intervals). Corregeix D13.
- Subtítols: el text del bloc només es mostra si l'amplada és ≥ 48 px. Si no, el bloc va buit.
- Capçal: línia d'1 px `#F2F2F2` amb un cap de 9×9 px. Línia d'imantació d'1 px `accent`.

### 3.2 Editor (mòbil): `captures/editor-mobil.png`
- Barra superior `h-44`:
  - `✕` (24 px dins una zona tàctil de 40);
  - títol `text-[14px] font-medium` truncat;
  - **[Exporta]** `h-32`.
  - El desfer/refer surten de la barra superior i van a la barra d'eines de retall. L'estat de desat només es mostra si hi ha error.
- Render en curs: `font-mono text-[11px]` «62 %» amb barra de 2 px **sota la barra superior** (amplada completa), no una pastilla indigo de 36 px.
- Pastilla «Resolució baixa» sobre el vídeo: s'elimina. Passa a una icona `warn` a la barra superior amb *tooltip* o *toast* la primera vegada.
- Transport `h-44`:
  - temps mono a l'esquerra;
  - `◀◀ ▶ ▶▶` com a botons de 40 px sense cercle blanc;
  - format `9:16` com a botó de text `h-32 px-8` sense vora.
- Línia de temps de 124 px: es manté. Es treu l'etiqueta «Original» i el regle es redueix a `h-16`.
- Barra d'eines inferior `h-56`: icones de 20 px + etiquetes de 10 px.
  - Primer grup: Tall · Text · Subtítols · Format · Gràfics · Àudio. «Amplia» desapareix com a eina (es fusiona amb Tall).
  - La barra no ha de fer *scroll* horitzontal per arribar a «Exporta», perquè ja és a dalt.
  - Indicador actiu: icona en color `accent` (sense punt).

### 3.3 Cua: `captures/cua-escriptori.png`, `captures/cua-mobil.png`

**Capçalera de la cua**
- Treure la targeta `ResumCua` (KPI «44%», barra de sis colors i llegenda).
- Sota les subpestanyes, una sola línia `h-32`:
  - esquerra: pestanyes de text amb comptador `Tots 7 · Per editar 1 · En curs 3 · Exportats 1 · Errors 2`, en `text-[13px]`. L'activa amb `text-text-primary font-semibold` i subratllat de 2 px `bg-brand`; comptadors en `font-mono text-[11px] text-text-tertiary`, i el d'errors en `text-red-700`;
  - dreta: cerca `w-[220px]`, `Ple ▾`, `Regidor ▾`, `Els meus`.
- El control segmentat amb fons `bg-slate-200/60` (`AltaveuCua.tsx:182`) desapareix. Per a filtres d'estat, Clio ja fa servir pestanyes subratllades a `MunicipiTabs`.
- Si hi ha feina en curs, a la dreta de la línia de pestanyes: `font-mono text-[11px] text-text-secondary` «3 en curs · 52 %» + barra de 2 px `w-[80px] bg-brand`. És l'agregat que exigeix el principi de progrés llegible, sense *dashboard*.

**Llista (escriptori ≥ 1024 px)**: una taula de mitjans.
```
┌────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [▢ 0:46] Jordi Vila demana deixar el pressupost sobre la taula   Ple set. 2026   0:31:40–0:32:26   ● Descarregant 46 %  ▬▬▬──  ara   ··· │
│          Junts                                                                                     │
│ [▢ 1:04] Marta Puig: «Aquest pressupost oblida els barris»       Ple set. 2026   0:30:22–0:31:31   ● Exportant 62 %     ▬▬▬▬─  ara   ··· │
│          PSC · 9:16                                                                               │
│ [▢ 0:45] Laia Ferrer presenta el pressupost 2027                 Ple set. 2026   0:26:50–0:27:35   ○ Per editar                 17 h ··· │
│ [▢ 0:58] Moció sobre la neteja viària                            Ple jul. 2026   0:55:20–0:56:18   ● Error  Vídeo privat o eliminat · Torna-ho a provar │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- Fila: `grid grid-cols-[64px_minmax(0,1fr)_120px_150px_200px_56px_32px] items-center gap-12 h-[56px] px-12 hover:bg-background`. **Tota la fila és clicable** (obre l'editor o el ple).
- Columna títol:
  - títol `text-[13px] font-medium truncate`;
  - segona línia `text-[12px] text-text-tertiary`: grup · formats exportats en text (`9:16 · 16:9`, sense xips).
- Columnes de dades: `font-mono text-[12px] text-text-secondary`.
- Columna estat:
  - punt de 6 px + `text-[12px]`;
  - si està en curs: `font-mono` «46 %» + barra `w-[64px] h-[2px] bg-brand` (sense `animate-pulse`, perquè el número que canvia ja és el senyal);
  - si hi ha error: missatge humà truncat en `text-[12px] text-red-700` + botó de text «Torna-ho a provar» (`text-[12px] font-medium text-brand`).
- Accions:
  - només «···» sempre visible (`w-28 h-28`);
  - l'acció contextual (Descarrega / Cancel·la) apareix en *hover/focus-within* com a icona de 28 px abans de «···»;
  - **cap botó *brand* ple per fila** (s'elimina «Edita» blau).
- Treure:
  - la vora vermella de la fila i la caixa vermella;
  - l'overlay «46%» de la miniatura i el rectangle blanc de format vertical;
  - «creat per Núria ara mateix», que passa a la columna de temps com a «fa 17 h» amb `title="Creat per Núria Camps"`.
- Miniatura de clip en preparació: `bg-slate-100` sense icona.

**Llista (mòbil 360 px)**
- Fila `min-h-[64px] px-12 py-10 flex gap-10`:
  - miniatura `w-[56px]`;
  - títol `text-[13px] font-medium line-clamp-2`;
  - meta `text-[12px] text-text-tertiary`: «PSC · 0:46 · ● Per editar»;
  - si està en curs, barra de 2 px a tota l'amplada de la fila, a baix;
  - «···» a la dreta (zona tàctil de 40 px).
- Filtres: les pestanyes de text fan *scroll* amb un degradat de 16 px a la dreta, o es converteixen en `select` «Tots (7) ▾» per sota de 400 px.

**Estat buit**
- Una línia: «Encara no hi ha clips.» `text-[13px] font-medium` + «Crea'n un des de la transcripció d'un ple: clic dret sobre una intervenció.» `text-[12px] text-text-secondary` + botó secundari «Obre els plens».
- Es treu el tutorial de tres passos.

**Error de càrrega**: es manté, però com a fila dins del contenidor, no com a caixa vermella a pantalla completa.

### 3.4 Modal ràpid: `captures/modal-916-escriptori.png`, `modal-169-escriptori.png`, `modal-mobil.png`

**Carcassa**
- `rounded-card` (12), `shadow-card-md`, overlay `bg-slate-900/50` **sense `backdrop-blur`**, `max-w-[920px]`.
- Capçalera `h-52 px-20 border-b`:
  - `Nou clip` `text-[15px] font-semibold`;
  - a sota, `text-[12px] text-text-secondary`: «Marta Puig · PSC · Ple ordinari de setembre 2026 · 0:30:25»;
  - **sense** icona de claqueta i **sense** avatar.

**Columna esquerra**
- Escenari: es manté (`bg-slate-950`, `rounded-small`). Canvis:
  - la nansa ⇔ circular desapareix;
  - graella de terços només mentre s'arrossega;
  - l'exterior del retall a `bg-black/60`.
- Transport sota l'escenari, `h-32`:
  - `▶` botó d'icona de 32 px **neutre** (`text-text-primary hover:bg-background rounded-small`), no un cercle *brand*;
  - `font-mono text-[12px]` «0:13 / 1:30» (sense «del clip»);
  - `⟳` bucle com a icona de 28 px amb `aria-pressed`, sense text;
  - a la dreta, segmentat de text petit `Original | Resultat` (substitueix la pastilla «Resultat» de mòbil).
- Selector de rang (`ClipRangePicker.tsx`):
  - pista `h-[36px] bg-slate-100 rounded-small`;
  - blocs de parlant **en gris** (`bg-slate-200`) amb franja de color de grup de 3 px a dalt; el parlant de la intervenció en `bg-slate-300`;
  - fora del tall, `opacity-40` (en lloc del vel `bg-white/60` que fa els colors pastel);
  - mànecs `trim` de 8 px;
  - l'etiqueta «Intervenció» desapareix. Els límits de la intervenció són marques verticals d'1 px `border-text-tertiary` amb *tooltip*.
- Límits del tall (substitueix el `dl` «Comença/Acaba» + avisos):
```
Entrada  0:30:15,0  −5 +5   «…torn d'intervencions dels grups municipals…»   ⚠ Talla una frase · Ajusta
Sortida  0:31:45,0  −5 +5   «…la paraula. Gràcies, alcaldessa. Seré breu…»   ⚠ Talla una frase · Ajusta
```
  - Una fila per extrem, `h-28`, `text-[12px]`, cita truncada a una línia `text-text-secondary`.
  - Botons ±5 `h-24 w-28 font-mono text-[11px]`.
  - Avís: icona `text-amber-600` de 12 px + text `text-text-secondary`, i «Ajusta» com a botó de text `text-brand font-medium` (no subratllat ni ambre).
  - A sota, dos botons de text: «Ajusta a la intervenció» · «Restableix».

**Columna dreta** (`w-[240px]`, separada amb `border-l border-border pl-20`, sense etiquetes en majúscules)
```
Format        [ 9:16 | 16:9 ]  Més ▾
              Centra                          ← només en 9:16, botó de text
Subtítols     [●]  Karaoke ▾
Títol         [ Opcional                    ]
```
- Graella `grid-cols-[72px_1fr] gap-y-12 items-center`, etiquetes `text-[12px] text-text-secondary`.
- Format: segmentat `h-28` amb icona de proporció (`IconaFormat`) + «9:16». Les descripcions «Reels, TikTok…» passen al `title`.
- Eliminar:
  - totes les frases d'ajuda;
  - la secció DURADA. La durada passa al peu.
  - «Recomanem subtítols…» (l. 794) **només si** els subtítols estan desactivats, com a icona `warn` amb *tooltip*.

**Peu** `h-56 px-20 border-t bg-surface`
- Esquerra: `font-mono text-[12px] text-text-secondary` «1:30 · 0:30:15 – 0:31:45». Si la durada supera 90 s, `text-amber-700` «1:42 · llarg per a Reels»; si és inferior a 3 s, `text-red-700` «massa curt».
- Dreta: `[Obre a l'editor]` secundari `h-32` + `[Exporta]` primari `h-32`.
- La pista de teclat s'elimina (les dreceres van als `title`).
- Mentre s'exporta, el progrés **substitueix el text del peu esquerre**: «Exportant 9:16 · 45 %» + barra de 2 px, en lloc d'una targeta dins el cos (`ExportProgres.tsx`). En acabar: «Exportat» + `[Descarrega]` primari + `[Comparteix]`.

**Mòbil**
- Pantalla completa.
- Capçalera `h-48`: `✕` · «Nou clip» · a sota, «Marta Puig · PSC» en una sola línia **sense** la data del ple (on cal, va a la línia següent).
- Ordre: escenari → transport → rang → límits → format → subtítols → títol.
- Peu fix `h-64` amb dos botons `h-44`.
- Objectius tàctils ≥ 40 px (es manté `[@media(pointer:coarse)]`).

### 3.5 Menú contextual: `captures/menu-escriptori.png`, `captures/menu-mobil.png`
- Escriptori (`TornContextMenu.tsx:246-258`):
  - `w-[260px]`, `rounded-small` (8), `shadow-card-md`, `py-4`;
  - ítems `h-28 px-10 text-[13px]`, icones de 14 px `text-text-tertiary`;
  - capçalera **sense avatar**: «Marta Puig · PSC» `text-[12px] font-medium` + «0:30:25 – 0:31:35 · 1:10» `font-mono text-[11px] text-text-tertiary`.
- Primer ítem «Crea un clip…» amb drecera `C`: pes **normal** i el mateix color que la resta. La primera posició ja és jerarquia suficient. El blau i el negreta l'assimilen a un enllaç.
- Ordre i agrupació:
  1. Crea un clip… `C` · Afegeix a la cua
  2. Reprodueix des d'aquí `Espai`
  3. Copia el text · Copia com a cita · Copia l'enllaç ▸ (submenú: «Al ple a Clio» · «A YouTube»)
  4. Selecciona el torn
- Mòbil (*sheet*):
  - es treu el botó blau de 48 px: tots els ítems són files `h-48 text-[15px]` amb icona de 20 px, i el primer pot anar en `font-medium`;
  - la previsualització del text (2 línies) es manté, perquè ajuda a confirmar el torn;
  - «Cancel·la» es manté al final, `h-48 text-text-secondary`.

---

## 4. Microcopy

### 4.1 Guia de to
- **Verb en imperatiu i objecte, res més**: «Exporta», «Crea un clip», «Afegeix a la cua». Sense «per a xarxes», «aquest», «d'Altaveu» si el context ja ho diu.
- **No expliquis l'obvi ni venguis la funció.** Si un control necessita una frase per entendre's, el problema és el control. Excepció: dades que no es poden deduir (unitats, LUFS, resolució).
- **Etiquetes = substantius curts** («Entrada», «Format», «Títol»). Res de «(opcional)» en etiquetes: es posa al *placeholder*.
- **Estats en participi o gerundi curt**: «Exportant», «Exportat», «A la cua», «Per editar», «Error».
- **Errors: què ha passat + què pots fer**, en llenguatge humà. El detall tècnic va al `title` o a «Detalls».
- **Un terme per a cada concepte** (glossari):
  - tall (no «retall»);
  - entrada/sortida (no «inici/final»);
  - exporta (no «renderitza»);
  - capçal;
  - tram;
  - rètol;
  - títol (no «ganxo» a la UI);
  - cua.
- **Números**: coma decimal, temps en mono, durades `m:ss`, espai fi abans de % (`62 %`), com a la resta de Clio.

### 4.2 Taula de textos

| Lloc (fitxer:línia) | Actual | Nou |
|---|---|---|
| Menú, `TornContextMenu` | Genera clip per a xarxes… | Crea un clip… |
| Menú | Envia a la cua d'Altaveu | Afegeix a la cua |
| Menú | Copia l'enllaç a aquest moment | Copia l'enllaç ▸ Al ple a Clio |
| Menú | Copia l'enllaç de YouTube al moment | Copia l'enllaç ▸ A YouTube |
| Menú | Selecciona aquest torn | Selecciona el torn |
| Modal `ClipRapidModal.tsx:499` | Clip per a xarxes | Nou clip |
| Modal :548-552 | 0:13 / 1:30 del clip · Escolta el tall / Bucle | 0:13 / 1:30 · (icona ⟳, `title` «Bucle (L)») |
| Modal | Talla enmig d'una frase · Ajusta | Talla una frase · Ajusta |
| Modal | Només la intervenció | Ajusta a la intervenció |
| Modal | Restableix (±10 s) | Restableix |
| Modal | Mòbil · 9:16 / Reels, TikTok, Shorts, Stories | 9:16 (`title`: «Vertical · Reels, TikTok, Shorts») |
| Modal | Escriptori · 16:9 / X, YouTube, web | 16:9 (`title`: «Horitzontal · YouTube, X, web») |
| Modal | Més formats | Més |
| Modal :743 | Arrossega el requadre per enquadrar qui parla. | (s'elimina) |
| Modal :791 | Paraula activa ressaltada, contorn gruixut. El més vist a Reels i TikTok. | (s'elimina) |
| Modal :801 | TÍTOL A DALT (opcional) | Títol |
| Modal | Ex.: «Això no és cert» | Opcional |
| Modal :811 | El ganxo que es veu durant tot el clip. | (s'elimina) |
| Modal :460 | Bona durada per a xarxes | (res) |
| Modal :459 / `estats.ts:107` | Llarg per a xarxes: prova de deixar-lo per sota de 90 s | Llarg per a Reels |
| Modal :843 | Espai reprodueix · I/O entrada i sortida | (s'elimina; dreceres als `title`) |
| Modal :835 | Pots tancar: el clip continuarà a la cua d'Altaveu. | Continuarà a la cua si tanques. |
| Modal :794 | Recomanem subtítols: molta gent mira els vídeos sense so. | (icona ⚠, `title`: «Sense subtítols») |
| Editor `EditorTopBar.tsx:150` | ← Cua | ‹ (`title`: «Torna a Altaveu») |
| Editor :106 | Renderitzant 62 % | Exportant 62 % |
| Editor :30 | Sense connexió: es desarà en tornar | Sense connexió |
| Editor :39 | No s'ha desat · Torna-ho a provar | No desat · Torna-ho a provar |
| `TranscripcioSync.tsx:307` | Temps per paraula aproximats: el karaoke i la imantació… | ≈ (`title`: «Temps per paraula aproximats») |
| `PanellRetall.tsx:33` / `Inspector` | RETALL / TALL | Tall (pestanya) |
| `PanellRetall.tsx:44` | 30:22 al ple | (s'elimina; el camp ja mostra temps del ple) |
| `PanellRetall.tsx:347` | Al capçal | ⌖ (`title`: «Entrada al capçal (I)») |
| `PanellRetall.tsx:72` | Bona durada per a Reels i Shorts | (res) |
| `PanellRetall.tsx:380` | Torna al tall original | Restableix (punt de modificat) |
| `PanellRetall.tsx:394` | L'entrada talla una paraula. | Talla una paraula · Ajusta |
| `PanellRetall.tsx:400` | AMPLIA EL TALL · Inici/Final | (s'elimina; tecles `,` `.`) |
| `PanellRetall.tsx:113` | Ajusta a frases completes + «Els botons de ±10 s…» | Encaixa a frases |
| `PanellRetall.tsx:414` | Material descarregat: 30:12 – 31:41. | Font 0:30:12 – 0:31:41 |
| `PanellRetall.tsx:420-423` | 30 s anteriors / 30 s posteriors | +30 s abans / +30 s després |
| `PanellRetall.tsx:436` | Divideix al capçal (S) i elimina un tram, o selecciona… | (s'elimina) |
| `PanellRetall.tsx:486` | Recupera el fragment eliminat (0:03,8) | Recupera 0:03,8 |
| `Timeline.tsx:619-625` | Divideix · Elimina el tram | (icones ✂ ⌫ amb `title`) |
| `Timeline.tsx:426` | Original | (s'elimina; `title` a la línia) |
| `Visor.tsx:336` | Zona segura · Reels, TikTok… | (s'elimina) |
| `Visor.tsx:348` | Resolució baixa · 304 px | 304 px (icona ⚠, `title`: «Resolució d'origen baixa») |
| `Transport.tsx:123` | Només previsualització | (al `title` del botó: «Velocitat de previsualització») |
| `PanellAltres.tsx:21` | Mostra la barra de progrés + «Ajuda a retenir…» | Barra de progrés |
| `PanellAltres.tsx:56` | Iguala el volum perquè se senti bé al mòbil (−14 LUFS). | Normalitza · −14 LUFS |
| `PanellAltres.tsx:120` | Afegeix l'enllaç al moment del ple + explicació | Enllaç al moment del ple |
| `PanellAltres.tsx:144` | Fragment breu amb atribució i enllaç… | (s'elimina) |
| `PanellFormat.tsx:45, 71, 124` | Cada format té el seu enquadrament… / Arrossega el vídeo… / Útil per a plans oberts… | (s'eliminen; el darrer, al `title` de l'opció) |
| `PanellGrafics.tsx:61, 179, 310` | Nom i càrrec… / També el pots arrossegar… / Una frase curta a dalt… | (s'eliminen) |
| `PanellSubtitols.tsx:153, 174, 224` | També els pots arrossegar… / Aquests valors s'apliquen… / Els canvis només afecten… | (s'eliminen; el 174 al `title` de «Regenera») |
| `estats.ts:48` | Llest per editar | Per editar |
| `estats.ts:49` | Renderitzant | Exportant |
| `estats.ts:52` | Error d'exportació | Error (detall: «a l'exportació») |
| `estats.ts:683` | Esperant torn · posició 2 | A la cua · 2a |
| `ClipFila.tsx:569-570` | Descarregant el vídeo · 46 % · actualitzat ara mateix | Descarregant 46 % |
| `ClipFila.tsx:559` | creat per Núria fa 17 h | fa 17 h (`title`: «Creat per Núria Camps») |
| Error YouTube | YouTube ha rebutjat la descàrrega (vídeo privat o eliminat). Torna-ho a provar més tard. | Vídeo privat o eliminat a YouTube |
| Error ffmpeg | ffmpeg ha acabat amb el codi 1 (memòria insuficient). | L'exportació ha fallat (memòria). Detall tècnic al `title`. |
| `AltaveuCua.tsx:152` | Només els meus | Els meus |
| `AltaveuCua.tsx:170` | Cerca per text o regidor… | Cerca clips |
| `AltaveuCua.tsx:221-223` | 2 clips han fallat. Torna'ls a provar tots | (a la pestanya Errors: «Torna-ho a provar tots») |
| `AltaveuCua.tsx:270` | Es mostren els clips més recents. Fes servir la cerca… | Només els més recents · Carrega'n més |
| `AltaveuCua.tsx:340-345` | Encara no hi ha cap clip + paràgraf + 3 passos | Encara no hi ha clips. / Crea'n un des de la transcripció d'un ple. |
| `ClipFila.tsx:594` | Eliminar el clip? | Vols eliminar aquest clip? |
| `ClipEstatBadge.tsx:165` | Canvis sense exportar | Modificat (`title`: «Canvis posteriors a l'última exportació») |

---

## 5. Què es manté (perquè està bé)
- La decisió d'un editor fosc a pantalla completa i la capa de dreceres (`useDreceres.ts`). Són coherents amb l'ofici.
- La imantació, els mànecs grocs, la línia del tall original discontínua, el capçal blanc i la zona recuperable. Són convencions d'NLE ben triades.
- La transcripció sincronitzada com a eina de tall (és el diferencial d'Altaveu). Ha de guanyar pes, no perdre'n.
- Estats complets (càrrega, error, parcial), `aria-live`, `role="progressbar"`, `motion-reduce`. Cal conservar-los en treure soroll visual: **treure la pastilla no vol dir treure l'anunci accessible**.
- El modal com a camí ràpid amb sortida a l'editor, i el menú amb `···` visible com a via descobrible.

---

## 6. Llista prioritzada de canvis

### Crític (defineix el canvi de percepció)
1. **[D10]** Substituir la paleta slate de l'editor per grisos neutres `studio-*` (§2.2). `estudi.ts`, tots els `bg-slate-9xx` de `editor/**`.
2. **[D1]** Un sol accent a l'editor (`accent` #4C8BD9 / `accent-fill` #2F6DB5). Eliminar sky, indigo, emerald, violet i teal. `estudi.ts`, `estats.ts:clsFosc`, `controls.tsx`, `Timeline.tsx:929-930`, `pistes.tsx:147`.
3. **[D1]** Dessaturar la pista de parlants: cos neutre + franja de color de grup de 3 px. `pistes.tsx:182-189`.
4. **[D2]** Eliminar tots els paràgrafs d'ajuda sota els controls de l'editor i el modal. La informació útil passa a `title` (taula §4.2, ~25 textos).
5. **[D9]** Inspector: substituir el rail de 10 icones per 6 pestanyes de text (Tall · Format · Subtítols · Gràfics · Àudio · Sortida). `Inspector.tsx:22-32, 255-281`.
6. **[D9]** Reescriure la pestanya Tall amb una graella de propietats de 28 px, *scrubbers* en temps del ple i sense la graella «Amplia el tall» de 8 botons. `PanellRetall.tsx`.
7. **[D5]** Convertir tots els avisos en línia única (icona de 12 px + text secundari + «Ajusta») i eliminar les targetes ambre. `controls.tsx:204-211`, `PanellRetall.tsx:83-97`, `ClipRapidModal.tsx:905`.
8. **[D6]** Cua com a taula de mitjans dins d'un sol contenidor `divide-y`, amb files de 56 px i fila clicable. `ClipFila.tsx`, `AltaveuCua.tsx:264-268`.
9. **[D1/D7]** Estats de la cua com a punt + text amb tres nivells (en curs, error, neutre). Fora pastilles i icones per estat. `ClipEstatBadge.tsx`, `estats.ts:43-55`.
10. **[D6]** Eliminar `ResumCua` (KPI «44%», barra de sis colors i llegenda) i substituir-lo per un agregat d'una línia a la barra de pestanyes. `AltaveuCua.tsx:287-332`.
11. **[D11]** Un sol formatador de temps (`m:ss,d` / `h:mm:ss` / `m:ss`) a tota la secció i eliminar «46.0 s» i els punts decimals. `lib/altaveu.ts:944-959`, `editor/util.ts:27`, l'escenari del modal.
12. **[D11]** Carregar Geist Mono i aplicar `font-mono tabular-nums` a tots els temps, durades i percentatges. `app/layout.tsx`, `tailwind.config.ts`.

### Alt
13. **[D3]** Fora `uppercase tracking-[1.5px]` a l'editor i al modal: etiquetes en majúscula inicial de 11-12 px. `estudi.ts:23`, `controls.tsx:15`, `ClipRapidModal.tsx:674, 754, 801, 817`.
14. **[D3]** Treure la doble capçalera «RETALL» + «TALL». `Inspector.tsx:284-291`.
15. **[D4]** Eliminar totes les valoracions positives («Bona durada…»). Només s'avisa fora de rang. `estats.ts:105-109`, `ClipRapidModal.tsx:457-460`, `PanellRetall.tsx:72`.
16. **[D8]** Barra superior: el botó Exporta no canvia de forma mentre s'exporta. El progrés va en un indicador mono separat. `EditorTopBar.tsx:93-117`.
17. **[D9]** Transport: botons d'icona uniformes de 28 px i *play* sense cercle blanc. Les guies i la pantalla completa van a la capçalera del visor. `Transport.tsx:46-97`.
18. Selector de format: de la barra superior a la capçalera del visor com a menú `9:16 ▾`, amb la marca «s'exporta» en text. `Transport.tsx:174-201`, `EditorTopBar.tsx:176`.
19. **[D13]** Regle: eliminar l'etiqueta «Original» i garantir 28 px de separació entre etiquetes. `Timeline.tsx:411-428`.
20. **[D13]** Pista de gràfics: assignació automàtica de carrils per evitar blocs superposats. `Timeline.tsx:926-931`.
21. **[D12]** Modal: títol «Nou clip» sense icona ni avatar, `rounded-card`, sense `backdrop-blur` ni `shadow-2xl`. `ClipRapidModal.tsx:473-505`.
22. Modal: columna dreta com a graella de propietats (Format, Subtítols, Títol) sense descripcions, i durada al peu. `ClipRapidModal.tsx:671-826`.
23. Modal: límits del tall en dues files compactes (temps mono, ±5 s, cita d'una línia, avís). `ClipRapidModal.tsx:584-638`.
24. **[D6]** Modal: progrés d'exportació al peu, no com a targeta dins el cos. `ExportProgres.tsx`.
25. **[D12]** Menú mòbil: treure el botó primari blau de 48 px. Tots els ítems són files iguals. `TornContextMenu.tsx:158-170`.
26. **[D14]** Unificar el vocabulari: «Exporta/Exportant» (fora «Renderitzant»), «Entrada/Sortida» (fora «Inici/Final»), «Crea un clip» (fora «Genera clip per a xarxes»). `estats.ts`, `EINES_MOBIL`, menú.
27. **[D5]** Errors de la cua: missatge humà d'una línia i detall tècnic al `title`. Fora la vora vermella i la caixa vermella. `ClipFila.tsx:505, 578`, i el mapatge d'errors al servidor.

### Mitjà
28. **[D12]** Visor: eliminar el cercle ⇔ i l'etiqueta «Zona segura». La graella només es mostra mentre s'arrossega. `Visor.tsx:336, 341, 428`, `EscenariRetall.tsx:205-212`.
29. **[D5]** «Resolució baixa» passa de pastilla sobre el vídeo a indicador a la capçalera del visor. `Visor.tsx:347`.
30. Línia de temps: barra d'eines només amb icones (imantació, divideix, elimina) i sense el temps central duplicat. `Timeline.tsx:605-650`.
31. Línia de temps: fora la vora de 2 px al voltant del tall. Queden mànecs de 8 px + línia superior d'1 px `trim`. Zona eliminada amb vores `danger` d'1 px, sense ratllat vermell. `Timeline.tsx:523-556`.
32. Capçaleres de pista de 120 px amb ull, cadenat i silenci en *hover* (preparació multipista). `Timeline.tsx:654-681`, `CapPista`.
33. Transcripció: 13 px i interlineat 1,55; fora del tall en `studio-mute`; paraula actual subratllada. `TranscripcioSync.tsx:302, 405-425`.
34. **[D7]** Formats exportats de la cua en text mono («9:16 · 16:9»), no xips. `comuns.tsx:52-64`, `ClipFila.tsx:553-555`.
35. **[D8]** Cua: un sol percentatge per fila (columna d'estat). Fora l'overlay de la miniatura i el % duplicat. `ClipFila.tsx:519-523, 567-573`.
36. **[D12]** Miniatures de la cua: fora el rectangle blanc de format vertical. `ClipFila.tsx:513-518`.
37. Cua: el filtre d'estat passa de segmentat gris a pestanyes subratllades amb comptadors mono. `AltaveuCua.tsx:181-202`.
38. Cua: estat buit en dues línies + un botó, sense tutorial numerat. `AltaveuCua.tsx:334-372`.
39. Menú d'escriptori: capçalera sense avatar, primer ítem sense blau ni negreta, «Copia l'enllaç» com a submenú. `TornContextMenu.tsx`.
40. Editor mòbil: el progrés de render va en una barra de 2 px sota la capçalera, en lloc d'una pastilla indigo. La barra d'eines no fa *scroll* i «Amplia» es fusiona amb Tall. `EditorTopBar.tsx:125-145`, `EinesMobil.tsx:18-30`.
41. Modal mòbil: prioritzar el nom del parlant a la capçalera i treure la data del ple de la mateixa línia. `ClipRapidModal.tsx:501-505`.

### Millora
42. *Scrubbers* amb el valor arrossegable, `Alt` per a precisió i punt de «modificat» que restableix en fer-hi clic. `controls.tsx:131-211`.
43. Focus d'1 px `outline-accent` a l'editor en lloc de *ring* de 2 px amb *offset*. `estudi.ts:18`.
44. Radis de l'editor: 4 px als controls i 2 px als blocs de pista. Fora `rounded-full` excepte als interruptors. Tots els `rounded-small`/`rounded-full` d'`editor/**`.
45. Separadors redimensionables d'1 px (zona activa de 4 px) en lloc de la nansa de 6 px amb píndola. `EditorAltaveu.tsx:561-569`.
46. Ona d'àudio en verd-gris apagat (#7FA597 / #3F4A46) en lloc de sky. `pistes.tsx:147`.
47. Subtítols a la línia de temps: sense text en blocs de menys de 48 px. `Timeline.tsx:885`.
48. Revisar `docs/altaveu/disseny.md` §1.2, §3, §4 i §20 perquè hi constin les regles d'aquest document (silenci per defecte, tres nivells d'estat, densitat, format de temps) i eliminar-ne els requisits de textos d'ajuda i el «consell de novetat».
