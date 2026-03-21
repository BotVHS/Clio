/**
 * Shared types and functions for parliament data.
 * Extracted from the API route so they can be imported
 * from server-side lib files without Next.js route restrictions.
 */

import { prisma } from "@/lib/prisma";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ParlamentPersonId = string;

export interface ParlamentPerson {
  id: string;
  nom: string;
  codiPersona: string;
  nomCerca: string;
  actiu: boolean;
}

export interface ParlamentIntervencio {
  expedient: string;
  expedientUrl?: string;
  descripcio: string;
  organ: string;
  data: string; // "DD/MM/YYYY"
  intervinent: string;
  actuacio: string;
  dspc: string;
  dspcNum?: number;
  dspcStartPage?: number;
  dspcEndPage?: number;
  pdfUrl?: string;
  pdfDocId?: string;
  pdfType?: "committee" | "plenary";
}

export interface ParlamentSearchResult {
  personId: ParlamentPersonId;
  items: ParlamentIntervencio[];
  total: number;
  fetchedAt: string;
}

// ─── DB helpers ───────────────────────────────────────────────────────────────

export async function getParlamentPersons(): Promise<ParlamentPerson[]> {
  return prisma.parlamentPerson.findMany({ orderBy: { createdAt: "asc" } });
}
