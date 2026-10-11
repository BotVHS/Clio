/**
 * Altaveu v3 — entrades de la biblioteca pròpia de transicions i efectes
 * (tipus i registre: lib/altaveu/cataleg/biblioteca.ts). Propietari: P6.
 * Cada entrada és un fitxer d'aquesta carpeta; aquí només es llisten.
 * NOMÉS pot importar TIPUS (sense cicles amb el catàleg).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";
import { fosLinealExemple } from "./fos-lineal-exemple";

export const ENTRADES_BIBLIOTECA: EntradaBiblioteca[] = [fosLinealExemple];
