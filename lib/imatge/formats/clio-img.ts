/** Format natiu `.clio-img` (capes i tessel·les sense pèrdua). Exemple real del registre de formats. */
import { EXTENSIO_CLIO_IMG, MIME_CLIO_IMG, escriuClioImg, llegeixClioImg } from "../model/fitxer";
import type { FormatDef } from "../registre/tipus";

export const FORMAT_CLIO_IMG: FormatDef = {
  id: "clio-img",
  nom: "Document de Clio (.clio-img)",
  extensions: [EXTENSIO_CLIO_IMG],
  mimes: [MIME_CLIO_IMG],
  entorns: ["navegador", "servidor"],
  capes: true,
  // ZIP («PK\x03\x04») amb «mimetype» com a primera entrada (offset 30 = nom de l'entrada)
  detecta: (cap) => cap.length > 38 && cap[0] === 0x50 && cap[1] === 0x4b && String.fromCharCode(...Array.from(cap.subarray(30, 38))) === "mimetype",
  importa: async (bytes) => {
    const r = await llegeixClioImg(bytes);
    return { document: r.document, magatzem: r.magatzem, avisos: [] };
  },
  exporta: async (doc, magatzem) => ({ bytes: await escriuClioImg(doc, magatzem), mime: MIME_CLIO_IMG, extensio: EXTENSIO_CLIO_IMG }),
};
