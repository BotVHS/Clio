/**
 * Capa «forma» (E6) a la previsualització: el pintor compartit
 * (lib/altaveu/capes/pintura/forma.ts), el mateix que fa servir el render per
 * a les formes noves i el traç animat. El rectangle i l'el·lipse estàtics es
 * renderitzen amb geq (render/registre/clips/forma.ts) amb el mateix resultat.
 */

import { previewDePintor } from "./comu";

export const formaPreview = previewDePintor("forma");
