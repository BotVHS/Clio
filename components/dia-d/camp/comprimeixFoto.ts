"use client";

/**
 * App de camp — compressió de fotos al dispositiu abans d'encuar-les (cobertura dolenta):
 * JPEG, costat llarg ≤ 2000 px, objectiu ≤ 1 MB (A-funcional §7.5), sense metadades (el
 * canvas no copia l'EXIF ni la ubicació). Calcula el SHA-256 del fitxer resultant (el servidor
 * el compara amb el que rep: integritat de l'evidència) i fa una comprovació de qualitat
 * orientativa (foscor i nitidesa) per avisar abans d'enviar una acta il·legible.
 */

export interface FotoComprimida {
  blob: Blob;
  sha256: string;
  amplada: number;
  alcada: number;
  midaOriginal: number;
  qualitat: QualitatFoto;
  /** URL local per a la miniatura (cal revocar-la) */
  url: string;
  capturatAt: string;
}

export interface QualitatFoto {
  /** Lluminositat mitjana 0-255 */
  lluminositat: number;
  /** Variància del laplacià (nitidesa); valors baixos = borrosa */
  nitidesa: number;
  avisos: string[];
}

const COSTAT_MAXIM = 2000;
const OBJECTIU_BYTES = 1024 * 1024;

export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function carregaImatge(fitxer: Blob): Promise<{ font: CanvasImageSource; w: number; h: number; tanca: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // imageOrientation: respecta la rotació EXIF del mòbil
      const bmp = await createImageBitmap(fitxer, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { font: bmp, w: bmp.width, h: bmp.height, tanca: () => bmp.close() };
    } catch {
      /* cau al mètode <img> */
    }
  }
  const url = URL.createObjectURL(fitxer);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  return { font: img, w: img.naturalWidth, h: img.naturalHeight, tanca: () => URL.revokeObjectURL(url) };
}

function aBlob(canvas: HTMLCanvasElement, qualitat: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No s'ha pogut codificar la imatge"))), "image/jpeg", qualitat));
}

/** Lluminositat i nitidesa sobre una versió petita (≤ 320 px) de la imatge. */
export function analitzaQualitat(dades: Uint8ClampedArray, w: number, h: number): QualitatFoto {
  const gris = new Float32Array(w * h);
  let suma = 0;
  for (let i = 0, p = 0; i < dades.length; i += 4, p++) {
    const g = 0.299 * dades[i] + 0.587 * dades[i + 1] + 0.114 * dades[i + 2];
    gris[p] = g;
    suma += g;
  }
  const lluminositat = suma / (w * h || 1);
  let n = 0;
  let mitjana = 0;
  let m2 = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * gris[i] - gris[i - 1] - gris[i + 1] - gris[i - w] - gris[i + w];
      n++;
      const d = lap - mitjana;
      mitjana += d / n;
      m2 += d * (lap - mitjana);
    }
  }
  const nitidesa = n > 1 ? m2 / (n - 1) : 0;
  const avisos: string[] = [];
  if (lluminositat < 60) avisos.push("La foto és molt fosca. Busca més llum o activa el flaix.");
  else if (lluminositat > 235) avisos.push("La foto està cremada (massa llum o reflexos). Evita la llum directa.");
  if (nitidesa < 60) avisos.push("La foto sembla borrosa. Aguanta el mòbil quiet i torna-la a fer.");
  return { lluminositat: Math.round(lluminositat), nitidesa: Math.round(nitidesa), avisos };
}

export async function comprimeixFoto(fitxer: File | Blob): Promise<FotoComprimida> {
  const capturatAt = new Date().toISOString();
  const img = await carregaImatge(fitxer);
  try {
    const escala = Math.min(1, COSTAT_MAXIM / Math.max(img.w, img.h));
    const w = Math.max(1, Math.round(img.w * escala));
    const h = Math.max(1, Math.round(img.h * escala));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("El navegador no permet processar la imatge");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img.font, 0, 0, w, h);

    // Qualitat sobre una mostra petita
    const mw = Math.max(1, Math.round(Math.min(320, w)));
    const mh = Math.max(1, Math.round((h * mw) / w));
    const mostra = document.createElement("canvas");
    mostra.width = mw;
    mostra.height = mh;
    const mctx = mostra.getContext("2d");
    let qualitat: QualitatFoto = { lluminositat: 128, nitidesa: 999, avisos: [] };
    if (mctx) {
      mctx.drawImage(canvas, 0, 0, mw, mh);
      qualitat = analitzaQualitat(mctx.getImageData(0, 0, mw, mh).data, mw, mh);
    }

    let q = 0.82;
    let blob = await aBlob(canvas, q);
    while (blob.size > OBJECTIU_BYTES && q > 0.45) {
      q -= 0.1;
      blob = await aBlob(canvas, q);
    }
    // Mai s'envia l'original encara que sigui més petit: pot portar EXIF amb la ubicació
    const sha256 = await sha256Hex(blob);
    return { blob, sha256, amplada: w, alcada: h, midaOriginal: fitxer.size, qualitat, url: URL.createObjectURL(blob), capturatAt };
  } finally {
    img.tanca();
  }
}
