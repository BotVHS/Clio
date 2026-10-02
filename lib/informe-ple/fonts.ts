/**
 * Informe PDF — fonts locals (public/fonts/informe, subset latin).
 *   Serif: Source Serif 4 (titulars, cos de text, cites)
 *   Sans:  IBM Plex Sans (etiquetes, dades, marques de temps)
 */

import path from "path";
import { Font } from "@react-pdf/renderer";

const DIR = path.join(process.cwd(), "public/fonts/informe");
const f = (nom: string) => path.join(DIR, nom);

let registrades = false;

export function registraFonts() {
  if (registrades) return;
  registrades = true;
  Font.register({
    family: "Serif",
    fonts: [
      { src: f("source-serif-4-latin-300-normal.ttf"), fontWeight: 300 },
      { src: f("source-serif-4-latin-400-normal.ttf"), fontWeight: 400 },
      { src: f("source-serif-4-latin-400-italic.ttf"), fontWeight: 400, fontStyle: "italic" },
      { src: f("source-serif-4-latin-600-normal.ttf"), fontWeight: 600 },
      { src: f("source-serif-4-latin-600-italic.ttf"), fontWeight: 600, fontStyle: "italic" },
      { src: f("source-serif-4-latin-700-normal.ttf"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: "Sans",
    fonts: [
      { src: f("ibm-plex-sans-latin-400-normal.ttf"), fontWeight: 400 },
      { src: f("ibm-plex-sans-latin-400-italic.ttf"), fontWeight: 400, fontStyle: "italic" },
      { src: f("ibm-plex-sans-latin-500-normal.ttf"), fontWeight: 500 },
      { src: f("ibm-plex-sans-latin-600-normal.ttf"), fontWeight: 600 },
    ],
  });
  // Sense partició de paraules (l'algorisme per defecte és per a l'anglès)
  Font.registerHyphenationCallback((w) => [w]);
}
