"use client";

/**
 * Pestanya esquerra «Muntatge» (C3, C8, C9, C13, C14): marques In/Out de font
 * i de seqüència amb insert (,) i overwrite (.) de 3/4 punts, reemplaçar,
 * enllaçar/desenllaçar i talls J/L, agrupar, i accés als diàlegs de congelat
 * amb zoom i pantalla dividida. També els diàlegs registrats.
 */

import { useState } from "react";
import { aplicaPantallaDividida, congelaAmbZoom, type FormaDestacat } from "@/lib/altaveu/accions/muntatge";
import { FORMATS } from "@/lib/altaveu/base";
import { trobaClip } from "@/lib/altaveu/edicio";
import { PLANTILLES_DIVIDIDA, caixesAmbSeparacio } from "@/lib/altaveu/muntatge/dividida";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import type { DialegReg, PestanyaEsquerra } from "../registre/tipus";
import { Avis, BotoPrimari, BotoText, CampColor, CampNumeric, CapcaleraPanell, FOCUS, Fila, Interruptor, Seccio, Segmentat, Seleccio } from "../ui";
import {
  agrupaSeleccionats,
  desagrupaSeleccionats,
  desenllacaSeleccionats,
  desniaSeleccionat,
  editaAmbMarques,
  enllacaSeleccionats,
  marcaFont,
  marcaSeq,
  netejaMarques,
  niaSeleccionats,
  reemplacaSeleccionat,
  separaAudioSeleccionat,
  tallJLSeleccionat,
} from "./accions";
import { posaEstatMuntatge, useEstatMuntatge } from "./estat";

const tc = (t: number | null) => (t == null ? "—" : formatTC(t, 2));

