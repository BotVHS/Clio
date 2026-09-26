/**
 * Directori: agrupa les persones/entitats que apareixen als organigrames per
 * poder-les reutilitzar. Es prioritza el vincle amb un usuari de Clio
 * (`userId`); si no n'hi ha, s'agrupa per nom normalitzat (sense accents ni
 * majúscules) perquè "Míriam Soler" i "MIRIAM SOLER" es reconeguin com la
 * mateixa persona encara que el càrrec hagi canviat.
 */

import type { OrgNode, OrgNodeKind } from "./types";

export interface DirectoriEntry {
  key: string;
  nom: string;
  kind: Extract<OrgNodeKind, "persona" | "secretaria">;
  carrec?: string;
  email?: string;
  telefon?: string;
  fotoUrl?: string;
  territori?: string;
  userId?: string;
  /** Altres càrrecs amb què surt aquesta mateixa persona als organigrames */
  altresCarrecs: string[];
}

export function normName(s: string): string {
  return s.trim().toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
}

export function buildDirectory(docs: { nodes?: OrgNode[] }[], limit = 500): DirectoriEntry[] {
  const byKey = new Map<string, DirectoriEntry>();
  for (const doc of docs) {
    for (const n of doc.nodes ?? []) {
      if (n.type !== "persona" && n.type !== "secretaria") continue;
      const nom = n.data?.nom?.trim();
      if (!nom || (n.type === "persona" && n.data.estat === "VACANT")) continue;
      const key = n.data.userId ? `u:${n.data.userId}` : `n:${n.type}:${normName(nom)}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          key, nom, kind: n.type, carrec: n.data.carrec, email: n.data.email, telefon: n.data.telefon,
          fotoUrl: n.data.fotoUrl, territori: n.data.territori, userId: n.data.userId, altresCarrecs: [],
        });
      } else if (n.data.carrec && n.data.carrec !== existing.carrec && !existing.altresCarrecs.includes(n.data.carrec)) {
        existing.altresCarrecs.push(n.data.carrec);
        // Completa dades que faltaven a la primera aparició
        existing.email ??= n.data.email;
        existing.telefon ??= n.data.telefon;
        existing.fotoUrl ??= n.data.fotoUrl;
      }
      if (byKey.size >= limit) return Array.from(byKey.values()).sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
}
