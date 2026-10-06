"use client";

/** Avatar de persona amb foto (si n'hi ha i carrega) o inicials sobre un color. */

import { useEffect, useRef, useState } from "react";
import { textSobreColor } from "./badges";

export function inicials(nom: string): string {
  const parts = nom.split(/\s+/).filter((p) => p && !/^(i|de|del|la|el)$/i.test(p));
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function PersonAvatar({
  nom,
  foto,
  color = "#64748b",
  size = 32,
  ring = "color",
  className = "",
}: {
  nom: string;
  foto?: string | null;
  /** Color de fons de les inicials i de l'anell */
  color?: string;
  size?: number;
  /** "color": anell del color (grup); "white": anell blanc (sobre fons); "none" */
  ring?: "color" | "white" | "none";
  className?: string;
}) {
  const [error, setError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  // La foto pot fallar abans de la hidratació (onError no arriba): es comprova en muntar
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setError(true);
  }, [foto]);
  const shadow = ring === "color" ? `0 0 0 2px #fff, 0 0 0 ${size >= 56 ? 4 : 3}px ${color}` : ring === "white" ? "0 0 0 2px #fff" : undefined;
  if (foto && !error) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={imgRef}
        src={foto}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setError(true)}
        className={`rounded-full object-cover object-top shrink-0 bg-slate-100 ${className}`}
        style={{ width: size, height: size, boxShadow: shadow }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none ${className}`}
      style={{ width: size, height: size, background: color, color: textSobreColor(color), fontSize: Math.max(10, Math.round(size * 0.36)), boxShadow: ring === "white" ? shadow : undefined }}
    >
      {inicials(nom)}
    </span>
  );
}
