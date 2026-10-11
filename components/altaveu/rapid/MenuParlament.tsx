"use client";

/**
 * Menú contextual d'una intervenció dels visors del Parlament
 * (components/parlament/ple-visor/*; docs/altaveu/v2-pla.md §11.4). «Crea un
 * clip…» crea el recurs (tros de la còpia local del vídeo) i un projecte amb
 * aquest recurs, i obre l'editor; «Afegeix als mitjans» només crea el recurs.
 * Les accions d'Altaveu només hi són si el vídeo té còpia local (MVP) i
 * l'usuari pot editar a Altaveu (permís global).
 */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, Copy, ListPlus, Play } from "lucide-react";
import { useMyPermissions } from "@/lib/hooks";
import { useToast } from "@/components/ui/Toast";
import type { CrearProjecteResponse, CrearRecursResponse } from "@/lib/altaveu/api";
import { AltaveuApiError, altaveuFetch } from "@/components/altaveu/useAltaveu";
import { MenuContextual, type ItemMenuContextual } from "./TornContextMenu";
import { durClip, hms } from "./utils";

/** Segment mínim dels visors del Parlament. */
export interface SegmentParlament {
  id: string;
  fontId: string;
  inici: number;
  fi: number;
  text?: string | null;
}

/** Còpia local d'una font: la URL és /api/parlament/espais/<slug>/sessions/<id>/videos/<videoId>. */
export function videoLocalDeFont(font: { url: string | null; local?: boolean } | undefined): { slug: string; videoId: string } | null {
  if (!font?.local || !font.url) return null;
  const m = /^\/api\/parlament\/espais\/([^/]+)\/sessions\/[^/]+\/videos\/([^/?#]+)/.exec(font.url);
  return m ? { slug: decodeURIComponent(m[1]), videoId: decodeURIComponent(m[2]) } : null;
}

const MARGE = 0.5;

/**
 * Estat del menú. `obre(s, x, y, variant)` des d'un `onContextMenu`; `menu` és
 * l'element a renderitzar.
 */
export function useMenuParlament<S extends SegmentParlament>(opcions: {
  fonts: Map<string, { url: string | null; local?: boolean }>;
  nomDe: (s: S) => string;
  onSalta: (s: S) => void;
}) {
  const router = useRouter();
  const { success: toastOk, error: toastError } = useToast();
  const perms = useMyPermissions();
  const potAltaveu = perms.data?.effective?.altaveu === "EDIT";
  const [estat, setEstat] = useState<{ s: S; x: number; y: number; variant: "popover" | "sheet" } | null>(null);
  const { fonts, nomDe, onSalta } = opcions;

  const obre = useCallback((s: S, x: number, y: number, variant: "popover" | "sheet" = "popover") => setEstat({ s, x, y, variant }), []);

  const creaRecurs = useCallback(async (s: S) => {
    const v = videoLocalDeFont(fonts.get(s.fontId));
    if (!v) throw new Error("Aquest vídeo encara no s'ha descarregat a Clio");
    return altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", {
      method: "POST",
      body: JSON.stringify({ origen: { tipus: "PLE_PARLAMENT", slug: v.slug, videoId: v.videoId, inici: Math.max(0, s.inici - MARGE), fi: s.fi + MARGE }, nom: `${nomDe(s)} · ${hms(s.inici)}` }),
    });
  }, [fonts, nomDe]);

  const missatge = (e: unknown) => (e instanceof AltaveuApiError || e instanceof Error ? e.message : "No s'ha pogut crear el clip");

  let menu: React.ReactNode = null;
  if (estat) {
    const { s } = estat;
    const local = !!videoLocalDeFont(fonts.get(s.fontId));
    const grups: ItemMenuContextual[][] = [
      potAltaveu && local
        ? [
            {
              key: "clip",
              label: "Crea un clip…",
              icon: Clapperboard,
              destacat: true,
              drecera: "C",
              onClick: () => {
                void (async () => {
                  try {
                    const { recurs } = await creaRecurs(s);
                    const { projecte } = await altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", {
                      method: "POST",
                      body: JSON.stringify({ titol: `${nomDe(s)} · ${hms(s.inici)}`, formatPrincipal: "9:16", des: { recursos: [recurs.id] } }),
                    });
                    router.push(`/altaveu/p/${projecte.id}`);
                  } catch (e) {
                    toastError(missatge(e));
                  }
                })();
              },
            },
            {
              key: "mitjans",
              label: "Afegeix als mitjans",
              icon: ListPlus,
              onClick: () => {
                creaRecurs(s)
                  .then((r) => toastOk(r.reutilitzat ? "Ja era als mitjans d'Altaveu" : "Afegit als mitjans d'Altaveu", { action: { label: "Obre", onClick: () => router.push("/altaveu/mitjans") } }))
                  .catch((e) => toastError(missatge(e)));
              },
            },
          ]
        : [],
      [
        { key: "play", label: "Reprodueix des d'aquí", icon: Play, onClick: () => onSalta(s) },
        ...(s.text?.trim()
          ? [
              {
                key: "text",
                label: "Copia el text",
                icon: Copy,
                onClick: () => {
                  navigator.clipboard?.writeText(s.text!.trim()).then(
                    () => toastOk("Text copiat"),
                    () => toastError("No s'ha pogut copiar"),
                  );
                },
              },
            ]
          : []),
      ],
    ];
    const sheet = estat.variant === "sheet";
    menu = (
      <MenuContextual
        x={estat.x}
        y={estat.y}
        variant={estat.variant}
        label={`Accions sobre la intervenció de ${nomDe(s)}`}
        capcalera={
          <div className="min-w-0">
            <p className={`${sheet ? "text-[15px]" : "text-[12px]"} font-medium text-text-primary truncate`}>{nomDe(s)}</p>
            <p className={`${sheet ? "text-[12px]" : "text-[11px]"} font-mono tabular-nums text-text-tertiary`}>
              {hms(s.inici)} – {hms(s.fi)} · {durClip(s.fi - s.inici)}
            </p>
          </div>
        }
        grups={grups}
        onClose={() => setEstat(null)}
      />
    );
  }
  return { obre, menu };
}

/** `onContextMenu` per a un element d'intervenció (no interfereix amb la selecció de text dins de camps). */
export function contextMenuDe<S>(s: S, obre: (s: S, x: number, y: number, variant?: "popover" | "sheet") => void) {
  return (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, a")) return;
    e.preventDefault();
    const tactil = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
    obre(s, e.clientX, e.clientY, tactil ? "sheet" : "popover");
  };
}