function PestanyaMuntatge() {
  const c = useEditor();
  const m = useEstatMuntatge();
  const sel = c.seleccio.length === 1 ? trobaClip(c.e, c.seleccio[0])?.clip ?? null : null;
  const recursos = Array.from(c.recursos.values()).filter((r) => r.tipus === "VIDEO" || r.tipus === "AUDIO" || r.tipus === "IMATGE");
  const n = [m.font.in, m.font.out, m.seq.in, m.seq.out].filter((x) => x != null).length;
  const ed = c.editable;
  return (
    <div className="flex flex-col min-h-0 h-full overflow-y-auto">
      <CapcaleraPanell titol="Muntatge" />
      <Seccio titol="Font i marques (3/4 punts)">
        <Fila etiqueta="Font">
          <Seleccio
            label="Recurs font"
            valor={m.font.recursId ?? ""}
            opcions={[{ id: "", nom: "Tria un recurs…" }, ...recursos.map((r) => ({ id: r.id, nom: r.nom }))]}
            onChange={(v) => posaEstatMuntatge({ font: { recursId: v || null, in: null, out: null } })}
          />
        </Fila>
        <Fila etiqueta="Font In/Out">
          <span className="font-mono text-[11px] text-studio-text-2 flex-1">
            {tc(m.font.in)} → {tc(m.font.out)}
          </span>
          <BotoText onClick={() => marcaFont(c, "in")} title="Maj+I">
            In
          </BotoText>
          <BotoText onClick={() => marcaFont(c, "out")} title="Maj+O">
            Out
          </BotoText>
        </Fila>
        <Fila etiqueta="Seq. In/Out">
          <span className="font-mono text-[11px] text-studio-text-2 flex-1">
            {tc(m.seq.in)} → {tc(m.seq.out)}
          </span>
          <BotoText onClick={() => marcaSeq(c, "in")} title="Alt+I">
            In
          </BotoText>
          <BotoText onClick={() => marcaSeq(c, "out")} title="Alt+O">
            Out
          </BotoText>
        </Fila>
        {n === 4 && (
          <Fila etiqueta="4 punts">
            <Segmentat
              label="Si les durades no coincideixen"
              valor={m.ajust4}
              opcions={[
                { id: "velocitat", nom: "Ajusta la velocitat" },
                { id: "retalla", nom: "Retalla la font" },
              ]}
              onChange={(v) => posaEstatMuntatge({ ajust4: v })}
            />
          </Fila>
        )}
        <div className="flex flex-wrap gap-4 pt-4">
          <BotoPrimari disabled={!ed || !m.font.recursId} onClick={() => editaAmbMarques(c, "insert")} title="Insereix amb ripple (,)">
            Insereix ,
          </BotoPrimari>
          <BotoText disabled={!ed || !m.font.recursId} onClick={() => editaAmbMarques(c, "overwrite")} title="Sobreescriu (.)">
            Sobreescriu .
          </BotoText>
          <BotoText disabled={!ed || !sel} onClick={() => reemplacaSeleccionat(c)} title="Reemplaça el clip seleccionat amb la font (conserva la durada i els efectes)">
            Reemplaça
          </BotoText>
          <BotoText onClick={netejaMarques}>Neteja</BotoText>
        </div>
        <p className="text-[10px] text-studio-text-3">Sense marques de seqüència, el clip va al capçal. Amb un clip seleccionat, a la seva pista.</p>
      </Seccio>
      <Seccio titol="Enllaços i talls J/L">
        <div className="flex flex-wrap gap-4">
          <BotoText disabled={!ed || sel?.tipus !== "video"} onClick={() => separaAudioSeleccionat(c)}>
            Separa l&apos;àudio
          </BotoText>
          <BotoText disabled={!ed || c.seleccio.length < 2} onClick={() => enllacaSeleccionats(c)}>
            Enllaça
          </BotoText>
          <BotoText disabled={!ed || !c.seleccio.length} onClick={() => desenllacaSeleccionats(c)}>
            Desenllaça
          </BotoText>
        </div>
        <div className="flex flex-wrap gap-4">
          <BotoText disabled={!ed || sel?.tipus !== "video"} onClick={() => tallJLSeleccionat(c, "J", 0.5)} title="L'àudio del clip entra 0,5 s abans (Alt+J)">
            Tall J
          </BotoText>
          <BotoText disabled={!ed || sel?.tipus !== "video"} onClick={() => tallJLSeleccionat(c, "L", 0.5)} title="L'àudio del clip continua 0,5 s després (Alt+L)">
            Tall L
          </BotoText>
        </div>
        <p className="text-[10px] text-studio-text-3">A la línia de temps, l&apos;eina «Tall J/L» (U) arrossega només el punt d&apos;edició de l&apos;àudio enllaçat.</p>
      </Seccio>
      <Seccio titol="Grups i seqüències">
        <div className="flex flex-wrap gap-4">
          <BotoText disabled={!ed || c.seleccio.length < 2} onClick={() => agrupaSeleccionats(c)} title="Mod+G">
            Agrupa
          </BotoText>
          <BotoText disabled={!ed || !c.seleccio.length} onClick={() => desagrupaSeleccionats(c)} title="Mod+Maj+G">
            Desagrupa
          </BotoText>
          <BotoText disabled={!ed || !c.seleccio.length} onClick={() => niaSeleccionats(c)} title="Alt+N">
            Nia
          </BotoText>
          <BotoText disabled={!ed || sel?.tipus !== "sequencia"} onClick={() => desniaSeleccionat(c)}>
            Desnia
          </BotoText>
        </div>
      </Seccio>
      <Seccio titol="Composició">
        <div className="flex flex-wrap gap-4">
          <BotoText disabled={!ed || sel?.tipus !== "video"} onClick={() => c.dialegs.obre("p3.congela-zoom")}>
            Congela amb zoom…
          </BotoText>
          <BotoText disabled={!ed || c.seleccio.length < 2} onClick={() => c.dialegs.obre("p3.pantalla-dividida")}>
            Pantalla dividida…
          </BotoText>
        </div>
      </Seccio>
    </div>
  );
}

