"use client";

/**
 * D6 — finestra del mesclador: una tira per pista d'àudio (fader, panoràmica,
 * silenci/solo, bus de sortida, efectes, vúmetre), els busos veu · música ·
 * efectes i els propis (fader, panoràmica, silenci/solo, efectes) i el màster
 * (sonoritat en directe, normalització de l'exportació). Diàleg del registre
 * «p4.mesclador».
 */

import { useState } from "react";
import { Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { actualitzaBus, actualitzaPistaAudio, creaBus, efectesCanal, eliminaBus, type CanalAudio } from "@/lib/altaveu/accions";
import { busDePista, busosMesclador, esRol } from "@/lib/altaveu/audio/mescla";
import type { PistaAudio } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { BotoIcona, BotoText, FOCUS, Seleccio } from "../ui";
import { CadenaEfectes, MenuAfegeixEfecteAudio } from "./CadenaEfectes";
import { LecturaLufs, useMesures, Vumetre } from "./Nivells";
import { ControlsMaster } from "./PanellMescla";

const ALCADA_FADER = 132;

function textDb(v: number): string {
  if (v <= -60) return "−∞";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1).replace(".", ",")}`;
}

function Fader({ valor, onChange, onFinal, label, disabled }: { valor: number; onChange: (v: number) => void; onFinal: () => void; label: string; disabled?: boolean }) {
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={`${textDb(valor)} dB`}
      min={-60}
      max={12}
      step={0.5}
      value={valor}
      disabled={disabled}
      onChange={(ev) => onChange(Number(ev.target.value))}
      onPointerUp={onFinal}
      onKeyUp={onFinal}
      onDoubleClick={() => {
        onChange(0);
        onFinal();
      }}
      title="Doble clic: 0 dB"
      className={`accent-accent cursor-pointer ${FOCUS}`}
      style={{ writingMode: "vertical-lr", direction: "rtl", height: ALCADA_FADER, width: 20 }}
    />
  );
}

function Pan({ valor, onChange, onFinal, label, disabled }: { valor: number; onChange: (v: number) => void; onFinal: () => void; label: string; disabled?: boolean }) {
  const t = Math.abs(valor) < 0.005 ? "C" : `${valor < 0 ? "E" : "D"}${Math.round(Math.abs(valor) * 100)}`;
  return (
    <div className="w-full">
      <input
        type="range"
        aria-label={label}
        aria-valuetext={t}
        min={-1}
        max={1}
        step={0.01}
        value={valor}
        disabled={disabled}
        onChange={(ev) => onChange(Number(ev.target.value))}
        onPointerUp={onFinal}
        onKeyUp={onFinal}
        onDoubleClick={() => {
          onChange(0);
          onFinal();
        }}
        title="Panoràmica (doble clic: centre)"
        className={`w-full h-12 accent-accent cursor-pointer ${FOCUS}`}
      />
      <div className="text-center font-mono text-[10px] text-studio-text-3">{t}</div>
    </div>
  );
}

function BotoMS({ lletra, actiu, onClick, label, disabled }: { lletra: "M" | "S"; actiu: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={actiu}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`w-20 h-20 rounded-[2px] font-mono text-[10px] ${FOCUS} ${actiu ? (lletra === "M" ? "bg-danger text-white" : "bg-trim text-black") : "bg-studio-3 text-studio-text-2 hover:text-studio-text"}`}
    >
      {lletra}
    </button>
  );
}

interface PropsTira {
  id: string;
  nom: string;
  volum: number;
  pan: number;
  silenciat: boolean;
  solo: boolean;
  canal: CanalAudio;
  nivell: { pic: number; rms: number } | undefined;
  seleccionat: boolean;
  onSelecciona: () => void;
  onVolum: (v: number) => void;
  onPan: (v: number) => void;
  onSilenci: () => void;
  onSolo: () => void;
  extra?: React.ReactNode;
}

function Tira(p: PropsTira) {
  const { e, ed, editable } = useEditor();
  const nEf = efectesCanal(e, p.canal).filter((x) => x.actiu).length;
  return (
    <div className={`w-[84px] shrink-0 flex flex-col items-center gap-4 px-4 py-6 border-r border-studio-line ${p.seleccionat ? "bg-studio-2" : ""}`}>
      <button type="button" onClick={p.onSelecciona} title={p.nom} className={`w-full truncate text-[11px] text-center ${p.seleccionat ? "text-studio-text" : "text-studio-text-2"} ${FOCUS}`}>
        {p.nom}
      </button>
      {p.extra}
      <button type="button" onClick={p.onSelecciona} className={`w-full h-20 inline-flex items-center justify-center gap-4 rounded-[2px] bg-studio-3 text-[10px] ${nEf ? "text-studio-text" : "text-studio-text-3"} ${FOCUS}`} title="Efectes">
        <SlidersHorizontal size={10} aria-hidden /> {nEf || "fx"}
      </button>
      <Pan valor={p.pan} onChange={p.onPan} onFinal={() => ed.tancaGrup()} label={`Panoràmica de ${p.nom}`} disabled={!editable} />
      <div className="flex items-end gap-4">
        <Fader valor={p.volum} onChange={p.onVolum} onFinal={() => ed.tancaGrup()} label={`Volum de ${p.nom}`} disabled={!editable} />
        <Vumetre n={p.nivell} alcada={ALCADA_FADER} label={`Nivell de ${p.nom}`} />
      </div>
      <div className="font-mono tabular-nums text-[11px] text-studio-text-2">{textDb(p.volum)}</div>
      <div className="flex gap-4">
        <BotoMS lletra="M" actiu={p.silenciat} onClick={p.onSilenci} label={`Silencia ${p.nom}`} disabled={!editable} />
        <BotoMS lletra="S" actiu={p.solo} onClick={p.onSolo} label={`Solo de ${p.nom}`} disabled={!editable} />
      </div>
    </div>
  );
}

export function Mesclador({ onTanca }: { onTanca: () => void }) {
  const { e, ed, mobil, editable } = useEditor();
  const { nivells, sonoritat } = useMesures(true);
  const [sel, setSel] = useState<CanalAudio | null>(null);
  const pistes = e.pistes.filter((p): p is PistaAudio => p.tipus === "audio");
  const busos = busosMesclador(e);
  const opcionsBus = busos.map((b) => ({ id: b.id, nom: b.nom }));
  const pistaCanvi = (p: PistaAudio, canvi: Parameters<typeof actualitzaPistaAudio>[2], clau?: string) => ed.canvia("Mesclador", (x) => actualitzaPistaAudio(x, p.id, canvi), clau ? `mx:${p.id}:${clau}` : undefined);
  const busCanvi = (id: string, canvi: Parameters<typeof actualitzaBus>[2], clau?: string) => ed.canvia("Mesclador", (x) => actualitzaBus(x, id, canvi), clau ? `mx:${id}:${clau}` : undefined);
  const nomSel = sel ? (sel.tipus === "pista" ? pistes.find((p) => p.id === sel.id)?.nom : busos.find((b) => b.id === sel.id)?.nom) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Mesclador" className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`} onKeyDown={(ev) => ev.key === "Escape" && onTanca()}>
      <div className={`${mobil ? "w-full max-h-[92vh] rounded-t-[8px]" : "w-[min(1040px,calc(100vw-32px))] max-h-[calc(100vh-48px)] rounded-[6px]"} flex flex-col bg-studio-1 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)]`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line shrink-0">
          <h2 className="flex-1 text-[13px] font-semibold text-studio-text">Mesclador</h2>
          <BotoIcona icona={X} label="Tanca" onClick={onTanca} />
        </div>
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <div className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden">
            <div className="flex h-full">
              {pistes.map((p) => (
                <Tira
                  key={p.id}
                  id={p.id}
                  nom={p.nom}
                  volum={p.volum}
                  pan={p.pan ?? 0}
                  silenciat={!!p.silenciada}
                  solo={!!p.solo}
                  canal={{ tipus: "pista", id: p.id }}
                  nivell={nivells?.pistes[p.id]}
                  seleccionat={sel?.tipus === "pista" && sel.id === p.id}
                  onSelecciona={() => setSel({ tipus: "pista", id: p.id })}
                  onVolum={(v) => pistaCanvi(p, { volum: v }, "v")}
                  onPan={(v) => pistaCanvi(p, { pan: v }, "p")}
                  onSilenci={() => pistaCanvi(p, { silenciada: !p.silenciada })}
                  onSolo={() => pistaCanvi(p, { solo: !p.solo })}
                  extra={
                    editable ? (
                      <Seleccio className="w-full" label={`Sortida de ${p.nom}`} valor={busDePista(e, p, p.rol)} opcions={opcionsBus} onChange={(v) => pistaCanvi(p, { busId: v })} />
                    ) : undefined
                  }
                />
              ))}
              <div className="w-[1px] bg-studio-line-strong shrink-0" aria-hidden />
              {busos.map((b) => (
                <Tira
                  key={b.id}
                  id={b.id}
                  nom={b.nom}
                  volum={b.volum}
                  pan={b.pan ?? 0}
                  silenciat={!!b.silenciat}
                  solo={!!b.solo}
                  canal={{ tipus: "bus", id: b.id }}
                  nivell={nivells?.busos[b.id]}
                  seleccionat={sel?.tipus === "bus" && sel.id === b.id}
                  onSelecciona={() => setSel({ tipus: "bus", id: b.id })}
                  onVolum={(v) => busCanvi(b.id, { volum: v }, "v")}
                  onPan={(v) => busCanvi(b.id, { pan: v }, "p")}
                  onSilenci={() => busCanvi(b.id, { silenciat: !b.silenciat })}
                  onSolo={() => busCanvi(b.id, { solo: !b.solo })}
                  extra={<div className="h-24 text-[10px] text-studio-text-3 flex items-center">{esRol(b.id) ? "bus" : "bus propi"}</div>}
                />
              ))}
              {editable && (
                <div className="w-[56px] shrink-0 flex items-start justify-center pt-6">
                  <BotoIcona
                    icona={Plus}
                    label="Nou bus"
                    onClick={() => {
                      let id: string | null = null;
                      ed.canvia("Nou bus", (x) => {
                        const r = creaBus(x, `Bus ${(x.busos ?? []).filter((b) => !esRol(b.id)).length + 1}`);
                        id = r.id;
                        return r.e;
                      });
                      if (id) setSel({ tipus: "bus", id });
                    }}
                  />
                </div>
              )}
              <div className="w-[1px] bg-studio-line-strong shrink-0" aria-hidden />
              <div className="w-[84px] shrink-0 flex flex-col items-center gap-4 px-4 py-6">
                <div className="text-[11px] text-studio-text">Màster</div>
                <div className="flex-1" />
                <div className="flex items-end gap-4">
                  <Vumetre n={nivells?.master} alcada={ALCADA_FADER} label="Nivell del màster" />
                </div>
                <div className="font-mono tabular-nums text-[11px] text-studio-text-2" title="Pic (dBFS)">
                  {nivells ? textDb(Math.max(-60, nivells.master.pic)) : "—"}
                </div>
              </div>
            </div>
          </div>
          <div className="md:w-[320px] shrink-0 border-t md:border-t-0 md:border-l border-studio-line overflow-y-auto">
            <section className="px-10 py-8 border-b border-studio-line space-y-6">
              <h3 className="text-[11px] font-semibold text-studio-text-2">Sonoritat</h3>
              <LecturaLufs s={sonoritat} objectiu={e.audioMaster.normalitzar ? e.audioMaster.lufs : null} picMaxim={e.audioMaster.picMaxim} />
            </section>
            <section className="px-10 py-8 border-b border-studio-line">
              <ControlsMaster />
            </section>
            {sel && (
              <section className="px-10 py-8">
                <div className="h-24 flex items-center gap-4">
                  <h3 className="flex-1 truncate text-[11px] font-semibold text-studio-text-2">Efectes · {nomSel}</h3>
                  <MenuAfegeixEfecteAudio canal={sel} />
                  {sel.tipus === "bus" && !esRol(sel.id) && editable && (
                    <BotoIcona
                      icona={Trash2}
                      label="Elimina el bus"
                      onClick={() => {
                        ed.canvia("Elimina el bus", (x) => eliminaBus(x, sel.id));
                        setSel(null);
                      }}
                    />
                  )}
                </div>
                <CadenaEfectes canal={sel} />
              </section>
            )}
            {!sel && (
              <div className="px-10 py-8">
                <BotoText onClick={() => pistes[0] && setSel({ tipus: "pista", id: pistes[0].id })} disabled={!pistes.length}>
                  Efectes d&apos;una pista…
                </BotoText>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
