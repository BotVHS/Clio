"use client";

/**
 * C11 · Multicàmera a l'editor: panell de l'inspector (angle del tram,
 * desfasaments i àudio mestre), fila «Angles» de la línia de temps, capa del
 * visor amb els angles (miniatures del sprite; clic = tall al capçal) i les
 * ordres 1-6 (tall en directe durant la reproducció).
 */

import { useMemo } from "react";
import { canviaAngle, multicamA, tallaAngle } from "@/lib/altaveu/accions";
import { muta } from "@/lib/altaveu/accions/comuns";
import { pistaPrincipal, trobaSequencia, type AngleMulticam, type ClipMulticam, type Edicio } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import { useEditor, useTemps, type EditorCtxValue } from "../EditorContext";
import { alFotograma } from "../format";
import type { CtxFilaTimeline, OrdreReg, SeleccioInspector } from "../registre/tipus";
import { CampNumeric, FOCUS, Fila, Seccio } from "../ui";

function anglesDe(e: Edicio, c: ClipMulticam): AngleMulticam[] {
  return trobaSequencia(e, c.sequenciaId)?.angles ?? [];
}

/** Tall (o canvi d'angle) al capçal, amb l'angle n (0..5) */
export function tallaAlCapcal(c: EditorCtxValue, n: number, nomesCanvia = false): boolean {
  const t = alFotograma(c.rep.t, c.e.fps || 30);
  const clip = multicamA(c.e, t);
  if (!clip) return false;
  const a = anglesDe(c.e, clip)[n];
  if (!a) return false;
  if (nomesCanvia) c.ed.canvia(`Angle ${n + 1}`, (x) => canviaAngle(x, clip.id, a.id));
  else c.ed.canvia(`Tall a l'angle ${n + 1}`, (x) => tallaAngle(x, clip.id, t, a.id).e);
  return true;
}

export const ORDRES_ANGLES: OrdreReg[] = [0, 1, 2, 3, 4, 5].map((n) => ({
  id: `p1.angle-${n + 1}`,
  nom: `Multicàmera: angle ${n + 1}`,
  grup: "Edició",
  drecera: String(n + 1),
  edita: true,
  disponible: ({ c }) => {
    const clip = multicamA(c.e, c.rep.t);
    return !!clip && anglesDe(c.e, clip).length > n;
  },
  executa: ({ c }) => {
    tallaAlCapcal(c, n);
  },
}));

// ─── Inspector ────────────────────────────────────────────────────────────────

export function PanellMulticam({ sel }: { sel: SeleccioInspector }) {
  const { ed, editable, e } = useEditor();
  const clip = sel.clip?.tipus === "multicam" ? sel.clip : null;
  if (!clip) return null;
  const q = trobaSequencia(e, clip.sequenciaId);
  const angles = q?.angles ?? [];
  const canviaAngles = (etiqueta: string, fn: (a: AngleMulticam[]) => AngleMulticam[], clau?: string) =>
    ed.canvia(
      etiqueta,
      (x) =>
        muta(x, (y) => {
          const qq = y.sequencies?.find((s) => s.id === clip.sequenciaId);
          if (qq?.angles) qq.angles = fn(qq.angles);
        }),
      clau,
    );
  return (
    <>
      <Seccio titol="Angle">
        <div className="flex flex-wrap gap-4 py-4" role="radiogroup" aria-label="Angle del tram">
          {angles.map((a, i) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={clip.angle === a.id}
              disabled={!editable}
              onClick={() => ed.canvia(`Angle ${i + 1}`, (x) => canviaAngle(x, clip.id, a.id))}
              className={`h-24 px-8 rounded-[4px] text-[12px] border ${clip.angle === a.id ? "border-accent text-studio-text" : "border-studio-line-strong text-studio-text-2 hover:text-studio-text"} ${FOCUS}`}
            >
              <span className="font-mono text-[10px] text-studio-text-3 mr-4">{i + 1}</span>
              {a.nom}
            </button>
          ))}
        </div>
      </Seccio>
      <Seccio titol="Angles" obert={false}>
        {angles.map((a, i) => (
          <Fila key={a.id} etiqueta={`${i + 1} · ${a.nom}`}>
            <div className="flex items-center gap-6">
              <CampNumeric label={`Desfasament de ${a.nom}`} valor={a.offset} pas={0.04} decimals={2} unitat="s" disabled={!editable} onChange={(v) => canviaAngles("Desfasament de l'angle", (l) => l.map((x) => (x.id === a.id ? { ...x, offset: Math.round(v * 1000) / 1000 } : x)), `mc-off:${a.id}`)} onFinal={() => ed.tancaGrup()} />
              <label className="flex items-center gap-4 text-[11px] text-studio-text-2 whitespace-nowrap">
                <input type="radio" name={`mestre-${clip.sequenciaId}`} checked={!!a.audioMestre} disabled={!editable} onChange={() => canviaAngles("Àudio mestre", (l) => l.map((x) => ({ ...x, audioMestre: x.id === a.id ? true : undefined })))} />
                So
              </label>
            </div>
          </Fila>
        ))}
      </Seccio>
    </>
  );
}

