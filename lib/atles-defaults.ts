/**
 * Atles — valors per defecte (prisma/data/atles-defaults.json) com a catàleg tipat.
 *
 * La font de veritat en producció és la BD (catàlegs editables sembrats per
 * scripts/seed-atles.js). Aquest mòdul serveix per als tests, per validar el fitxer i
 * com a reserva si la BD encara no s'ha sembrat. Els ids són "def:<clau>".
 */

import defaults from "@/prisma/data/atles-defaults.json";
import type { Cataleg, CriteriEstat, NivellOrganic, CategoriaCarrec, Severitat } from "./atles-model";

interface DefaultsJson {
  versio: number;
  tipusOrgan: Array<Record<string, unknown> & { clau: string; nom: string; nivell: string }>;
  tipusCarrec: Array<Record<string, unknown> & { clau: string; nom: string; categoria: string }>;
  quadreMinim: Array<{ tipusOrgan: string; tipusCarrec: string; obligatori: boolean; minim: number; maxim?: number; ordre: number }>;
  estatsImplantacio: Array<{ clau: string; nom: string; ordre: number; color: string; presencia: boolean; criteris: CriteriEstat[]; descripcio?: string }>;
  estatsCandidatura: Array<{ clau: string; nom: string; ordre: number; color: string; fase: string; transicions: string[]; terminiDies?: number }>;
  reglesAlerta: Array<{ clau: string; nom: string; severitat: string; activa: boolean; notificar: boolean; parametres: Record<string, unknown>; refEstatuts?: string }>;
  parametres: Array<{ clau: string; valor: unknown; descripcio?: string }>;
  eleccions: Array<{ clau: string; tipus: string; nom: string; data: string; activa: boolean }>;
}

export const ATLES_DEFAULTS = defaults as unknown as DefaultsJson;

const n = (v: unknown): number | null => (typeof v === "number" ? v : null);

export function catalegPerDefecte(): Cataleg {
  const D = ATLES_DEFAULTS;
  return {
    estats: D.estatsImplantacio.map((e) => ({ id: `def:${e.clau}`, clau: e.clau, nom: e.nom, descripcio: e.descripcio ?? null, ordre: e.ordre, color: e.color, criteris: e.criteris, presencia: e.presencia, actiu: true })),
    estatsCandidatura: D.estatsCandidatura.map((e) => ({ id: `def:${e.clau}`, clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, fase: e.fase, transicions: e.transicions, terminiDies: e.terminiDies ?? null, actiu: true })),
    tipusOrgan: D.tipusOrgan.map((t) => ({
      id: `def:${t.clau}`,
      clau: t.clau,
      nom: t.nom,
      nivell: t.nivell as NivellOrganic,
      minMembres: n(t.minMembres),
      maxMembres: n(t.maxMembres),
      membresImparell: t.membresImparell === true,
      mandatMesos: n(t.mandatMesos),
      maxMandats: n(t.maxMandats),
      reunioCadaDies: n(t.reunioCadaDies),
      constitueixAgrupacio: t.constitueixAgrupacio === true,
      minAfiliats: n(t.minAfiliats),
      actiu: true,
    })),
    tipusCarrec: D.tipusCarrec.map((t) => ({
      id: `def:${t.clau}`,
      clau: t.clau,
      nom: t.nom,
      categoria: t.categoria as CategoriaCarrec,
      nivells: (Array.isArray(t.nivells) ? t.nivells : []) as NivellOrganic[],
      electe: t.electe === true,
      public: t.public === true,
      multiple: t.multiple === true,
      actiu: true,
    })),
    quadre: D.quadreMinim.map((q) => ({ tipusOrganId: `def:${q.tipusOrgan}`, tipusCarrecId: `def:${q.tipusCarrec}`, obligatori: q.obligatori, minim: q.minim, maxim: q.maxim ?? null, ordre: q.ordre, actiu: true })),
    regles: D.reglesAlerta.map((r) => ({ clau: r.clau, nom: r.nom, severitat: r.severitat as Severitat, activa: r.activa, notificar: r.notificar, parametres: r.parametres, refEstatuts: r.refEstatuts ?? null })),
  };
}
