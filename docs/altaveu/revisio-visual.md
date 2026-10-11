# Altaveu: revisió visual (v3)

> Mètode: app real (`next dev` en un mirall de l'arbre, PostgreSQL 16 amb les dades sintètiques de l'entorn anterior i `prisma db push`), Playwright (Chromium 1194) a 1440×900, 1024×768, 1920×1080 i 390×844. Mitjans H.264 servits com a WebM i YouTube fals (scripts de `scratchpad/demo-scripts` adaptats).
> Captures finals: `docs/altaveu/captures/v3/`. Direcció: `docs/altaveu/revisio-ui.md`.
> Només canvis visuals (maquetació, desbordaments, contrast, focus, tàctil). No s'ha tocat la lògica.

Estat: **Corregit** (aplicat i recapturat), **Verificat** (bug conegut que ja no es reprodueix), **Pendent** (proposta, no aplicada).

## Crític

| # | Problema | Captura | Fitxer:línia | Estat |
|---|---|---|---|---|
| 1 | **Ctrl+K a l'editor obria dues paletes superposades**: la cerca global de Clio («Cerca a tot Clio…») per sobre de la paleta d'ordres de l'editor. L'Esc tancava la de dalt i deixava l'altra oberta. | `v3/13-paleta.png` | `components/ui/CommandPalette.tsx:51`, `components/altaveu/editor/EditorAltaveu.tsx:431` (`data-paleta-propia`) | Corregit |
| 2 | **Error del mitjà il·legible**: el text «Torna-ho a provar» deixava el motiu de l'error en «No s'ha…» / «N…» (escriptori i mòbil). Ara és un botó d'icona (`RotateCw`, `aria-label`, 32 px en tàctil). L'acció també és al menú «···». | `v3/02-mitjans.png`, `v3/02-mitjans-mobil.png` | `components/altaveu/exportacions/comuns.tsx:108-118`, `components/altaveu/mitjans/comuns.tsx:173-183` | Corregit |
| 3 | **Calendari a 390 px**: «Nova entrada» sortia de la pantalla i tota la pàgina tenia desplaçament horitzontal (la navegació inferior quedava desplaçada). | `v3/05-calendari-mobil.png` | `components/altaveu/calendari/Calendari.tsx:105-107` | Corregit |
| 4 | **Selector de qualitat (mòbil)**: «Auto» era gris sobre el vídeo, gairebé invisible. El menú s'obria alineat a la dreta d'un botó situat a l'esquerra, així que sortia per l'esquerra de la pantalla. Les opcions de dues línies se solapaven (alçada fixa de 28 px). | `v3/17-mobil-qualitat.png` | `components/altaveu/editor/visor/Visor.tsx:107,114,126`, `components/altaveu/editor/ui.tsx:581` (`ItemMenu` amb `min-h-28 py-4`) | Corregit |
| 5 | **Pestanyes de l'editor tallades sense indicació**: 12 pestanyes al panell esquerre i 9 a l'inspector. Es veien «Ef» i «Co» tallades, i la pestanya activa podia quedar fora de la vista. Ara s'esvaeix la vora que té contingut amagat i la pestanya activa es desplaça a la vista. | `v3/12-clip-06-Àudio.png`, `v3/11-ed-07-Efectes.png` | `components/altaveu/editor/ui.tsx:111-150` | Corregit |
| 6 | **Transport a 1024 px**: «0:00,0 / 0:34,1» es partia en dues línies i trepitjava els botons. | `v3/16-resize-1024.png` | `components/altaveu/editor/visor/Transport.tsx:26-28` | Corregit |

## Important