// ─── Línia de temps ───────────────────────────────────────────────────────────

export function FilaAngles({ c, pps }: CtxFilaTimeline) {
  const p = pistaPrincipal(c.e);
  const clips = (p?.clips ?? []).filter((x): x is ClipMulticam => x.tipus === "multicam");
  return (
    <>
      {clips.map((x) => {
        const angles = anglesDe(c.e, x);
        const i = Math.max(0, angles.findIndex((a) => a.id === x.angle));
        return (
          <span
            key={x.id}
            title={angles[i]?.nom}
            className="absolute top-1 bottom-1 px-4 flex items-center rounded-[2px] bg-studio-4 border-l border-studio-line-strong overflow-hidden text-[10px] text-studio-text-2 whitespace-nowrap"
            style={{ left: x.inici * pps, width: Math.max(2, (fiClip(x) - x.inici) * pps) }}
          >
            <span className="font-mono text-accent mr-4">{i + 1}</span>
            {angles[i]?.nom}
          </span>
        );
      })}
    </>
  );
}

// ─── Visor ────────────────────────────────────────────────────────────────────

export function CapaAngles() {
  const c = useEditor();
  const { e, rep, recursos, dades, editable } = c;
  const t = useTemps(rep, 6);
  const clip = useMemo(() => multicamA(e, t), [e, t]);
  if (!clip) return null;
  const angles = anglesDe(e, clip);
  const tClock = clip.entrada + (t - clip.inici) * (clip.velocitat || 1);
  return (
    <div className="absolute left-0 right-0 bottom-0 p-6 flex justify-center gap-6 pointer-events-none">
      {angles.map((a, i) => {
        const r = recursos.get(a.recursId);
        const sp = r ? dades.sprite(r) : null;
        const tr = tClock + a.offset - (r?.fitxerOffset ?? 0);
        const idx = sp ? Math.max(0, Math.min(sp.meta.n - 1, Math.floor(tr / sp.meta.interval))) : 0;
        const escala = sp ? 54 / sp.meta.ch : 1;
        return (
          <button
            key={a.id}
            type="button"
            disabled={!editable}
            onClick={(ev) => tallaAlCapcal(c, i, ev.shiftKey)}
            title={`${i + 1} · ${a.nom}`}
            className={`pointer-events-auto relative h-[54px] rounded-[2px] overflow-hidden bg-studio-0 border ${clip.angle === a.id ? "border-accent" : "border-studio-line-strong opacity-80 hover:opacity-100"} ${FOCUS}`}
            style={{ width: sp ? Math.round(sp.meta.cw * escala) : 96 }}
          >
            {sp && (
              <span
                aria-hidden
                className="absolute inset-0"
                style={{
                  backgroundImage: `url(${sp.url})`,
                  backgroundSize: `${sp.meta.columnes * sp.meta.cw * escala}px ${sp.meta.files * sp.meta.ch * escala}px`,
                  backgroundPosition: `-${(idx % sp.meta.columnes) * sp.meta.cw * escala}px -${Math.floor(idx / sp.meta.columnes) * sp.meta.ch * escala}px`,
                }}
              />
            )}
            <span className="absolute left-2 top-2 px-3 rounded-[2px] bg-black/60 font-mono text-[10px] text-white">{i + 1}</span>
          </button>
        );
      })}
    </div>
  );
}
