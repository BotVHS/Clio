"use client";

/**
 * Actius de color de l'usuari (B4 LUTs, B10 predefinits): llista amb memòria
 * cau al client i pujada. API: /api/altaveu/actius (lib/altaveu/api-v3.ts).
 */

import { useCallback, useEffect, useState } from "react";
import type { ActiuResum, TipusActiu } from "@/lib/altaveu/api";

const cau = new Map<TipusActiu, ActiuResum[]>();
const subs = new Set<() => void>();

async function carrega(tipus: TipusActiu): Promise<void> {
  const r = await fetch(`/api/altaveu/actius?tipus=${tipus}`).catch(() => null);
  if (!r?.ok) return;
  const j = (await r.json().catch(() => null)) as { actius?: ActiuResum[] } | null;
  cau.set(tipus, j?.actius ?? []);
  subs.forEach((f) => f());
}

export function useActius(tipus: TipusActiu): { actius: ActiuResum[]; recarrega: () => void; carregat: boolean } {
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((n) => n + 1);
    subs.add(f);
    if (!cau.has(tipus)) void carrega(tipus);
    return () => {
      subs.delete(f);
    };
  }, [tipus]);
  const recarrega = useCallback(() => void carrega(tipus), [tipus]);
  return { actius: cau.get(tipus) ?? [], recarrega, carregat: cau.has(tipus) };
}

/** Puja un .cube; retorna l'actiu o un missatge d'error */
export async function pujaLut(fitxer: File): Promise<{ actiu: ActiuResum } | { error: string }> {
  const fd = new FormData();
  fd.set("tipus", "LUT");
  fd.set("nom", fitxer.name.replace(/\.cube$/i, "").slice(0, 120) || "LUT");
  fd.set("fitxer", fitxer);
  const r = await fetch("/api/altaveu/actius", { method: "POST", body: fd }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { actiu?: ActiuResum; error?: string; message?: string } | null;
  if (!r?.ok || !j?.actiu) return { error: j?.error ?? j?.message ?? "No s'ha pogut pujar la LUT" };
  await carrega("LUT");
  return { actiu: j.actiu };
}

/** Desa un predefinit de color (efectes) com a actiu PREDEFINIT_COLOR */
export async function desaPredefinit(nom: string, efectes: Array<{ efecte: string; params: Record<string, unknown> }>): Promise<boolean> {
  const r = await fetch("/api/altaveu/actius", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipus: "PREDEFINIT_COLOR", nom, dades: { efectes } }) }).catch(() => null);
  if (!r?.ok) return false;
  await carrega("PREDEFINIT_COLOR");
  return true;
}

export async function eliminaActiu(id: string, tipus: TipusActiu): Promise<boolean> {
  const r = await fetch(`/api/altaveu/actius/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  if (r?.ok) await carrega(tipus);
  return !!r?.ok;
}