| # | Problema | Captura | Fitxer:línia | Estat |
|---|---|---|---|---|
| 7 | **Geist Mono només existia a l'editor**: les llistes, el modal «Nou clip», la pàgina pública i tots els portals (diàlegs, menús) queien a `ui-monospace`. Ara la variable és a l'arrel (`preload: false`). Efecte global: `font-mono` passa a ser Geist Mono a tot Clio. | `v3/21-ple-nou-clip.png` | `app/layout.tsx:12-22,42` | Corregit |
| 8 | Regle de la línia de temps pintat en un llenç amb la mono del sistema. Ara fa servir Geist Mono i es repinta en carregar les fonts. | `v3/10-editor.png` | `components/altaveu/editor/timeline/Timeline.tsx:1145,1166` | Corregit |
| 9 | Hover de la galeria a mòbil (bug conegut): la prova d'efecte i l'animació s'activaven amb el toc i quedaven enganxades, i tenyien les miniatures. Ara només s'activen amb ratolí o amb focus de teclat. | — | `components/altaveu/editor/galeria/Galeria.tsx:60-63,147`, `components/altaveu/editor/flux/GaleriaBiblioteca.tsx:290-301` | Corregit |
| 10 | Rectangle blanc en redimensionar el visor (bug conegut): no s'ha reproduït a 1920→1024→1280. Com a protecció, el quadre té fons negre, de manera que un llenç acabat de buidar no mostra el fons. | `v3/16-resize-1920.png` | `components/altaveu/editor/visor/Visor.tsx:437` | Verificat + protecció |
| 11 | Menú contextual del ple fora de pantalla (bug conegut): amb clic dret a la cantonada inferior dreta, el menú es gira (rect 1013-1273 × 581-889 a 1440×900). A mòbil és un full inferior. | `v3/20-ple-menu.png`, `v3/20-ple-menu-mobil.png` | `components/altaveu/rapid/TornContextMenu.tsx` (ja corregit) | Verificat |
| 12 | Nom tallat al modal mòbil (bug conegut): ara surt «Anna Roca Serra · Junts» sencer. | `v3/21-ple-nou-clip-mobil.png` | `components/altaveu/rapid/ClipRapidModal.tsx:502` | Verificat |
| 13 | Etiquetes del regle que se solapen (bug conegut): el regle v3 (llenç, mínim 64 px entre marques) ja no les solapa. | `v3/10-editor.png` | `components/altaveu/editor/timeline/util.ts:66` | Verificat |
| 14 | Pàgina pública de revisió: la franja de comentaris era més ampla que el vídeo; «Respon» i «Comença un tram» no arribaven a AA (#9AAABB); els camps no tenien focus propi; el títol llarg no es truncava (li faltava `min-w-0`); els marcadors no tenien `aria-label`. | `v3/30-revisio-publica.png`, `-mobil` | `app/share/altaveu/[token]/RevisioPublicaClient.tsx:111-126,145-175,227` | Corregit |
| 15 | Comentaris (inspector): la capçalera «Nom (extern) · 0:04,2 · exportació · data» es partia en tres línies. «Edita»/«Elimina» en `studio-mute` (2,6:1) no arribaven a AA. Etiqueta «a 0:00,0» → «Capçal 0:00,0» / «Tram …». | `v3/11-ed-comentaris.png` | `components/altaveu/editor/colaboracio/PanellComentaris.tsx:65,166-174,199,208` | Corregit |
| 16 | Marca: les columnes «format» i «fa X h» de les plantilles es desalineaven (la columna `auto` era buida a les de Clio). «fa 7 h» sortia en mono espaiat. | `v3/04-marca.png`, `-mobil` | `components/altaveu/marca/PantallaMarca.tsx:75,85,256,265` | Corregit |
| 17 | Inspector: les etiquetes de 84 px tallaven «Fosa de sorti…». Ara fan 96 px. | `v3/12-clip-06-Àudio.png` | `components/altaveu/editor/ui.tsx:214` | Corregit |

## Millores

| # | Problema | Captura | Fitxer:línia | Estat |
|---|---|---|---|---|
| 18 | Dos selectors «Tots» ambigus (pestanya d'estat i àmbit). Ara diuen «Tots els àmbits», com al Calendari. | `v3/01-projectes.png` | `components/altaveu/projectes/LlistaProjectes.tsx:102`, `components/altaveu/mitjans/BibliotecaMitjans.tsx:191` | Corregit |
| 19 | Filtres de Mitjans a mòbil: el tercer selector quedava sol en una línia. Ara omplen la fila. | `v3/02-mitjans-mobil.png` | `components/altaveu/mitjans/BibliotecaMitjans.tsx:176-190` | Corregit |
| 20 | Subpestanyes d'Altaveu a mòbil: «Ma(rca)» quedava tallada sense indicació. Ara hi ha un esvaïment a la dreta. | `v3/05-calendari-mobil.png` | `components/altaveu/AltaveuApp.tsx:136` | Corregit |
| 21 | Muntatge: «Insereix ,» i «Sobreescriu .» (la drecera semblava puntuació). Ara la tecla es mostra apagada i en mono, amb `aria-hidden`. | — | `components/altaveu/editor/muntatge/PestanyaMuntatge.tsx:93,96` | Corregit |
| 22 | Línies de subtítols: el text quedava tallat a la vora sense el·lipsi. | `v3/11-ed-16-Subtítols.png` | `components/altaveu/editor/inspector/PanellsProjecte.tsx:170` | Corregit |
| 23 | Calendari: els botons ‹ Avui › no tenien focus visible. | — | `components/altaveu/calendari/Calendari.tsx:118-126` | Corregit |
| 24 | Frases d'ajuda sota els controls del Muntatge («Sense marques de seqüència…», «A la línia de temps, l'eina…»), contràries a §2.1.3. Proposta: passar-les a `title`. | `v3/11-ed-muntatge` (scratchpad) | `components/altaveu/editor/muntatge/PestanyaMuntatge.tsx:103,125` | Pendent |
| 25 | `text-text-tertiary` (#9AAABB, 2,4:1 sobre blanc) es fa servir per a metadades a totes les llistes, i `studio-mute` també en alguns controls interactius. Cal decidir-ho per a tot el sistema (token). | totes | `tailwind.config.ts:18` | Pendent |
| 26 | Miniatures de la galeria en 9:16: cada tessel·la fa ~190 px d'alt i només se'n veuen 4. Proposta: 3 columnes en formats verticals (la graella de Biblioteca té navegació per teclat de 2 columnes, cal adaptar-la). | `v3/11-ed-07-Efectes.png` | `components/altaveu/editor/galeria/Galeria.tsx:108,174`, `flux/GaleriaBiblioteca.tsx:269` | Pendent |
| 27 | A la fitxa del ple, el reproductor enganxós tapa les primeres línies de la columna dreta («7%», «servidor MCP…»). Fora d'Altaveu. | `v3/20-ple-menu.png` | `components/municipi/plens/PleVisor.tsx` | Pendent |
| 28 | Si un *chunk* lazy de l'editor falla en carregar, tot l'editor cau a «Alguna cosa ha fallat». Fa falta un límit d'error per panell. És funcional: per a l'agent de bugs funcionals. | (scratchpad) | `components/altaveu/editor/*` (`dynamic`) | Pendent |

## Verificació

- `npx tsc --noEmit -p .`: sense errors (exit 0).
- `npx next lint --dir components/altaveu`: cap avís ni error.
- Processos aturats: servidor `next dev` (port 3140, mirall `/var/tmp/clio-visual-app`) i PostgreSQL (port 5511, `/var/tmp/clio-visual-pg`).
- Entorn inestable: el *cgroup* de memòria va matar el servidor diverses vegades (hi havia 3-4 `tsc` d'altres agents en paral·lel). Per això alguns panells esquerres surten encara carregant a les captures de l'editor. Les correccions d'aquests panells s'han verificat amb el codi i amb captures parcials.
