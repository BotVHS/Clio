"use client";

/**
 * Panell «Àudio» v3 del clip (substitueix el base, mateix id i ordre):
 * volum i foses, panoràmica (D6), cadena d'efectes amb EQ gràfic (D1, D2),
 * ritme i ajust per compassos (D5, D8), preses de la veu en off (D10) i la
 * pista (accés al mesclador).
 */

import { useState } from "react";
import { Check, Music, SlidersHorizontal, Trash2 } from "lucide-react";
import { actualitzaEfecteAudio, actualitzaPistaAudio, ajustaMusicaACompassos, duradaPresa, eliminaPresa, posaMarcadorsRitme, posaPanClip, posaTempoClip, treuMarcadorsRitme, triaPresa } from "@/lib/altaveu/accions";
import { duradaCompas } from "@/lib/altaveu/audio/compassos";
import type { ResultatRitme } from "@/lib/altaveu/audio/ritme";
import { trobaClip, type ClipAudio, type ClipVideo } from "@/lib/altaveu/edicio";
import { useEditor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import { PropAnimable, useActualitzaClip } from "../inspector/comuns";
import { BotoIcona, BotoText, CampNumeric, Fila, Interruptor, Lliscador, Seccio, Seleccio, Segmentat } from "../ui";
import { CadenaEfectes, MenuAfegeixEfecteAudio } from "./CadenaEfectes";
import { analitzaRitmeUrl, nivellTram } from "./ritme-client";

function SeccioSoroll({ clip }: { clip: ClipVideo | ClipAudio }) {
  const { ed, rep, editable, recursos, dades, avisa } = useEditor();
  const t = useTemps(rep, 10);
  const [mesurant, setMesurant] = useState(false);
  const ef = clip.audio.efectes.find((x) => x.efecte === "redueix-soroll-fft" && x.actiu);
  if (!ef || !editable) return null;
  const canal = { tipus: "clip" as const, id: clip.id };
  const tRel = Math.max(0, Math.round((t - clip.inici) * 1000) / 1000);
  const a = Number(ef.params.tramInici ?? 0);
  const b = Number(ef.params.tramFi ?? 0.5);
  // Mesura l'RMS del tram (temps del clip → temps del fitxer) i el posa com a nivell del soroll
  const mesura = async () => {
    const r = clip.recursId ? recursos.get(clip.recursId) : undefined;
    const url = r ? (dades.urlMedia(r, "font") ?? dades.urlMedia(r, "proxy")) : null;
    if (!r || !url) return avisa("No es pot llegir l'àudio d'aquest clip", "error");
    setMesurant(true);
    try {
      const v = clip.velocitat || 1;
      const de = clip.entrada - (r.fitxerOffset ?? 0) + a * v;
      const db = await nivellTram(url, de, de + Math.max(0.1, b - a) * v);
      if (!Number.isFinite(db)) throw new Error("silenci");
      ed.canvia("Nivell del soroll", (x) => actualitzaEfecteAudio(x, canal, ef.id, { params: { nf: Math.round(Math.min(-20, Math.max(-80, db))) } }));
    } catch {
      avisa("No s'ha pogut mesurar el soroll", "error");
    } finally {
      setMesurant(false);
    }
  };
  return (
    <Seccio titol="Perfil de soroll">
      <Fila etiqueta="Tram">
        <span className="font-mono text-[11px] text-studio-text-2">
          {formatTC(a)} – {formatTC(b)}
        </span>
      </Fila>
      <Fila etiqueta="Al capçal">
        <BotoText title="Inici del tram de silenci al capçal" onClick={() => ed.canvia("Tram de soroll", (x) => actualitzaEfecteAudio(x, canal, ef.id, { params: { tramInici: tRel, tramFi: Math.max(tRel + 0.2, b) } }))}>
          Inici
        </BotoText>
        <BotoText title="Final del tram de silenci al capçal" onClick={() => ed.canvia("Tram de soroll", (x) => actualitzaEfecteAudio(x, canal, ef.id, { params: { tramFi: Math.max(a + 0.05, tRel) } }))}>
          Final
        </BotoText>
      </Fila>
      <Fila etiqueta="Nivell">
        <span className="font-mono text-[11px] text-studio-text-2">{Number(ef.params.nf ?? -50)} dB</span>
        <BotoText onClick={mesura} disabled={mesurant} title="Mesura el soroll del tram i el fa servir com a nivell">
          {mesurant ? "Mesurant…" : "Mesura el tram"}
        </BotoText>
      </Fila>
    </Seccio>
  );
}

function SeccioRitme({ clip }: { clip: ClipAudio }) {
  const { e, ed, editable, recursos, dades, avisa } = useEditor();
  const [estat, setEstat] = useState<"inici" | "analitzant" | "error">("inici");
  const [res, setRes] = useState<ResultatRitme | null>(null);
  const [nomesCompassos, setNomesCompassos] = useState(true);
  const r = clip.recursId ? recursos.get(clip.recursId) : undefined;
  const v = clip.velocitat || 1;
  const fitxerOffset = r?.fitxerOffset ?? 0;
  const tempo = clip.tempo;

  const analitza = async () => {
    if (!r) return;
    const url = dades.urlMedia(r, "font") ?? dades.urlMedia(r, "proxy");
    if (!url) return avisa("Aquest mitjà no té àudio descarregable", "error");
    setEstat("analitzant");
    try {
      // Tot el recurs (així el tempo serveix si després s'allarga el clip), fins a 20 min
      const durada = r.durada ?? clip.sortida - fitxerOffset;
      const out = await analitzaRitmeUrl(url, 0, Math.min(durada, 20 * 60), tempo?.compas ?? 4);
      if (!out.bpm || !out.beats.length) throw new Error("sense ritme");
      setRes(out);
      setEstat("inici");
      const primer = out.compassos[0] ?? out.beats[0];
      ed.canvia("Detecta el ritme", (x) => posaTempoClip(x, clip.id, { bpm: out.bpm, compas: out.compas, primerTemps: primer + fitxerOffset }));
    } catch {
      setEstat("error");
    }
  };

  // Beats (temps del fitxer) → línia de temps, dins del tram del clip
  const aLinia = (bs: number[]) => bs.map((b) => clip.inici + (b + fitxerOffset - clip.entrada) / v).filter((t) => t >= clip.inici - 1e-3 && t <= clip.inici + (clip.sortida - clip.entrada) / v + 1e-3);
  const marcadors = () => {
    if (!res) return;
    ed.canvia("Marcadors de ritme", (x) => posaMarcadorsRitme(x, aLinia(res.beats), { primersTemps: aLinia(res.compassos), nomesCompassos }));
  };
  const ajusta = () => {
    let error: string | null = null;
    ed.canvia("Ajusta la música per compassos", (x) => {
      const out = ajustaMusicaACompassos(x, clip.id, { duradaRecurs: fitxerOffset + (r?.durada ?? clip.sortida) });
      error = out.error;
      return out.e;
    });
    if (error) avisa(error, "error");
  };
  const teMarcadors = e.marcadors.some((m) => m.tipus === "ritme");

  return (
    <Seccio titol="Ritme">
      <Fila etiqueta="Tempo">
        {tempo ? (
          <>
            <CampNumeric label="Tempo" valor={tempo.bpm} min={20} max={300} pas={0.1} decimals={1} unitat="BPM" ample="w-[80px]" disabled={!editable} onChange={(bpm) => ed.canvia("Tempo", (x) => posaTempoClip(x, clip.id, { ...tempo, bpm }), "p4-bpm")} onFinal={() => ed.tancaGrup()} />
            <BotoText title="Meitat del tempo" disabled={!editable} onClick={() => ed.canvia("Tempo", (x) => posaTempoClip(x, clip.id, { ...tempo, bpm: tempo.bpm / 2 }))}>
              ½
            </BotoText>
            <BotoText title="Doble del tempo" disabled={!editable} onClick={() => ed.canvia("Tempo", (x) => posaTempoClip(x, clip.id, { ...tempo, bpm: tempo.bpm * 2 }))}>
              ×2
            </BotoText>
          </>
        ) : (
          <span className="text-[11px] text-studio-text-3">—</span>
        )}
      </Fila>
      {tempo && (
        <Fila etiqueta="Compàs">
          <Segmentat
            label="Temps per compàs"
            valor={String(tempo.compas) as "3" | "4" | "6"}
            opcions={[
              { id: "3", nom: "3/4" },
              { id: "4", nom: "4/4" },
              { id: "6", nom: "6/8" },
            ]}
            onChange={(c) => ed.canvia("Compàs", (x) => posaTempoClip(x, clip.id, { ...tempo, compas: Number(c) }))}
          />
          <span className="font-mono text-[11px] text-studio-text-3">{duradaCompas(tempo.bpm, tempo.compas).toFixed(2).replace(".", ",")} s</span>
        </Fila>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-4 pt-2">
          <BotoText onClick={analitza} disabled={estat === "analitzant" || !r}>
            <Music size={12} aria-hidden /> {estat === "analitzant" ? "Analitzant…" : tempo ? "Torna a detectar" : "Detecta el ritme"}
          </BotoText>
          {res && (
            <>
              <BotoText onClick={marcadors} title="Marcadors de ritme a la línia de temps (la imantació s'hi enganxa)">
                Marcadors
              </BotoText>
              <label className="inline-flex items-center gap-4 text-[11px] text-studio-text-2">
                <Interruptor label="Només els primers temps de compàs" actiu={nomesCompassos} onChange={setNomesCompassos} />
                compassos
              </label>
            </>
          )}
          {teMarcadors && <BotoText onClick={() => ed.canvia("Treu els marcadors de ritme", (x) => treuMarcadorsRitme(x))}>Treu marcadors</BotoText>}
          {tempo && (
            <BotoText onClick={ajusta} title="Talla o repeteix compassos sencers perquè la música acabi amb el vídeo">
              Ajusta al vídeo
            </BotoText>
          )}
        </div>
      )}
      {estat === "error" && <p className="text-[11px] text-studio-text-2 pt-2">No s&apos;hi ha trobat un ritme clar.</p>}
      {res && <p className="font-mono text-[11px] text-studio-text-3 pt-2">{`${res.beats.length} beats · confiança ${Math.round(res.confianca * 100)} %`}</p>}
    </Seccio>
  );
}

function SeccioPreses({ clip }: { clip: ClipAudio }) {
  const { ed, editable } = useEditor();
  if (!clip.preses?.length) return null;
  return (
    <Seccio titol={`Preses (${clip.preses.length})`}>
      <ul className="-mx-10">
        {clip.preses.map((p) => {
          const vigent = p.recursId === clip.recursId && p.entrada === clip.entrada && p.sortida === clip.sortida;
          return (
            <li key={p.id} className="h-28 px-10 grid grid-cols-[16px_minmax(0,1fr)_auto_auto] items-center gap-x-6">
              {vigent ? <Check size={12} className="text-accent" aria-label="Vigent" /> : <span />}
              <button type="button" disabled={!editable || vigent} onClick={() => ed.canvia("Tria la presa", (x) => triaPresa(x, clip.id, p.id))} className={`truncate text-left text-[12px] ${vigent ? "text-studio-text" : "text-studio-text-2 hover:text-studio-text"}`} title="Fes-la vigent">
                {p.nom}
              </button>
              <span className="font-mono text-[11px] text-studio-text-3">{formatTC(duradaPresa(p))}</span>
              {editable && !vigent ? <BotoIcona icona={Trash2} label="Treu la presa" onClick={() => ed.canvia("Treu la presa", (x) => eliminaPresa(x, clip.id, p.id))} /> : <span className="w-24" />}
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

export function PanellAudioV3({ clip }: { clip: ClipVideo | ClipAudio }) {
  const { e, ed, editable, dialegs } = useEditor();
  const act = useActualitzaClip(clip.id);
  const f = trobaClip(e, clip.id);
  if (!f) return null;
  const pista = f.pista.tipus === "audio" ? f.pista : null;
  const canal = { tipus: "clip" as const, id: clip.id };
  return (
    <>
      <Seccio titol="Volum">
        <Fila etiqueta="So">
          <Interruptor label="So del clip" actiu={!clip.audio.silenciat} disabled={!editable} onChange={(on) => act(on ? "Activa el so" : "Silencia", (c) => (c.tipus === "video" || c.tipus === "audio") && (c.audio.silenciat = !on))} />
        </Fila>
        <PropAnimable clip={clip} prop="volum" etiqueta="Volum" min={-60} max={12} pas={0.5} decimals={1} unitat="dB" defecte={0} />
        <Fila etiqueta="Panoràmica" modificat={Math.abs(clip.audio.pan ?? 0) > 0.005} onRestableix={() => ed.canvia("Panoràmica", (x) => posaPanClip(x, clip.id, 0))}>
          <Lliscador label="Panoràmica" valor={clip.audio.pan ?? 0} min={-1} max={1} pas={0.01} decimals={2} format={(v) => (Math.abs(v) < 0.005 ? "C" : `${v < 0 ? "E" : "D"} ${Math.round(Math.abs(v) * 100)}`)} onChange={(v) => ed.canvia("Panoràmica", (x) => posaPanClip(x, clip.id, v), `p4-pan:${clip.id}`)} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Fosa d'entrada">
          <CampNumeric label="Fosa d'entrada" valor={clip.audio.fosaEntrada} min={0} max={10} pas={0.05} unitat="s" disabled={!editable} onChange={(v) => act("Fosa", (c) => (c.tipus === "video" || c.tipus === "audio") && (c.audio.fosaEntrada = v), "fe")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Fosa de sortida">
          <CampNumeric label="Fosa de sortida" valor={clip.audio.fosaSortida} min={0} max={10} pas={0.05} unitat="s" disabled={!editable} onChange={(v) => act("Fosa", (c) => (c.tipus === "video" || c.tipus === "audio") && (c.audio.fosaSortida = v), "fs")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        {!pista && (
          <Fila etiqueta="Rol" htmlFor={`rol-${clip.id}`}>
            <Seleccio
              id={`rol-${clip.id}`}
              label="Rol"
              valor={clip.audio.rol}
              opcions={[
                { id: "veu", nom: "Veu" },
                { id: "musica", nom: "Música" },
                { id: "efectes", nom: "Efectes" },
              ]}
              onChange={(v) => act("Rol", (c) => (c.tipus === "video" || c.tipus === "audio") && (c.audio.rol = v))}
            />
          </Fila>
        )}
      </Seccio>
      <Seccio titol="Efectes d'àudio" accio={<MenuAfegeixEfecteAudio canal={canal} />}>
        <CadenaEfectes canal={canal} />
      </Seccio>
      <SeccioSoroll clip={clip} />
      {clip.tipus === "audio" && <SeccioPreses clip={clip} />}
      {clip.tipus === "audio" && <SeccioRitme clip={clip} />}
      {pista && (
        <Seccio titol={`Pista · ${pista.nom}`}>
          <Fila etiqueta="Volum">
            <Lliscador label="Volum de la pista" valor={pista.volum} min={-30} max={12} pas={0.5} decimals={1} unitat="dB" onChange={(v) => ed.canvia("Volum de la pista", (x) => actualitzaPistaAudio(x, pista.id, { volum: v }), `pv:${pista.id}`)} onFinal={() => ed.tancaGrup()} />
          </Fila>
          <div className="pt-2">
            <BotoText onClick={() => dialegs.obre("p4.mesclador")}>
              <SlidersHorizontal size={12} aria-hidden /> Mesclador
            </BotoText>
          </div>
        </Seccio>
      )}
    </>
  );
}
