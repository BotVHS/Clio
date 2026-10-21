# Especificació de disseny del mòdul Investigació

## Principis

- Llenguatge visual de l'Organigrama (vista «cercle»). Es reutilitzen els controls de
  `components/organigrama/editor/controls.tsx`:
  - `INPUT`, `BTN_PRIMARY`, `BTN_SECONDARY`, `ICON_BTN`;
  - `Menu`, `MenuItem`, `Modal`, `Section`, `Segmented`, `Toggle`, `Slider`.
- Rendiment amb 2.000 nodes:
  - nodes molt simples;
  - `onlyRenderVisibleElements`;
  - disposició calculada en un Web Worker;
  - estat de ressaltat en un magatzem extern (`components/investigacio/estat-graf.ts`), perquè
    passar el ratolí per sobre d'un node no torni a dibuixar tot el graf.

## Pantalles

**Índex `/investigacio`**
- Graella de targetes amb el nom, l'origen, «N nodes · M marques · fa X».
- Pastilla d'estat (Explorant… / Bloquejada) i barra animada mentre explora.
- Avís de privacitat.
- Botons «Llistes de referència», «Arxivades» i «Nova investigació».

**Nova investigació**
- Cercador de datoscif amb autocompletat: punt taronja per a empresa, blau per a persona.
- Controls segmentats: vigència, vinculació i profunditat (1, 2, 3, 4, 6, ∞).
- Control lliscant de màxim de nodes (50–5.000).
- Commutadors de fitxes i historials.

**Espai de treball `/investigacio/[id]`**
- Barra d'eines:
  - tornar i nom;
  - cerca (`/`) i filtres;
  - disposició de forces o radial, i ajustar a la pantalla;
  - panells: duplicats, anàlisi, llistes i fitxa;
  - exportar i paràmetres.
- Barra de progrés del rastreig (`aria-live`), amb Atura / Reprèn.
- Bàner ambre de bloqueig de datoscif, amb «Torna-ho a provar».
- Llenç amb punts de fons, minimapa, controls i llegenda.
- Panell lateral de 340 px (full superposat en mòbil).
- Menú contextual (clic dret) amb el mateix estil que el de l'Organigrama.

## Nodes

| Estat | Aspecte |
|---|---|
| Origen | Vermell `#dc2626`, icona de diana |
| Empresa | Ambre `#f59e0b`, icona d'edifici |
| Persona | Blau Clio `#0f4c81`, inicials |
| Robinson | Gris, icona d'ull tatxat |
| Inactiva o pendent de rastrejar | Fons blanc amb vora discontínua del color del tipus |
| Sospitós | Anell vermell |
| Contrincant | Anell indi |
| Seleccionat | Anell blau |
| Identitat fusionada | Insígnia «×N» amb les variants al tooltip |

Mida: radi `9 + 3,2·√grau`, màxim 30 px.

**Etiquetes segons el zoom**
- Zoom inferior a 0,45: només l'origen, els marcats i el 4 % de nodes amb més vincles.
- Entre 0,45 i 0,9: també els nodes amb grau ≥ 3.
- A partir de 0,9: totes.

## Vincles

- Línia recta entre les vores dels cercles, amb fletxa cap a l'empresa.
- Discontínua si el càrrec ha acabat.
- Gruix segons el pes del càrrec.
- Etiqueta del càrrec a partir de zoom 1,1, o en ressaltar el vincle.
- Camí més curt: blau, 3 px, animat (respecta `prefers-reduced-motion`).
