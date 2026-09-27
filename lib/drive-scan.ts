/**
 * Constants i helpers purs de l'escàner de documents (compartits per
 * app/api/drive/scan i components/drive/DriveScanner).
 */

export const SCAN_MAX_IMAGES = 20;
export const SCAN_MAX_IMAGE_BYTES = 15 * 1024 * 1024;
/** Costat llarg màxim amb què el client redimensiona cada foto abans de pujar-la */
export const SCAN_CLIENT_MAX_SIDE = 2480;

/** Detecta JPEG, PNG o WebP pels bytes màgics (no ens fiem del mimetype ni del nom) */
export function isScanImageMagic(buf: Uint8Array): boolean {
  if (buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true; // JPEG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true; // PNG
  const riff = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
  const webp = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
  return riff === "RIFF" && webp === "WEBP";
}

/** Llista de girs (graus múltiples de 90) per imatge; valors invàlids → 0 */
export function parseRotations(raw: string | null | undefined, count: number): number[] {
  let arr: unknown = [];
  try { arr = raw ? JSON.parse(raw) : []; } catch { arr = []; }
  const list = Array.isArray(arr) ? arr : [];
  return Array.from({ length: count }, (_, i) => {
    const n = Number(list[i]);
    if (!Number.isFinite(n) || n % 90 !== 0) return 0;
    return ((n % 360) + 360) % 360;
  });
}
