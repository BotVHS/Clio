"use client";

/**
 * Catàlegs de l'Atles (estats, tipus d'òrgan i de càrrec, quadres, regles…) i eleccions,
 * amb memòria cau compartida a la sessió del navegador: es demanen un sol cop i es
 * poden invalidar després d'editar-los a Configuració.
 */

import { useEffect, useState } from "react";
import { ATLES_API, type AtlesConfiguracio, type AtlesEleccio, type AtlesEleccionsLlista } from "@/lib/atles-contracte";
import { atlesFetch } from "./api";

let cacheConfig: Promise<AtlesConfiguracio> | null = null;
let cacheEleccions: Promise<AtlesEleccio[]> | null = null;

export function invalidaConfiguracio(nova?: AtlesConfiguracio): void {
  cacheConfig = nova ? Promise.resolve(nova) : null;
}

export function invalidaEleccions(): void {
  cacheEleccions = null;
}

export function carregaConfiguracio(): Promise<AtlesConfiguracio> {
  if (!cacheConfig) {
    cacheConfig = atlesFetch<AtlesConfiguracio>(ATLES_API.configuracio).catch((e) => {
      cacheConfig = null;
      throw e;
    });
  }
  return cacheConfig;
}

export function carregaEleccions(): Promise<AtlesEleccio[]> {
  if (!cacheEleccions) {
    cacheEleccions = atlesFetch<AtlesEleccionsLlista>(ATLES_API.eleccions)
      .then((r) => r.eleccions)
      .catch((e) => {
        cacheEleccions = null;
        throw e;
      });
  }
  return cacheEleccions;
}

function usePromesa<T>(f: () => Promise<T>, activa = true): { dades: T | null; error: unknown; carregant: boolean; recarrega: () => void } {
  const [dades, setDades] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [carregant, setCarregant] = useState(activa);
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!activa) return;
    let viu = true;
    setCarregant(true);
    f()
      .then((d) => viu && (setDades(d), setError(null)))
      .catch((e) => viu && setError(e))
      .finally(() => viu && setCarregant(false));
    return () => {
      viu = false;
    };
    // f és estable (funcions de mòdul)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa, v]);
  return { dades, error, carregant, recarrega: () => setV((x) => x + 1) };
}

export function useConfiguracio(activa = true) {
  return usePromesa(carregaConfiguracio, activa);
}

export function useEleccions(activa = true) {
  return usePromesa(carregaEleccions, activa);
}

/** Elecció activa (la primera marcada com a activa; si no n'hi ha, la propera municipal). */
export function eleccioActiva(eleccions: ReadonlyArray<AtlesEleccio>): AtlesEleccio | null {
  const actives = eleccions.filter((e) => e.activa);
  if (actives.length) return [...actives].sort((a, b) => a.data.localeCompare(b.data))[0];
  const avui = new Date().toISOString().slice(0, 10);
  return [...eleccions].filter((e) => e.tipus === "MUNICIPALS" && e.data >= avui).sort((a, b) => a.data.localeCompare(b.data))[0] ?? null;
}
