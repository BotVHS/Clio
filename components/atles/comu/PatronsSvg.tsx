"use client";

import { colorPatroPerDefecte, idPatro, type ClasseCapa } from "./capes";

/**
 * <defs> amb els patrons (punts, ratlles, creuat) de les classes que en porten. El
 * patró inclou el color de fons, de manera que un sol `fill="url(#…)"` el pinta.
 * `escala` = unitats del mapa per píxel aproximat (els patrons del mapa de Catalunya
 * són en unitats del mapa i es fan més fins en apropar-se, cosa que és desitjable).
 */
export function PatronsSvg({ prefix, classes, mida = 6 }: { prefix: string; classes: ReadonlyArray<ClasseCapa>; mida?: number }) {
  const amb = classes.filter((c) => c.patro);
  const vistos = new Set<string>();
  return (
    <defs>
      {amb.map((c) => {
        const id = idPatro(prefix, c);
        if (vistos.has(id)) return null;
        vistos.add(id);
        const fg = colorPatroPerDefecte(c);
        const s = mida;
        return (
          <pattern key={id} id={id} patternUnits="userSpaceOnUse" width={s} height={s} patternTransform={c.patro === "punts" ? undefined : "rotate(45)"}>
            <rect width={s} height={s} fill={c.color} />
            {c.patro === "punts" && <circle cx={s / 2} cy={s / 2} r={s * 0.17} fill={fg} fillOpacity={0.75} />}
            {c.patro === "ratlles" && <rect width={s * 0.3} height={s} fill={fg} fillOpacity={0.7} />}
            {c.patro === "creuat" && (
              <>
                <rect width={s * 0.25} height={s} fill={fg} fillOpacity={0.6} />
                <rect width={s} height={s * 0.25} fill={fg} fillOpacity={0.6} />
              </>
            )}
          </pattern>
        );
      })}
    </defs>
  );
}

/** Valor de `fill` per a una classe (color o patró). */
export function fillClasse(prefix: string, c: ClasseCapa | undefined, perDefecte: string): string {
  if (!c) return perDefecte;
  return c.patro ? `url(#${idPatro(prefix, c)})` : c.color;
}

/** Mostra de llegenda (quadradet) amb el mateix patró que al mapa. */
export function MostraClasse({ classe, prefix, mida = 14 }: { classe: ClasseCapa; prefix: string; mida?: number }) {
  return (
    <svg width={mida} height={mida} aria-hidden="true" className="shrink-0 rounded-[3px] border border-text-primary/15 overflow-hidden">
      <PatronsSvg prefix={`${prefix}-m`} classes={[classe]} mida={5} />
      <rect width={mida} height={mida} fill={fillClasse(`${prefix}-m`, classe, classe.color)} />
    </svg>
  );
}
