/**
 * Plantilla política «Cita» (F4.12/F4.13): targeta amb una cita, l'autor i el
 * càrrec, sobre el color primari de la marca i amb el logo. Exemple real del
 * registre de plantilles. Les capes de marca (fons i logo) queden bloquejades.
 */
import { colorDeHex } from "../model/base";
import { documentNou, estilCaracterDefecte, estilParagrafDefecte, propsComunes, textSenzill, transformacioA } from "../model/consultes";
import type { Capa, DocumentImatge } from "../model/document";
import { colorMarca } from "../marca";
import type { PlantillaImatgeDef } from "../registre/tipus";

const MIDES = [
  { id: "quadrat", nom: "Quadrat 1080 × 1080", amplada: 1080, alcada: 1080 },
  { id: "vertical", nom: "Vertical 1080 × 1350", amplada: 1080, alcada: 1350 },
  { id: "historia", nom: "Història 1080 × 1920", amplada: 1080, alcada: 1920 },
];

export const PLANTILLA_CITA: PlantillaImatgeDef = {
  id: "cita",
  nom: "Cita",
  categoria: "cita",
  descripcio: "Cita destacada amb autor i càrrec",
  mides: MIDES,
  camps: [
    { id: "cita", nom: "Cita", tipus: "text-llarg", obligatori: true, max: 280, exemple: "Cal un govern que escolti els veïns." },
    { id: "autor", nom: "Autor", tipus: "text", obligatori: true, max: 80, exemple: "Nom Cognom" },
    { id: "carrec", nom: "Càrrec", tipus: "text", max: 120, exemple: "Portaveu municipal" },
  ],
  bloquejada: true,
  crea: ({ marca, valors, mida }) => {
    const m = MIDES.find((x) => x.id === mida) ?? MIDES[0];
    const fons = colorDeHex(colorMarca(marca, "primari"));
    const text = colorDeHex(colorMarca(marca, "fons"));
    const doc: DocumentImatge = documentNou({ amplada: m.amplada, alcada: m.alcada, fons: null });
    const marge = Math.round(m.amplada * 0.08);
    const capes: Capa[] = [];
    capes.push({ ...propsComunes("Fons", "fons"), tipus: "farciment", pintura: { tipus: "color", color: fons }, bloquejos: { transparencia: false, pixels: false, posicio: true, artboard: false, tot: false, marca: true } });
    const familiaT = marca?.tipografies.titols?.familia ?? marca?.fontTitols ?? "Inter";
    const familiaX = marca?.tipografies.text?.familia ?? marca?.fontText ?? "Inter";
    const estilCita = { ...estilCaracterDefecte(text, Math.round(m.amplada * 0.06), familiaT), font: { familia: familiaT, pes: 700, cursiva: false } };
    capes.push({
      ...propsComunes("Cita", "cita"),
      tipus: "text",
      text: textSenzill(`«${valors.cita ?? ""}»`, estilCita, estilParagrafDefecte("esquerra"), { x: 0, y: 0, w: m.amplada - 2 * marge, h: m.alcada * 0.55 }),
      transformacio: transformacioA(marge, Math.round(m.alcada * 0.18)),
      ext: { "f4.t12.camp": "cita" },
    });
    const autor = [valors.autor ?? "", valors.carrec ?? ""].filter(Boolean).join("\n");
    capes.push({
      ...propsComunes("Autor", "autor"),
      tipus: "text",
      text: textSenzill(autor, estilCaracterDefecte(text, Math.round(m.amplada * 0.032), familiaX)),
      transformacio: transformacioA(marge, Math.round(m.alcada * 0.8)),
      ext: { "f4.t12.camp": "autor" },
    });
    if (marca?.logoRecursId) {
      const costat = Math.round(m.amplada * 0.14);
      capes.push({
        ...propsComunes("Logo", "logo"),
        tipus: "recurs",
        recursId: marca.logoRecursId,
        fitxerRevisio: 0,
        contingut: { w: costat, h: costat },
        transformacio: transformacioA(m.amplada - marge - costat, m.alcada - marge - costat),
        bloquejos: { transparencia: false, pixels: true, posicio: true, artboard: false, tot: false, marca: true },
      });
    }
    for (const c of capes) doc.capes[c.id] = c;
    doc.arrel = capes.map((c) => c.id);
    doc.metadades = {
      ...doc.metadades,
      marcaId: marca?.id ?? null,
      plantillaId: "cita",
      camps: { ...valors },
      procedencia: { origen: "plantilla", ref: "cita", recursos: marca?.logoRecursId ? [{ id: marca.logoRecursId }] : [], registre: [] },
    };
    return doc;
  },
};
