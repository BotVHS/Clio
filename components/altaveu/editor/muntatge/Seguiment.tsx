"use client";

/**
 * SEGUIMENT MANUAL ASSISTIT (C5): panell de l'inspector i capa del visor.
 *
 * Marcatge: amb un seguiment actiu, cada clic al visor posa el punt al
 * fotograma del capçal i avança `pas` fotogrames (entre punts s'interpola).
 * Alt+fletxes mouen el punt del fotograma actual (Maj: ×10), Alt+Retrocés el
 * treu, Esc acaba. Després, qualsevol clip (text, adhesiu, capa, vídeo) o
 * màscara (difuminat, pixelat) es pot vincular al punt amb un desplaçament.
 */

import { useEffect } from "react";
import { Crosshair, Trash2 } from "lucide-react";
import { creaSeguiment, eliminaSeguiment, posaPuntSeguiment, renomenaSeguiment, treuPuntSeguiment, vinculaMascaraSeguiment, vinculaSeguiment } from "@/lib/altaveu/accions/muntatge";
import { trobaClip, type Edicio, type Seguiment } from "@/lib/altaveu/edicio";
import { puntSeguiment, vincleDe, vinclesMascares } from "@/lib/altaveu/muntatge/seguiment";
import { useEditor, useTemps, type EditorCtxValue } from "../EditorContext";
import type { CapaVisor, PanellInspector, SeleccioInspector } from "../registre/tipus";
import { Avis, BotoIcona, BotoText, CampText, Fila, Interruptor, Seccio, Seleccio, Segmentat } from "../ui";
import { estatMuntatge, posaEstatMuntatge, useEstatMuntatge } from "./estat";

function seguimentDe(e: Edicio, id: string | null): Seguiment | null {
  return id ? e.seguiments?.find((s) => s.id === id) ?? null : null;
}

/** Temps relatiu al clip seguit del capçal */
function tSeg(c: EditorCtxValue, s: Seguiment): number | null {
  const seguit = trobaClip(c.e, s.clipId)?.clip;
  return seguit ? c.rep.t - seguit.inici : null;
}

// ─── Capa del visor ───────────────────────────────────────────────────────────

