/**
 * Altaveu v3 (P5, E1/E7) — PRESETS DE TEXT RIC per a la galeria: degradat,
 * contorns múltiples, ombra difuminada, animacions per lletra/paraula, text en
 * arc i text amb màscara de vídeo. Pur.
 */

import { ESTIL_GANXO, type FormatClip } from "../base";
import { nouClipText, type ClipText } from "../edicio";

export interface PresetTextRic {
  id: string;
  nom: string;
  /** necessita un recurs de vídeo o imatge (text amb màscara) */
  ambRecurs?: boolean;
  crea: (inici: number, format: FormatClip, recursId?: string | null, entrada?: number) => ClipText;
}

const base = (text: string, inici: number, format: FormatClip, extra: Partial<ClipText> = {}): ClipText =>
  nouClipText(text, inici, 3, format, {
    funcio: "titol",
    estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", font: "archivo-black", mida: 96, contorn: 0, ombra: 0 },
    transform: { x: 0.5, y: 0.3, escala: 1, rotacio: 0, opacitat: 1 },
    animEntrada: null,
    ...extra,
  });

export const PRESETS_TEXT_RIC: PresetTextRic[] = [
  { id: "degradat", nom: "Degradat", crea: (t, f) => ({ ...base("Degradat", t, f), estilRic: { degradat: { colors: ["#FACC15", "#E5484D"], angle: 0 } } }) },
  {
    id: "doble-contorn",
    nom: "Doble contorn",
    crea: (t, f) => ({ ...base("Contorn", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FACC15", font: "archivo-black", mida: 96, contorn: 0, ombra: 0 } }), estilRic: { contorns: [{ color: "#141414", gruix: 6 }, { color: "#FFFFFF", gruix: 12 }] } }),
  },
  { id: "ombra", nom: "Ombra suau", crea: (t, f) => ({ ...base("Ombra", t, f), estilRic: { ombres: [{ color: "#000000", dx: 0, dy: 8, difuminat: 18, opacitat: 0.7 }] } }) },
  {
    id: "dos-colors",
    nom: "Dos colors",
    crea: (t, f) => ({ ...base("Dues paraules", t, f), trams: [{ inici: 0, fi: 4, estil: { color: "#FACC15" } }], estilRic: { contorns: [{ color: "#000000", gruix: 6 }] } }),
  },
  { id: "onada", nom: "Onada", crea: (t, f) => ({ ...base("Lletra a lletra", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", font: "montserrat", mida: 80, contorn: 5, colorContorn: "#000000", ombra: 0 } }), animLletra: { id: "onada", unitat: "lletra", retard: 0.04, durada: 0.45 } }) },
  { id: "paraules", nom: "Paraula a paraula", crea: (t, f) => ({ ...base("Paraula a paraula", t, f, { estil: { ...ESTIL_GANXO, mida: 72 } }), animLletra: { id: "pop-lletra", unitat: "paraula", retard: 0.18, durada: 0.35 } }) },
  { id: "maquina", nom: "Màquina", crea: (t, f) => ({ ...base("Màquina d'escriure", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", font: "atkinson", mida: 64, contorn: 0, ombra: 3 } }), animLletra: { id: "maquina", unitat: "lletra", retard: 0.05, durada: 0.05 } }) },
  { id: "arc", nom: "En arc", crea: (t, f) => ({ ...base("Text en arc", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", font: "montserrat", mida: 72, contorn: 5, colorContorn: "#000000", ombra: 0 } }), cami: { tipus: "arc", corba: 0.5 } }) },
  { id: "ona", nom: "En ona", crea: (t, f) => ({ ...base("Text en ona", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#4C8BD9", font: "archivo-black", mida: 80, contorn: 0, ombra: 0 } }), cami: { tipus: "ona", corba: 0.6 } }) },
  {
    id: "video",
    nom: "Vídeo dins",
    ambRecurs: true,
    crea: (t, f, recursId, entrada = 0) => ({ ...base("VÍDEO", t, f, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", font: "archivo-black", mida: 200, contorn: 0, ombra: 0, majuscules: true } }), farcimentRecurs: recursId ? { recursId, entrada } : null }),
  },
];
