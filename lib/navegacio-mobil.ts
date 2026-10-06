/**
 * Navegació mòbil: helpers purs (sense React) per a la barra inferior.
 *
 * Els usuaris amb accés a tot (ADMIN i MASTER) tenen massa mòduls per a una
 * barra inferior: reben la versió reduïda (Inici + 3 fixats + «Més»).
 */

/**
 * Indica si l'usuari ha de veure la barra inferior reduïda.
 * Es compara com a cadena perquè «MASTER» funcioni encara que l'enum de
 * Prisma no l'inclogui (és un superconjunt d'ADMIN).
 */
export function usaMenuMobilReduit(role: string | null | undefined): boolean {
  return role === "ADMIN" || role === "MASTER";
}

/** Nombre màxim de mòduls fixats entre «Inici» i «Més». */
export const MAX_FIXATS = 3;

/** Clau de localStorage per als mòduls fixats (llista d'href). */
export const CLAU_FIXATS = "clio:nav-mobil:fixats:v1";

/** Fixats per defecte (si l'usuari hi té accés). */
export const FIXATS_PER_DEFECTE = ["/intervencions", "/parlament", "/municipi"];

/** Coincidència de ruta amb límit de segment: "/cerca" no casa amb "/cerca-universal". */
function casaRuta(pathname: string, prefix: string): boolean {
  if (prefix === "/") return pathname === "/";
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

/**
 * Retorna l'href de l'element actiu: el que té el prefix coincident més llarg
 * (així "/xarxes-socials/premsa" activa Premsa i no Xarxes Socials).
 */
export function hrefActiu(
  pathname: string,
  items: ReadonlyArray<{ href: string; prefixos?: readonly string[] }>
): string | null {
  let millor: string | null = null;
  let llarg = -1;
  for (const it of items) {
    for (const p of [it.href, ...(it.prefixos ?? [])]) {
      if (casaRuta(pathname, p) && p.length > llarg) {
        millor = it.href;
        llarg = p.length;
      }
    }
  }
  return millor;
}

/** Llegeix els fixats de localStorage (tolerant a errors i dades corruptes). */
export function llegirFixats(): string[] | null {
  try {
    const raw = window.localStorage.getItem(CLAU_FIXATS);
    if (!raw) return null;
    const val: unknown = JSON.parse(raw);
    if (!Array.isArray(val)) return null;
    return val.filter((v): v is string => typeof v === "string").slice(0, MAX_FIXATS);
  } catch {
    return null;
  }
}

export function desarFixats(hrefs: string[]): void {
  try {
    window.localStorage.setItem(CLAU_FIXATS, JSON.stringify(hrefs.slice(0, MAX_FIXATS)));
  } catch {
    // Mode privat o quota plena: els fixats només duren la sessió
  }
}

export function esborrarFixats(): void {
  try {
    window.localStorage.removeItem(CLAU_FIXATS);
  } catch {
    // ignorat
  }
}