function CapaSeguiment({ k, w, h }: { k: number; w: number; h: number }) {
  const c = useEditor();
  const m = useEstatMuntatge();
  const t = useTemps(c.rep, 30);
  const s = seguimentDe(c.e, m.seguimentActiu);
  const fps = c.e.fps || 30;

  useEffect(() => {
    if (!s) return;
    const tecla = (ev: KeyboardEvent) => {
      const dins = (ev.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]");
      if (dins) return;
      if (ev.key === "Escape") {
        posaEstatMuntatge({ seguimentActiu: null });
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (!ev.altKey) return;
      const tt = tSeg(c, s);
      if (tt == null) return;
      if (ev.key === "Backspace" || ev.key === "Delete") {
        ev.preventDefault();
        ev.stopPropagation();
        c.ed.canvia("Treu el punt de seguiment", (x) => treuPuntSeguiment(x, s.id, Math.round(tt * 1000) / 1000));
        return;
      }
      const d = (ev.shiftKey ? 10 : 1) / Math.max(w, h);
      const dx = ev.key === "ArrowLeft" ? -d : ev.key === "ArrowRight" ? d : 0;
      const dy = ev.key === "ArrowUp" ? -d : ev.key === "ArrowDown" ? d : 0;
      if (!dx && !dy) return;
      ev.preventDefault();
      ev.stopPropagation();
      const p = puntSeguiment(s, tt) ?? { x: 0.5, y: 0.5 };
      c.ed.canvia("Mou el punt de seguiment", (x) => posaPuntSeguiment(x, s.id, tt, p.x + dx, p.y + dy), `seg:${s.id}`);
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [c, s, w, h]);

  if (!s) return null;
  const seguit = trobaClip(c.e, s.clipId)?.clip;
  if (!seguit) return null;
  const W = w * k;
  const H = h * k;
  const tt = t - seguit.inici;
  const actual = puntSeguiment(s, tt);
  const marcat = s.punts.some((p) => Math.abs(p.t - tt) < 1 / (2 * fps));
  return (
    <svg className="absolute left-0 top-0 overflow-visible" width={W} height={H} aria-label={`Marcatge del seguiment ${s.nom}`}>
      <rect
        x={0}
        y={0}
        width={W}
        height={H}
        fill="transparent"
        className="cursor-crosshair"
        onPointerDown={(ev) => {
          if (!c.editable) return;
          ev.stopPropagation();
          const r = (ev.currentTarget as SVGElement).getBoundingClientRect();
          const x = (ev.clientX - r.left) / r.width;
          const y = (ev.clientY - r.top) / r.height;
          const temps = Math.round(tt * 1000) / 1000;
          c.ed.canvia("Punt de seguiment", (e) => posaPuntSeguiment(e, s.id, temps, x, y));
          c.ed.tancaGrup();
          if (estatMuntatge().pasSeguiment > 0) c.rep.pas(estatMuntatge().pasSeguiment);
        }}
      />
      <polyline points={s.punts.map((p) => `${p.x * W},${p.y * H}`).join(" ")} fill="none" stroke="#FACC15" strokeOpacity={0.7} strokeWidth={1} className="pointer-events-none" />
      {s.punts.map((p) => (
        <circle key={p.t} cx={p.x * W} cy={p.y * H} r={2} fill="#FACC15" className="pointer-events-none" />
      ))}
      {actual && (
        <g className="pointer-events-none">
          <circle cx={actual.x * W} cy={actual.y * H} r={10} fill="none" stroke={marcat ? "#FACC15" : "#F2F2F2"} strokeWidth={1.5} strokeDasharray={marcat ? undefined : "3 2"} />
          <line x1={actual.x * W - 16} x2={actual.x * W + 16} y1={actual.y * H} y2={actual.y * H} stroke="#F2F2F2" strokeOpacity={0.7} />
          <line y1={actual.y * H - 16} y2={actual.y * H + 16} x1={actual.x * W} x2={actual.x * W} stroke="#F2F2F2" strokeOpacity={0.7} />
        </g>
      )}
      <text x={8} y={16} fill="#F2F2F2" fontSize={11} className="pointer-events-none">
        {`${s.nom} · clic: punt i avança ${estatMuntatge().pasSeguiment} fotogr. · Alt+fletxes: afina · Esc: acaba`}
      </text>
    </svg>
  );
}

export const CAPA_SEGUIMENT: CapaVisor = {
  id: "p3.seguiment",
  ordre: 40,
  visible: () => !!estatMuntatge().seguimentActiu,
  Component: CapaSeguiment,
};

// ─── Panell de l'inspector ────────────────────────────────────────────────────

function PanellSeguiment({ sel }: { sel: SeleccioInspector }) {
  const c = useEditor();
  const { ed, editable, e } = c;
  const m = useEstatMuntatge();
  const t = useTemps(c.rep, 10);
  const clip = sel.clip;
  const segs = e.seguiments ?? [];
  if (!clip) return null;
  const propis = segs.filter((s) => s.clipId === clip.id);
  const vincle = vincleDe(clip);
  const mascares = "mascares" in clip ? clip.mascares ?? [] : [];
  const vm = vinclesMascares(clip);
  const opcionsSeg = [{ id: "", nom: "Cap" }, ...segs.filter((s) => s.punts.length).map((s) => ({ id: s.id, nom: s.nom }))];
  return (
    <div>
      <Seccio titol="Seguiments d'aquest clip">
        {propis.map((s) => {
          const actiu = m.seguimentActiu === s.id;
          return (
            <div key={s.id} className="flex items-center gap-4">
              <CampText label="Nom del seguiment" valor={s.nom} onChange={(v) => ed.canvia("Reanomena el seguiment", (x) => renomenaSeguiment(x, s.id, v), `segnom:${s.id}`)} className="flex-1" />
              <span className="font-mono text-[10px] text-studio-text-3 w-[42px] text-right">{s.punts.length} pt</span>
              <BotoIcona icona={Crosshair} label={actiu ? "Acaba el marcatge" : "Marca al visor"} commuta actiu={actiu} disabled={!editable} onClick={() => posaEstatMuntatge({ seguimentActiu: actiu ? null : s.id })} />
              <BotoIcona icona={Trash2} label="Elimina el seguiment" disabled={!editable} onClick={() => ed.canvia("Elimina el seguiment", (x) => eliminaSeguiment(x, s.id))} />
            </div>
          );
        })}
        <BotoText
          disabled={!editable}
          onClick={() => {
            let id: string | null = null;
            ed.canvia("Nou seguiment", (x) => {
              const r = creaSeguiment(x, clip.id);
              id = r.id;
              return r.e;
            });
            if (id) posaEstatMuntatge({ seguimentActiu: id });
            else c.avisa("Màxim 20 seguiments per projecte");
          }}
        >
          <Crosshair size={12} aria-hidden /> Nou seguiment
        </BotoText>
        <Fila etiqueta="Avança">
          <Segmentat
            label="Fotogrames que avança cada punt"
            valor={String(m.pasSeguiment) as "1" | "5" | "10"}
            opcions={[
              { id: "1", nom: "1 fotogr." },
              { id: "5", nom: "5" },
              { id: "10", nom: "10" },
            ]}
            onChange={(v) => posaEstatMuntatge({ pasSeguiment: Number(v) })}
          />
        </Fila>
      </Seccio>
      <Seccio titol="Segueix un punt">
        {!opcionsSeg.slice(1).length && <Avis>Encara no hi ha cap seguiment amb punts. Crea&apos;n un sobre el clip que conté l&apos;objecte.</Avis>}
        {opcionsSeg.length > 1 && clip.tipus !== "audio" && clip.tipus !== "retol" && clip.tipus !== "color" && clip.tipus !== "ajust" && (
          <>
            <Fila etiqueta="Posició">
              <Seleccio
                label="Seguiment que segueix la posició"
                valor={vincle?.seguimentId ?? ""}
                opcions={opcionsSeg}
                onChange={(v) => editable && ed.canvia(v ? "Segueix el punt" : "Deixa de seguir", (x) => vinculaSeguiment(x, clip.id, v || null, { tLinia: t, escala: vincle?.escala }))}
              />
            </Fila>
            {vincle && (
              <Fila etiqueta="Escala">
                <Interruptor label="Segueix també l'escala" actiu={!!vincle.escala} onChange={(v) => ed.canvia("Segueix l'escala", (x) => vinculaSeguiment(x, clip.id, vincle.seguimentId, { tLinia: t, escala: v }))} />
              </Fila>
            )}
            {mascares.map((mk, i) => (
              <Fila key={mk.id} etiqueta={`Màscara ${i + 1}`}>
                <Seleccio
                  label={`Seguiment de la màscara ${i + 1}`}
                  valor={vm.find((v) => v.mascaraId === mk.id)?.seguimentId ?? ""}
                  opcions={opcionsSeg}
                  onChange={(v) => editable && ed.canvia("Màscara amb seguiment", (x) => vinculaMascaraSeguiment(x, clip.id, mk.id, v || null, { tLinia: t }))}
                />
              </Fila>
            ))}
            {vincle && <p className="text-[10px] text-studio-text-3">El desplaçament es fixa on és el clip al capçal en vincular-lo.</p>}
          </>
        )}
      </Seccio>
    </div>
  );
}

export const PANELL_SEGUIMENT: PanellInspector = {
  id: "p3.seguiment",
  nom: "Seguiment",
  ordre: 75,
  disponible: (s) => !s.multi && !!s.clip && s.clip.tipus !== "audio",
  Component: PanellSeguiment,
};
