"use client";

/**
 * Etiquetes del mapa segons el zoom (es recalculen quan el moviment s'atura):
 *  - vegueries: a la vista per vegueria o amb «Mostra vegueries» i poc zoom;
 *  - comarques: zoom intermedi (≥1,5×) o vista per comarca;
 *  - municipis: a la vista general, només les ciutats grans; a partir de ~4×, tots els
 *    que hi caben; Barcelona: districtes i barris quan la subvista és activa.
 * Evita col·lisions (prioritat: vegueria > comarca > població) i es limita al viewport.
 */

import { memo } from "react";
import { nomVegueria, type GeoBarcelona, type GeoCatalunya } from "../comu/geometria";
import type { NivellMapa, VistaBcn } from "../comu/filtres";
import type { ModelMapa } from "./model";
import type { VistaAssentada } from "./AtlesMapa";

interface Candidat {
  key: string;
  text: string;
  x: number;
  y: number;
  px: number;
  pes: number;
  tipus: "vegueria" | "comarca" | "municipi" | "bcn";
  atenuat?: boolean;
}

const ESTIL: Record<Candidat["tipus"], { fill: string; weight: number; spacing?: number }> = {
  vegueria: { fill: "#0D1B2A", weight: 700, spacing: 0.6 },
  comarca: { fill: "#334155", weight: 600 },
  municipi: { fill: "#0D1B2A", weight: 500 },
  bcn: { fill: "#0D1B2A", weight: 600 },
};

export const Etiquetes = memo(function Etiquetes({
  geo,
  bcn,
  vistaBcn,
  vista,
  nivell,
  vegueries,
  model,
}: {
  geo: GeoCatalunya;
  bcn: GeoBarcelona | null;
  vistaBcn: VistaBcn;
  vista: VistaAssentada;
  nivell: NivellMapa;
  vegueries: boolean;
  model: ModelMapa;
}) {
  const { t, kRel, vp } = vista;
  const k = t.k;
  const dins = (x: number, y: number) => x >= vp[0] && x <= vp[2] && y >= vp[1] && y <= vp[3];
  const c: Candidat[] = [];

  if (nivell === "vegueria" || (vegueries && kRel < 2.2)) {
    for (const v of geo.vegueries) if (dins(v.c[0], v.c[1])) c.push({ key: `v${v.codi}`, text: nomVegueria(v.nom), x: v.c[0], y: v.c[1], px: 12.5, pes: 1e9 + v.pob, tipus: "vegueria" });
  }
  const comarques = nivell === "comarca" || (nivell === "municipi" && kRel >= 1.5 && kRel < 6) || (nivell === "vegueria" && kRel >= 2);
  if (comarques) {
    for (const cm of geo.comarques) {
      if (!dins(cm.c[0], cm.c[1]) || (cm.bb[2] - cm.bb[0]) * k < 44) continue;
      c.push({ key: `c${cm.codi}`, text: cm.nom, x: cm.c[0], y: cm.c[1], px: 11.5, pes: 1e8 + cm.pob, tipus: "comarca" });
    }
  }
  const bcnActiu = !!bcn && kRel >= 6;
  if (nivell === "municipi") {
    for (const m of geo.municipis) {
      if (!dins(m.c[0], m.c[1])) continue;
      if (bcnActiu && m.ine === bcn!.municipi) continue;
      const amplada = (m.bb[2] - m.bb[0]) * k;
      const gran = (m.pob ?? 0) >= (kRel < 1.5 ? 90000 : 40000);
      if (kRel < 4 ? !gran : amplada < 46 && !(gran && amplada > 16)) continue;
      c.push({ key: `m${m.ine}`, text: m.nom, x: m.c[0], y: m.c[1], px: 10.5, pes: m.pob ?? 0, tipus: "municipi", atenuat: !model.estils.get(m.ine)?.visible });
    }
  }
  if (bcnActiu && bcn) {
    const f = bcn.factor;
    const llista = vistaBcn === "districtes" ? bcn.districtes : bcn.barris;
    for (const u of llista) {
      const x = u.c[0] / f;
      const y = u.c[1] / f;
      if (!dins(x, y) || ((u.bb[2] - u.bb[0]) / f) * k < 40) continue;
      c.push({ key: `b${u.codi}`, text: u.nom, x, y, px: vistaBcn === "districtes" ? 11.5 : 10, pes: 1e7, tipus: "bcn" });
    }
  }

  // Col·lisions en espai de pantalla
  c.sort((a, b) => b.pes - a.pes);
  const posats: Array<[number, number, number, number]> = [];
  const visibles: Candidat[] = [];
  for (const e of c) {
    if (visibles.length >= 160) break;
    const sx = e.x * k + t.x;
    const sy = e.y * k + t.y;
    const w = e.text.length * e.px * 0.56 + 8;
    const h = e.px + 6;
    const r: [number, number, number, number] = [sx - w / 2, sy - h / 2, sx + w / 2, sy + h / 2];
    if (posats.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
    posats.push(r);
    visibles.push(e);
  }

  return (
    <g pointerEvents="none" aria-hidden="true">
      {visibles.map((e) => {
        const s = ESTIL[e.tipus];
        return (
          <text
            key={e.key}
            x={e.x}
            y={e.y}
            fontSize={e.px / k}
            fontWeight={s.weight}
            letterSpacing={s.spacing ? s.spacing / k : undefined}
            textAnchor="middle"
            dominantBaseline="central"
            fill={s.fill}
            fillOpacity={e.atenuat ? 0.45 : 1}
            stroke="#FFFFFF"
            strokeOpacity={0.85}
            strokeWidth={3 / k}
            strokeLinejoin="round"
            paintOrder="stroke"
            style={{ fontFamily: "var(--font-geist), system-ui, sans-serif" }}
          >
            {e.tipus === "vegueria" ? e.text.toUpperCase() : e.text}
          </text>
        );
      })}
    </g>
  );
});
