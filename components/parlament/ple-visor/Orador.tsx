"use client";

/** Avatar, nom i grup d'un orador del visor. */

import { GrupChip, PersonAvatar } from "../ui";
import { colorOrador } from "./logica";
import type { VisorOrador } from "./tipus";

export function OradorAvatar({ orador, size = 36, ring = "color" }: { orador: VisorOrador | undefined; size?: number; ring?: "color" | "white" | "none" }) {
  return <PersonAvatar nom={orador?.nom ?? "?"} foto={orador?.foto} color={colorOrador(orador)} size={size} ring={ring} />;
}

/** Xip del grup o, per al Govern i la Mesa, l'etiqueta corresponent. */
export function OradorGrup({ orador, size = "xs" }: { orador: VisorOrador | undefined; size?: "xs" | "sm" }) {
  if (!orador) return null;
  if (orador.govern) {
    return (
      <span className={`inline-flex items-center rounded-pill font-semibold whitespace-nowrap bg-slate-700 text-white ${size === "xs" ? "h-[18px] px-6 text-[10px]" : "h-[22px] px-8 text-[11px]"}`}>
        Govern
      </span>
    );
  }
  if (!orador.grup) return null;
  return <GrupChip label={orador.grup.label} color={orador.grup.color} title={orador.grup.nom} size={size} propi={orador.grup.propi} />;
}

/** Pila d'avatars (oradors d'un punt). */
export function AvatarPila({ oradors, max = 5, size = 22 }: { oradors: VisorOrador[]; max?: number; size?: number }) {
  const vis = oradors.slice(0, max);
  const resta = oradors.length - vis.length;
  if (oradors.length === 0) return null;
  return (
    <span className="inline-flex items-center" aria-label={`Intervenen: ${oradors.map((o) => o.nom).join(", ")}`} role="img">
      {vis.map((o, i) => (
        <span key={o.clau} className={i ? "-ml-6" : ""} style={{ zIndex: max - i }}>
          <PersonAvatar nom={o.nom} foto={o.foto} color={colorOrador(o)} size={size} ring="white" />
        </span>
      ))}
      {resta > 0 && (
        <span
          className="-ml-6 inline-flex items-center justify-center rounded-full bg-slate-100 text-slate-600 font-semibold tabular-nums"
          style={{ width: size, height: size, fontSize: 10, boxShadow: "0 0 0 2px #fff" }}
          aria-hidden
        >
          +{resta}
        </span>
      )}
    </span>
  );
}
