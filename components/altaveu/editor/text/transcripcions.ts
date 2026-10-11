"use client";

/**
 * Transcripcions disponibles a l'editor (P1): les del projecte
 * (`ProjecteDetall.transcripcions`) més les dels recursos afegits durant la
 * sessió (cerca per paraula, mitjans nous), que es baixen de
 * `/api/altaveu/recursos/[id]/media/transcripcio` i queden en memòria.
 */

import { useEffect, useMemo, useState } from "react";
import type { SegmentContext } from "@/lib/altaveu/base";
import type { Transcripcions } from "@/lib/altaveu/text/paraules";
import { useEditor } from "../EditorContext";

const cache = new Map<string, { segments: SegmentContext[] } | null>();
const enCurs = new Set<string>();
const oients = new Set<() => void>();

function avisa() {
  oients.forEach((f) => f());
}

/** Desa la transcripció d'un recurs a la memòria de la sessió */
export function registraTranscripcio(recursId: string, segments: SegmentContext[]): void {
  cache.set(recursId, { segments });
  avisa();
}

async function baixa(recursId: string, url: string): Promise<void> {
  if (enCurs.has(recursId) || cache.has(recursId)) return;
  enCurs.add(recursId);
  try {
    const r = await fetch(url, { credentials: "same-origin" });
    const d = r.ok ? ((await r.json()) as { segments?: unknown }) : null;
    const segs = Array.isArray(d?.segments) ? (d!.segments as SegmentContext[]).filter((s) => s && typeof s.start === "number" && typeof s.text === "string") : null;
    cache.set(recursId, segs ? { segments: segs } : null);
  } catch {
    cache.set(recursId, null);
  } finally {
    enCurs.delete(recursId);
    avisa();
  }
}

/** Transcripcions de tots els recursos coneguts (temps del recurs) */
export function useTranscripcions(): Transcripcions {
  const { projecte, recursos } = useEditor();
  const [versio, setVersio] = useState(0);
  useEffect(() => {
    const f = () => setVersio((v) => v + 1);
    oients.add(f);
    return () => {
      oients.delete(f);
    };
  }, []);
  useEffect(() => {
    recursos.forEach((r, id) => {
      if (projecte.transcripcions?.[id] || cache.has(id)) return;
      const url = r.urls.transcripcio;
      if (url) void baixa(id, url);
    });
  }, [recursos, projecte.transcripcions]);
  return useMemo(() => {
    const out: Transcripcions = { ...(projecte.transcripcions ?? {}) };
    cache.forEach((v, k) => {
      if (v && !out[k]) out[k] = v;
    });
    return out;
    // `versio` força el recàlcul quan arriba una transcripció nova
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projecte.transcripcions, versio]);
}
