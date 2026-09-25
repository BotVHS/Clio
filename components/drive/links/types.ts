/** Element retornat per GET /api/drive/shares */
export interface ShareItem {
  id: string;
  node: { id: string; nom: string; tipus: "FITXER" | "CARPETA"; eliminat: boolean };
  owner: { id: string; nom: string } | null;
  tipus: "PUBLIC" | "USER" | "GRUP";
  /** NOMES_PUJADA: sol·licitud de fitxers (enllaç PUBLIC que només permet pujar) */
  permis: "LECTURA" | "ESCRIPTURA" | "NOMES_PUJADA";
  expiresAt: string | null;
  createdAt: string;
  expired: boolean;
  target: { tipus: "USER" | "GRUP"; id: string; nom: string } | null;
  url: string | null;
}

export const TIPUS_LABEL: Record<ShareItem["tipus"], string> = {
  PUBLIC: "Enllaç públic",
  USER: "Usuari",
  GRUP: "Grup",
};

export const PERMIS_LABEL: Record<ShareItem["permis"], string> = {
  LECTURA: "Lectura",
  ESCRIPTURA: "Escriptura",
  NOMES_PUJADA: "Només pujada",
};

/** Permís que es mostra: els enllaços públics són de lectura, llevat de les sol·licituds de fitxers */
export function permisLabel(s: Pick<ShareItem, "tipus" | "permis">): string {
  if (s.permis === "NOMES_PUJADA") return PERMIS_LABEL.NOMES_PUJADA;
  return s.tipus === "PUBLIC" ? "Lectura" : PERMIS_LABEL[s.permis];
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ca", { day: "2-digit", month: "short", year: "numeric" });
}

/** Copia text al porta-retalls amb fallback per a contextos no segurs (HTTP) */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* prova el fallback */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}