export const PESTANYA_MUNTATGE: PestanyaEsquerra = { id: "p3.muntatge", nom: "Muntatge", ordre: 75, Component: PestanyaMuntatge };

// ─── Diàlegs ──────────────────────────────────────────────────────────────────

function Marc({ titol, onTanca, children }: { titol: string; onTanca: () => void; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titol} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onTanca}>
      <div className="w-[380px] max-w-[calc(100vw-32px)] bg-studio-2 border border-studio-line rounded-[6px] shadow-xl" onClick={(ev) => ev.stopPropagation()}>
        <CapcaleraPanell titol={titol} />
        <div className="p-12 space-y-6">{children}</div>
      </div>
    </div>
  );
}

function DialegCongelaZoom({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const [durada, setDurada] = useState(3);
  const [zoom, setZoom] = useState(1.8);
  const [x, setX] = useState(0.5);
  const [y, setY] = useState(0.4);
  const [forma, setForma] = useState<FormaDestacat | "cap">("cercle");
  const [color, setColor] = useState("#FACC15");
  const sel = c.seleccio.length === 1 ? trobaClip(c.e, c.seleccio[0])?.clip : null;
  const aplica = () => {
    if (!sel || sel.tipus !== "video") return;
    let nou: string | null = null;
    c.ed.canvia("Congela amb zoom", (e) => {
      const r = congelaAmbZoom(e, sel.id, c.rep.t, { format: c.format, durada, zoom, punt: { x, y }, destacat: forma === "cap" ? null : { forma, color } });
      nou = r.fotogramaId;
      return r.e;
    });
    if (nou) c.selecciona([nou]);
    else c.avisa("El capçal ha de ser dins del clip de vídeo seleccionat", "error");
    onTanca();
  };
  return (
    <Marc titol="Congela amb zoom i destacat" onTanca={onTanca}>
      {(!sel || sel.tipus !== "video") && <Avis error>Selecciona un clip de vídeo i posa el capçal al fotograma.</Avis>}
      <Fila etiqueta="Durada">
        <CampNumeric label="Durada" valor={durada} min={0.5} max={30} pas={0.1} unitat="s" onChange={setDurada} />
      </Fila>
      <Fila etiqueta="Zoom">
        <CampNumeric label="Zoom" valor={zoom} min={1} max={4} pas={0.05} unitat="×" onChange={setZoom} />
      </Fila>
      <Fila etiqueta="Punt X / Y">
        <CampNumeric label="Punt X" valor={x} min={0} max={1} pas={0.01} onChange={setX} />
        <CampNumeric label="Punt Y" valor={y} min={0} max={1} pas={0.01} onChange={setY} />
      </Fila>
      <Fila etiqueta="Destacat">
        <Segmentat
          label="Forma del destacat"
          valor={forma}
          opcions={[
            { id: "cap", nom: "Cap" },
            { id: "cercle", nom: "Cercle" },
            { id: "rectangle", nom: "Requadre" },
            { id: "subratllat", nom: "Subratllat" },
          ]}
          onChange={setForma}
        />
      </Fila>
      {forma !== "cap" && (
        <Fila etiqueta="Color">
          <CampColor label="Color del destacat" valor={color} onChange={setColor} />
        </Fila>
      )}
      <div className="flex justify-end gap-6">
        <BotoText onClick={onTanca}>Cancel·la</BotoText>
        <BotoPrimari onClick={aplica} disabled={!sel || sel.tipus !== "video"}>
          Congela
        </BotoPrimari>
      </div>
    </Marc>
  );
}

function DialegPantallaDividida({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const n = Math.min(4, c.seleccio.length);
  const disponibles = PLANTILLES_DIVIDIDA.filter((p) => p.panells === n || (n > 4 && p.panells === 4));
  const [plantilla, setPlantilla] = useState(disponibles.find((p) => p.formats.includes(c.format))?.id ?? disponibles[0]?.id ?? "2-files");
  const [separacio, setSeparacio] = useState(16);
  const [marge, setMarge] = useState(0);
  const [gruix, setGruix] = useState(6);
  const [radi, setRadi] = useState(24);
  const [color, setColor] = useState("#FFFFFF");
  const [animada, setAnimada] = useState(true);
  const pl = PLANTILLES_DIVIDIDA.find((p) => p.id === plantilla);
  const F = FORMATS[c.format];
  const aplica = () => {
    c.ed.canvia("Pantalla dividida", (e) =>
      aplicaPantallaDividida(
        e,
        c.seleccio,
        plantilla,
        (rid) => {
          const r = rid ? c.metes.get(rid) : null;
          return { w: r?.amplada || F.w, h: r?.alcada || F.h };
        },
        { format: c.format, separacio, marge, vora: gruix > 0 || radi > 0 ? { gruix, radi, color } : null, animacio: animada ? 0.5 : 0 },
      ),
    );
    onTanca();
  };
  const escala = 120 / Math.max(F.w, F.h);
  return (
    <Marc titol="Pantalla dividida" onTanca={onTanca}>
      {n < 2 && <Avis error>Selecciona entre 2 i 4 clips visuals.</Avis>}
      <div className="flex flex-wrap gap-6" role="radiogroup" aria-label="Plantilla">
        {disponibles.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === plantilla}
            title={p.nom}
            onClick={() => setPlantilla(p.id)}
            className={`p-4 rounded-[4px] border ${p.id === plantilla ? "border-accent" : "border-studio-line"} ${FOCUS}`}
          >
            <svg width={F.w * escala} height={F.h * escala} aria-hidden>
              <rect width="100%" height="100%" fill="#141414" />
              {caixesAmbSeparacio(p, c.format, separacio, marge).map((b, i) => (
                <rect key={i} x={(b.cx - b.w / 2) * F.w * escala} y={(b.cy - b.h / 2) * F.h * escala} width={b.w * F.w * escala} height={b.h * F.h * escala} rx={radi * escala} fill="#3A3A3A" stroke={gruix > 0 ? color : "none"} strokeWidth={Math.max(0.5, gruix * escala)} />
              ))}
            </svg>
          </button>
        ))}
      </div>
      {pl && <p className="text-[11px] text-studio-text-2">{pl.nom}</p>}
      <Fila etiqueta="Separació">
        <CampNumeric label="Separació" valor={separacio} min={0} max={200} pas={1} decimals={0} unitat="px" onChange={setSeparacio} />
      </Fila>
      <Fila etiqueta="Marge">
        <CampNumeric label="Marge" valor={marge} min={0} max={200} pas={1} decimals={0} unitat="px" onChange={setMarge} />
      </Fila>
      <Fila etiqueta="Vora">
        <CampNumeric label="Gruix de la vora" valor={gruix} min={0} max={60} pas={1} decimals={0} unitat="px" onChange={setGruix} />
        <CampNumeric label="Radi" valor={radi} min={0} max={200} pas={1} decimals={0} unitat="px" onChange={setRadi} />
      </Fila>
      <Fila etiqueta="Color">
        <CampColor label="Color de la vora" valor={color} onChange={setColor} />
      </Fila>
      <Fila etiqueta="Entrada animada">
        <Interruptor label="Entrada animada" actiu={animada} onChange={setAnimada} />
      </Fila>
      <div className="flex justify-end gap-6">
        <BotoText onClick={onTanca}>Cancel·la</BotoText>
        <BotoPrimari onClick={aplica} disabled={n < 2}>
          Aplica
        </BotoPrimari>
      </div>
    </Marc>
  );
}

export const DIALEG_CONGELA_ZOOM: DialegReg = { id: "p3.congela-zoom", Component: DialegCongelaZoom };
export const DIALEG_PANTALLA_DIVIDIDA: DialegReg = { id: "p3.pantalla-dividida", Component: DialegPantallaDividida };
