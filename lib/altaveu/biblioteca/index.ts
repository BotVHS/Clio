/**
 * Altaveu v3 — entrades de la biblioteca pròpia de transicions i efectes
 * (tipus i registre: lib/altaveu/cataleg/biblioteca.ts). Propietari: P6.
 * Cada entrada és un fitxer d'aquesta carpeta; aquí només es llisten.
 * NOMÉS pot importar TIPUS i dades (sense cicles amb el catàleg).
 */

import type { EntradaBiblioteca } from "../cataleg/biblioteca";
import { EFECTES_GLFX } from "./efectes-glfx";
import { fosLinealExemple } from "./fos-lineal-exemple";
import { GL_TRANSITIONS } from "./gl-transitions";

export const ENTRADES_BIBLIOTECA: EntradaBiblioteca[] = [fosLinealExemple, ...GL_TRANSITIONS, ...EFECTES_GLFX];
