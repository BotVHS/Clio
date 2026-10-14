# Altaveu Imatge — editor d'imatges professional (pla per fases)

Editor d'imatges complet, tipus Photoshop, dins de la secció global **Altaveu** de
Clio (al costat de l'editor de vídeo), amb eines específiques per a **Aliança**.
Comparteix amb el vídeo: biblioteca de mitjans, marques, permisos i antifiltració
entre municipis, aprovacions, comentaris, MCP i Drive. Una imatge (o un document
amb capes) es pot fer servir com a clip a l'editor de vídeo.

## Restriccions (les mateixes que l'editor de vídeo)
- Res de pagament, res d'IA de pagament ni models d'IA: algorismes clàssics
  (p. ex. PatchMatch per a l'emplenat segons el contingut, vores/gradients per a
  la selecció ràpida).
- Processament al navegador (WebGL2, WebAssembly, Web Workers, OffscreenCanvas;
  WebGPU opcional amb reserva) o a la CPU del servidor. Sense GPU dedicada al
  servidor; ha d'anar fluid amb gràfiques integrades i a mòbil.
- Català a tota la interfície; direcció visual de `docs/altaveu/revisio-ui.md`.

## Arquitectura (la fixa la Fase 0)
Contracte compartit + **registres**: cada eina, filtre, ajust, mode de fusió,
panell i ordre és un fitxer propi registrat al seu paquet, perquè ~20 agents
treballin en paral·lel sense tocar els mateixos fitxers. Arrels previstes:
`lib/imatge/**` (model, document, operacions pures, render CPU),
`components/imatge/**` (editor, motor WebGL2, panells, eines),
`app/(app)/altaveu/imatge/**` i `app/api/altaveu/imatge/**`.

---

## Fase 0 · Fonaments (seqüencial, 2-3 agents)
- 0.1 Arquitectura i contracte: model de document (capes, grups, màscares,
  objectes intel·ligents, capes d'ajust, canals, camins, guies, artboards),
  format `.clio-img` (JSON + bitmaps per tessel·les), Prisma i API, registres.
- 0.2 Motor base: composició per tessel·les amb WebGL2, espai de color (sRGB,
  Display P3; 8/16 bits), viewport (zoom/panoràmica), historial per diferències.
- 0.3 Revisió del contracte, fixtures (documents grans) i tests de rendiment de
  referència.

## Fase 1 · Nucli de l'editor (20 agents)
1. UI d'escriptori (barres, panells acoblables, espais de treball)
2. UI de mòbil i tauleta (gestos, llapis amb pressió)
3. Panell de capes (grups, opacitat, bloquejos, enllaços, etiquetes, cerca)
4. 27 modes de fusió (GLSL + CPU)
5. Màscares de capa i vectorials, màscares de retall
6. Capes d'ajust i de farciment (color, degradat, patró)
7. Historial (panell, instantànies, desfer per gest)
8. Transformació lliure (escala, rotació, inclinació, distorsió, perspectiva, deformació)
9. Escala segons el contingut (seam carving)
10. Llenç (mida d'imatge i de llenç, rotació, retall, enderrocament, artboards)
11. Regles, guies, quadrícula, guies intel·ligents, imantació
12. Objectes intel·ligents (incrustats/enllaçats) i filtres intel·ligents
13. Canals i canals alfa
14. Obrir/importar (PNG, JPEG, WebP, AVIF, HEIC si hi ha suport, SVG, PDF, PSD amb capes)
15. Exportar (PNG, JPEG, WebP, AVIF, SVG, PDF, PSD bàsic; per a web; per lots; mides de xarxa)
16. Desat automàtic, versions, esborranys locals (IndexedDB), conflictes
17. Integració amb Altaveu (mitjans, projectes, marca, aprovació, comentaris, Drive)
18. API i servidor (emmagatzematge per tessel·les, miniatures, render CPU)
19. Paleta d'ordres, dreceres personalitzables (compatibles amb Photoshop), menús
20. Accessibilitat i català

## Fase 2 · Selecció i pintura (20 agents)
1. Marc rectangular/el·líptic, fila/columna única
2. Llaç, llaç poligonal, llaç magnètic
3. Vareta màgica i selecció ràpida (per vores)
4. Gamma de colors i selecció per to
5. Seleccionar i màscara (refinar vores, cabell, radi)
6. Màscara ràpida i operacions de selecció
7. Motor de pinzells (dinàmiques, pressió, inclinació, dispersió, textura, doble pinzell)
8. Biblioteca de pinzells (100+ predefinits, importació .abr bàsica)
9. Llapis, esborrador, esborrador de fons, esborrador màgic
10. Pinzell mesclador i dits
11. Galleda i degradats amb editor
12. Tampó de clonar, tampó de motiu, origen de clonatge
13. Pinzell corrector, corrector puntual, pegat
14. Emplenat segons el contingut (PatchMatch)
15. Ulls vermells, sobreexposar, cremar, esponja
16. Desenfocar, enfocar, dits locals
17. Pinzell d'història i d'història artístic
18. Comptagotes, mostrejador, regle, nota, comptador
19. Selector de color, mostres, biblioteques i harmonies
20. Simetria i pintura en perspectiva

## Fase 3 · Ajustos, filtres i color (20 agents)
1. Nivells, corbes, exposició
2. Brillantor/contrast, vibració, to/saturació, balanç de color
3. Blanc i negre, filtre fotogràfic, mesclador de canals, cerca de color (LUT)
4. Invertir, posteritzar, llindar, mapa de degradat, correcció selectiva
5. Ombres/llums, HDR tonificat, igualar i substituir color
6. «Camera Raw» lleuger
7. Desenfocaments (gaussià, moviment, radial, lent, superfície, camp, diafragma, canvi d'inclinació)
8. Enfocament (màscara d'enfocament, enfocament intel·ligent)
9. Soroll (afegir, reduir, pols i ratllades, mediana)
10. Distorsió (ondulació, esfera, remolí, polars, ona)
11. Licuar
12. Estilitzar
13. Píxel, renderitzat i textura
14. Galeria de filtres artístics
15. Correcció de lent
16. Perspectiva de punts de fuga
17. Gestió del color (ICC, prova, avís de gamma, CMYK)
18. 16 bits i HDR
19. Accions, automatització i processament per lots
20. Biblioteca de filtres GLSL de llicència lliure

## Fase 4 · Text, vectors, disseny i Aliança (20 agents)
1. Text de punt i paràgraf, OpenType
2. Text en camí, deformat, vertical
3. Estils de caràcter/paràgraf, correcció ortogràfica en català
4. Ploma, forma lliure, curvatura, selecció de camins
5. Formes i formes personalitzades
6. Booleans, traç, alinear i distribuir
7. Estils de capa (ombres, resplendors, bisellat, traç, superposicions, satí)
8. Biblioteca d'estils
9. Patrons i textures
10. Plantilles de xarxes socials i artboards múltiples
11. Kit de marca d'Aliança (logo, colors, tipografies, plantilles bloquejades, normes)
12. Plantilles polítiques d'Aliança (cartells, cites, votacions, comparatives, denúncies, actes)
13. Targetes de cita des de plens i Parlament
14. Gràfics de dades editables (votacions, pressupostos, enquestes)
15. Creació per lots amb dades (CSV → N cartells)
16. Mockups (pancartes, xarxes, cartells, tríptics)
17. Icones, il·lustracions i fotos de recurs (Pexels/Pixabay)
18. Gestió de fonts
19. Avisos de comunicació (mida de text, zona segura, contrast AA)
20. Procedència, manifest i marca d'aigua invisible opcional

## Fase 5 · Col·laboració, flux i plataforma (20 agents)
Comentaris, aprovació i revisió pública, edició simultània o bloqueig, biblioteques
d'equip, calendari, MCP, integració amb vídeo, Drive, Premsa/plens/Parlament,
permisos i quotes, auditoria, mode sense connexió (PWA), importació de
Canva/Figma/SVG, impressió (PDF/X, sang, marques de tall, CMYK), comparació de
versions, cerca, incorporació, administració, còpies de seguretat, documentació.

## Fase 6 · Optimització per al navegador (20 agents)
Banc de proves i pressupostos, tessel·les amb LOD, workers i OffscreenCanvas,
WASM+SIMD, memòria GPU, memòria CPU (compressió i paginació a IndexedDB), historial
eficient, pinzell a 120 Hz, shaders, qualitat adaptativa, bundle, arrencada < 1 s,
fitxers grans, codificadors WASM (MozJPEG, OxiPNG, AVIF), WebGPU opcional, bateria,
xarxa, CI de rendiment, Safari/iOS, informe.

## Fase 7 · Revisió i qualitat (20 agents)
Bugs funcionals (5), visuals i UX (4), seguretat (4), paritat navegador/servidor i
regressió visual (2), compatibilitat de navegadors (2), errors globals (1),
captures (1), correcció final (1).
