"use client";

/**
 * Inspector de les capes P5 (pestanya amb el nom del tipus): forma (E6),
 * gràfic de dades i comptadors (E2, E10), adhesiu animat (E3), document (E8)
 * i targeta (E9). Els canvis passen pel zod del registre de capes.
 */

import { Minus, Plus } from "lucide-react";
import { FONTS, type FontId } from "@/lib/altaveu/base";
import { actualitzaPropsCapa, creaCampDeClip } from "@/lib/altaveu/accions/grafics";
import { tipusCapa } from "@/lib/altaveu/capes";
import type { PropsDocument } from "@/lib/altaveu/capes/document";
import type { PropsForma } from "@/lib/altaveu/capes/forma";
import { esComptadorTemps, propsGraficDe, type PropsGraficDades, type SentitVot } from "@/lib/altaveu/capes/grafic-dades";
import { COLECCIO_LOTTIE } from "@/lib/altaveu/capes/lottie/coleccio";
import type { PropsLottie } from "@/lib/altaveu/capes/lottie";
import { NOMS_VOT } from "@/lib/altaveu/capes/pintura/grafic-dades";
import type { PropsTargeta } from "@/lib/altaveu/capes/targeta";
import { FORMES, GRAFICS_DADES, NOMS_FORMES, NOMS_GRAFICS_DADES, NOMS_PLANTILLES_TARGETA, PLANTILLES_TARGETA } from "@/lib/altaveu/cataleg/grafics";
import type { ClipCapa } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { BotoIcona, BotoText, CampColor, CampNumeric, CampText, Fila, Interruptor, Lliscador, Seccio, Seleccio } from "../ui";
import { useActius } from "./comuns";

type Posa<P> = (canvi: Partial<P> | ((p: P) => P), clau?: string) => void;

function usePosa<P>(clip: ClipCapa): Posa<P> {
  const { ed } = useEditor();
  return (canvi, clau) =>
    ed.canvia(
      "Propietats de la capa",
      (e) => actualitzaPropsCapa(e, clip.id, (p) => (typeof canvi === "function" ? (canvi as (x: P) => P)(p as unknown as P) : { ...p, ...canvi }) as unknown as Record<string, unknown>),
      clau ? `${clip.id}:${clau}` : undefined,
    );
}

const OPCIONS_FONT = (Object.values(FONTS) as Array<(typeof FONTS)[FontId]>).map((f) => ({ id: f.id, nom: f.label }));

function Mida<P extends { w: number; h: number }>({ p, posa }: { p: P; posa: Posa<P> }) {
  return (
    <Fila etiqueta="Mida">
      <CampNumeric label="Amplada" valor={p.w} min={2} max={4000} pas={1} decimals={0} unitat="px" ample="w-[80px]" onChange={(v) => posa({ w: v } as Partial<P>, "w")} />
      <CampNumeric label="Alçada" valor={p.h} min={2} max={4000} pas={1} decimals={0} unitat="px" ample="w-[80px]" onChange={(v) => posa({ h: v } as Partial<P>, "h")} />
    </Fila>
  );
}

// ─── Forma (E6) ───────────────────────────────────────────────────────────────

function EditorForma({ clip }: { clip: ClipCapa }) {
  const p = clip.props as unknown as PropsForma;
  const posa = usePosa<PropsForma>(clip);
  const tancada = p.forma !== "linia" && p.forma !== "fletxa" && !(p.forma === "cami" && !p.tancat);
  return (
    <>
      <Seccio titol="Forma">
        <Fila etiqueta="Tipus">
          <Seleccio label="Forma" valor={p.forma} opcions={FORMES.map((f) => ({ id: f, nom: NOMS_FORMES[f] }))} onChange={(v) => posa({ forma: v })} />
        </Fila>
        <Mida p={p} posa={posa} />
        {(p.forma === "poligon" || p.forma === "estrella") && (
          <Fila etiqueta={p.forma === "estrella" ? "Puntes" : "Costats"}>
            <CampNumeric label="Costats" valor={p.costats ?? (p.forma === "estrella" ? 5 : 6)} min={3} max={16} pas={1} decimals={0} onChange={(v) => posa({ costats: Math.round(v) }, "costats")} />
          </Fila>
        )}
        {p.forma === "estrella" && (
          <Fila etiqueta="Interior">
            <Lliscador label="Radi interior" valor={p.interior ?? 0.45} min={0.1} max={0.95} pas={0.01} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={(v) => posa({ interior: v }, "interior")} />
          </Fila>
        )}
        {p.forma === "fletxa" && (
          <Fila etiqueta="Puntes">
            <Seleccio label="Puntes de la fletxa" valor={p.puntes ?? "final"} opcions={[{ id: "final", nom: "Al final" }, { id: "inici", nom: "A l'inici" }, { id: "dues", nom: "Totes dues" }]} onChange={(v) => posa({ puntes: v })} />
          </Fila>
        )}
        {p.forma === "cami" && (
          <Fila etiqueta="Tancat">
            <Interruptor label="Camí tancat" actiu={!!p.tancat} onChange={(v) => posa({ tancat: v })} />
          </Fila>
        )}
        {(p.forma === "rectangle" || p.forma === "poligon" || p.forma === "estrella") && (
          <Fila etiqueta="Arrodoniment">
            <CampNumeric label="Arrodoniment" valor={p.radi} min={0} max={2000} pas={1} decimals={0} unitat="px" onChange={(v) => posa({ radi: v }, "radi")} />
          </Fila>
        )}
      </Seccio>
      <Seccio titol="Farciment i traç">
        {tancada && (
          <>
            <Fila etiqueta="Farciment">
              <Interruptor label="Farciment" actiu={!!p.farciment} onChange={(v) => posa({ farciment: v ? (p.farciment ?? "#FACC15") : null })} />
              {p.farciment && <CampColor label="Color del farciment" valor={p.farciment} onChange={(v) => posa({ farciment: v }, "farciment")} />}
            </Fila>
            {p.farciment && (
              <Fila etiqueta="Opacitat">
                <Lliscador label="Opacitat del farciment" valor={p.opacitatFarciment} min={0} max={1} pas={0.01} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={(v) => posa({ opacitatFarciment: v }, "opf")} />
              </Fila>
            )}
          </>
        )}
        <Fila etiqueta="Traç">
          <Interruptor label="Traç" actiu={!!p.contorn} onChange={(v) => posa({ contorn: v ? (p.contorn ?? "#FFFFFF") : null, gruix: v && !p.gruix ? 8 : p.gruix })} />
          {p.contorn && <CampColor label="Color del traç" valor={p.contorn} onChange={(v) => posa({ contorn: v }, "contorn")} />}
        </Fila>
        {p.contorn && (
          <Fila etiqueta="Gruix">
            <CampNumeric label="Gruix del traç" valor={p.gruix} min={0} max={200} pas={0.5} decimals={1} unitat="px" onChange={(v) => posa({ gruix: v }, "gruix")} />
          </Fila>
        )}
        <Fila etiqueta="Discontinu">
          <Interruptor label="Traç discontinu" actiu={!!p.discontinu} onChange={(v) => posa({ discontinu: v })} />
        </Fila>
      </Seccio>
      <Seccio titol="Traç animat">
        <Fila etiqueta="Es dibuixa">
          <Interruptor label="El traç es dibuixa" actiu={!!p.dibuixa} onChange={(v) => posa({ dibuixa: v ? { durada: 1, retard: 0, farcimentDespres: tancada } : null })} />
        </Fila>
        {p.dibuixa && (
          <>
            <Fila etiqueta="Durada">
              <CampNumeric label="Durada del traç" valor={p.dibuixa.durada} min={0.05} max={20} pas={0.05} decimals={2} unitat="s" onChange={(v) => posa((x) => ({ ...x, dibuixa: { ...x.dibuixa!, durada: v } }), "dd")} />
            </Fila>
            <Fila etiqueta="Retard">
              <CampNumeric label="Retard del traç" valor={p.dibuixa.retard} min={0} max={20} pas={0.05} decimals={2} unitat="s" onChange={(v) => posa((x) => ({ ...x, dibuixa: { ...x.dibuixa!, retard: v } }), "dr")} />
            </Fila>
            {tancada && (
              <Fila etiqueta="Farciment després">
                <Interruptor label="El farciment apareix després del traç" actiu={p.dibuixa.farcimentDespres} onChange={(v) => posa((x) => ({ ...x, dibuixa: { ...x.dibuixa!, farcimentDespres: v } }))} />
              </Fila>
            )}
          </>
        )}
      </Seccio>
    </>
  );
}

// ─── Gràfic de dades (E2, E10) ────────────────────────────────────────────────

function EditorGraficDades({ clip }: { clip: ClipCapa }) {
  const p = clip.props as unknown as PropsGraficDades;
  const posa = usePosa<PropsGraficDades>(clip);
  const temps = esComptadorTemps(p.tipus);
  const ambDades = p.tipus === "columnes" || p.tipus === "barres" || p.tipus === "donut" || p.tipus === "pastis";
  const xifra = p.tipus === "comptador" || p.tipus === "percentatge";
  return (
    <>
      <Seccio titol="Gràfic">
        <Fila etiqueta="Tipus">
          <Seleccio
            label="Tipus de gràfic"
            valor={p.tipus}
            opcions={GRAFICS_DADES.map((g) => ({ id: g, nom: NOMS_GRAFICS_DADES[g] }))}
            onChange={(v) => posa((x) => ({ ...propsGraficDe(v), dades: x.dades, paleta: x.paleta, colorText: x.colorText, fons: x.fons, opacitatFons: x.opacitatFons, font: x.font, fontActiu: x.fontActiu, titol: x.titol || propsGraficDe(v).titol, votacio: x.votacio ?? propsGraficDe(v).votacio }))}
          />
        </Fila>
        <Fila etiqueta="Títol">
          <CampText label="Títol" valor={p.titol} onChange={(v) => posa({ titol: v }, "titol")} />
        </Fila>
        <Mida p={p} posa={posa} />
      </Seccio>
      {ambDades && (
        <Seccio titol="Dades" accio={p.dades.length < 16 ? <BotoIcona icona={Plus} label="Afegeix una dada" onClick={() => posa((x) => ({ ...x, dades: [...x.dades, { etiqueta: `Dada ${x.dades.length + 1}`, valor: 10, color: null }] }))} /> : undefined}>
          {p.dades.map((d, i) => (
            <div key={i} className="flex items-center gap-4 min-h-28">
              <CampText label={`Etiqueta ${i + 1}`} valor={d.etiqueta} onChange={(v) => posa((x) => ({ ...x, dades: x.dades.map((y, j) => (j === i ? { ...y, etiqueta: v } : y)) }), `de${i}`)} />
              <CampNumeric label={`Valor ${i + 1}`} valor={d.valor} pas={1} decimals={p.decimals} ample="w-[72px]" onChange={(v) => posa((x) => ({ ...x, dades: x.dades.map((y, j) => (j === i ? { ...y, valor: v } : y)) }), `dv${i}`)} />
              <CampColor label={`Color ${i + 1}`} valor={d.color ?? p.paleta[i % p.paleta.length]} onChange={(v) => posa((x) => ({ ...x, dades: x.dades.map((y, j) => (j === i ? { ...y, color: v } : y)) }), `dc${i}`)} />
              <BotoIcona icona={Minus} label="Treu la dada" onClick={() => posa((x) => ({ ...x, dades: x.dades.filter((_, j) => j !== i) }))} />
            </div>
          ))}
        </Seccio>
      )}
      {xifra && (
        <Seccio titol="Xifra">
          <Fila etiqueta="De">
            <CampNumeric label="Valor inicial" valor={p.de} pas={1} decimals={p.decimals} onChange={(v) => posa({ de: v }, "de")} />
          </Fila>
          <Fila etiqueta="A">
            <CampNumeric label="Valor final" valor={p.a} pas={1} decimals={p.decimals} onChange={(v) => posa({ a: v }, "a")} />
          </Fila>
        </Seccio>
      )}
      {p.tipus === "votacio" && p.votacio && (
        <Seccio titol="Votació">
          <Fila etiqueta="Punt">
            <CampText label="Punt votat" valor={p.votacio.punt} onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, punt: v } }), "vp")} />
          </Fila>
          <Fila etiqueta="Resultat">
            <Seleccio label="Resultat" valor={p.votacio.resultat} opcions={[{ id: "APROVAT", nom: "Aprovada" }, { id: "REBUTJAT", nom: "Rebutjada" }, { id: "RETIRAT", nom: "Retirada" }, { id: "ALTRE", nom: "Sense resultat" }]} onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, resultat: v } }))} />
          </Fila>
          {p.votacio.grups.map((g, i) => (
            <div key={i} className="flex items-center gap-4 min-h-28">
              <CampColor label={`Color de ${g.nom}`} valor={g.color} onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: x.votacio!.grups.map((y, j) => (j === i ? { ...y, color: v } : y)) } }), `gc${i}`)} />
              <CampText label={`Grup ${i + 1}`} valor={g.nom} onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: x.votacio!.grups.map((y, j) => (j === i ? { ...y, nom: v } : y)) } }), `gn${i}`)} />
              <Seleccio<SentitVot> label={`Vot de ${g.nom}`} className="w-[96px] shrink-0" valor={g.vot} opcions={(Object.keys(NOMS_VOT) as SentitVot[]).map((k) => ({ id: k, nom: NOMS_VOT[k] }))} onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: x.votacio!.grups.map((y, j) => (j === i ? { ...y, vot: v } : y)) } }))} />
              <CampNumeric label={`Vots de ${g.nom}`} valor={g.vots ?? 1} min={0} max={100} pas={1} decimals={0} ample="w-[48px]" onChange={(v) => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: x.votacio!.grups.map((y, j) => (j === i ? { ...y, vots: Math.round(v) } : y)) } }), `gv${i}`)} />
              <BotoIcona icona={Minus} label="Treu el grup" onClick={() => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: x.votacio!.grups.filter((_, j) => j !== i) } }))} />
            </div>
          ))}
          {p.votacio.grups.length < 20 && <BotoText onClick={() => posa((x) => ({ ...x, votacio: { ...x.votacio!, grups: [...x.votacio!.grups, { nom: "Grup", color: "#64748B", vot: "FAVOR", vots: 1 }] } }))}>Afegeix un grup</BotoText>}
        </Seccio>
      )}
      {temps && p.temps && (
        <Seccio titol="Temps">
          {p.tipus === "rellotge" ? (
            <Fila etiqueta="Hora">
              <CampNumeric label="Hora d'inici" valor={(p.temps.hora ?? 0) / 3600} min={0} max={23.99} pas={1 / 60} decimals={2} unitat="h" onChange={(v) => posa((x) => ({ ...x, temps: { ...x.temps!, hora: Math.round(v * 3600) } }), "hora")} />
            </Fila>
          ) : (
            <Fila etiqueta={p.tipus === "compte-enrere" ? "Des de" : "Inici"}>
              <CampNumeric label="Temps inicial" valor={p.temps.inici} min={0} max={36000} pas={1} decimals={0} unitat="s" onChange={(v) => posa((x) => ({ ...x, temps: { ...x.temps!, inici: v } }), "ti")} />
            </Fila>
          )}
          {p.tipus === "intervencio" && (
            <Fila etiqueta="Temps assignat">
              <CampNumeric label="Temps assignat" valor={p.temps.limit} min={0} max={36000} pas={1} decimals={0} unitat="s" onChange={(v) => posa((x) => ({ ...x, temps: { ...x.temps!, limit: v } }), "tl")} />
            </Fila>
          )}
          {p.tipus !== "rellotge" && (
            <Fila etiqueta="Format">
              <Seleccio label="Format del temps" valor={p.temps.format} opcions={[{ id: "mm:ss", nom: "m:ss" }, { id: "mm:ss,d", nom: "m:ss,d" }, { id: "hh:mm:ss", nom: "h:mm:ss" }, { id: "ss", nom: "s" }]} onChange={(v) => posa((x) => ({ ...x, temps: { ...x.temps!, format: v } }))} />
            </Fila>
          )}
          <Fila etiqueta="Color d'avís">
            <CampColor label="Color d'avís" valor={p.temps.colorAvis} onChange={(v) => posa((x) => ({ ...x, temps: { ...x.temps!, colorAvis: v } }), "ta")} />
          </Fila>
        </Seccio>
      )}
      <Seccio titol="Estil" obert={false}>
        <Fila etiqueta="Font">
          <Seleccio label="Font" valor={p.font} opcions={OPCIONS_FONT} onChange={(v) => posa({ font: v })} />
        </Fila>
        <Fila etiqueta="Text">
          <CampColor label="Color del text" valor={p.colorText} onChange={(v) => posa({ colorText: v }, "ct")} />
        </Fila>
        <Fila etiqueta="Fons">
          <Interruptor label="Fons" actiu={!!p.fons} onChange={(v) => posa({ fons: v ? (p.fons ?? "#141414") : null })} />
          {p.fons && <CampColor label="Color del fons" valor={p.fons} onChange={(v) => posa({ fons: v }, "fons")} />}
        </Fila>
        {!temps && (
          <>
            <Fila etiqueta="Prefix / sufix">
              <CampText label="Prefix" valor={p.prefix} onChange={(v) => posa({ prefix: v }, "pre")} />
              <CampText label="Sufix" valor={p.sufix} onChange={(v) => posa({ sufix: v }, "suf")} />
            </Fila>
            <Fila etiqueta="Decimals">
              <CampNumeric label="Decimals" valor={p.decimals} min={0} max={3} pas={1} decimals={0} onChange={(v) => posa({ decimals: Math.round(v) })} />
            </Fila>
            <Fila etiqueta="Animació">
              <CampNumeric label="Durada de l'animació" valor={p.durAnim} min={0} max={10} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa({ durAnim: v }, "da")} />
              <CampNumeric label="Retard escalonat" valor={p.retard} min={0} max={2} pas={0.01} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa({ retard: v }, "re")} />
            </Fila>
            {ambDades && (
              <Fila etiqueta="Valors">
                <Interruptor label="Mostra els valors" actiu={p.mostraValors} onChange={(v) => posa({ mostraValors: v })} />
              </Fila>
            )}
          </>
        )}
      </Seccio>
    </>
  );
}

// ─── Lottie (E3) ──────────────────────────────────────────────────────────────

function EditorLottie({ clip }: { clip: ClipCapa }) {
  const p = clip.props as unknown as PropsLottie;
  const posa = usePosa<PropsLottie>(clip);
  const actius = useActius("LOTTIE");
  const opcions = [...COLECCIO_LOTTIE.map((x) => ({ id: `coleccio:${x.id}`, nom: x.nom })), ...(actius.data ?? []).map((a) => ({ id: `actiu:${a.id}`, nom: a.nom }))];
  return (
    <Seccio titol="Adhesiu animat">
      <Fila etiqueta="Animació">
        <Seleccio label="Animació" valor={`${p.origen}:${p.ref}`} opcions={opcions} onChange={(v) => {
          const [origen, ...ref] = v.split(":");
          posa({ origen: origen as PropsLottie["origen"], ref: ref.join(":") });
        }} />
      </Fila>
      <Mida p={p} posa={posa} />
      <Fila etiqueta="Velocitat">
        <Lliscador label="Velocitat" valor={p.velocitat} min={0.1} max={4} pas={0.05} decimals={2} unitat="×" onChange={(v) => posa({ velocitat: v }, "vel")} />
      </Fila>
      <Fila etiqueta="Bucle">
        <Interruptor label="Bucle" actiu={p.bucle} onChange={(v) => posa({ bucle: v })} />
      </Fila>
      <Fila etiqueta="Recoloreja">
        <Interruptor label="Recoloreja" actiu={!!p.color} onChange={(v) => posa({ color: v ? "#FFFFFF" : null })} />
        {p.color && <CampColor label="Color" valor={p.color} onChange={(v) => posa({ color: v }, "col")} />}
      </Fila>
    </Seccio>
  );
}

// ─── Document (E8) ────────────────────────────────────────────────────────────

function EditorDocument({ clip }: { clip: ClipCapa }) {
  const p = clip.props as unknown as PropsDocument;
  const posa = usePosa<PropsDocument>(clip);
  const { rep } = useEditor();
  const vista = (k: "de" | "a") => (
    <>
      <Fila etiqueta={k === "de" ? "Vista inicial" : "Vista final"}>
        <CampNumeric label={`${k} centre X`} valor={p.zoom[k].x * 100} min={0} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, zoom: { ...x.zoom, [k]: { ...x.zoom[k], x: v / 100 } } }), `${k}x`)} />
        <CampNumeric label={`${k} centre Y`} valor={p.zoom[k].y * 100} min={0} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, zoom: { ...x.zoom, [k]: { ...x.zoom[k], y: v / 100 } } }), `${k}y`)} />
        <CampNumeric label={`${k} zoom`} valor={p.zoom[k].escala} min={0.5} max={12} pas={0.05} decimals={2} unitat="×" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, zoom: { ...x.zoom, [k]: { ...x.zoom[k], escala: v } } }), `${k}e`)} />
      </Fila>
    </>
  );
  const r = p.ressaltat;
  return (
    <>
      <Seccio titol="Document">
        <Fila etiqueta="Pàgina">
          <span className="text-[12px] text-studio-text-2 truncate">{p.nom ? `${p.nom} · p. ${p.pagina}` : `p. ${p.pagina}`}</span>
        </Fila>
        <Mida p={p} posa={posa} />
        <Fila etiqueta="Fons">
          <CampColor label="Fons" valor={p.fons ?? "#FFFFFF"} onChange={(v) => posa({ fons: v }, "fons")} />
        </Fila>
        <Fila etiqueta="Arrodoniment">
          <CampNumeric label="Arrodoniment" valor={p.radi} min={0} max={200} pas={1} decimals={0} unitat="px" onChange={(v) => posa({ radi: v }, "radi")} />
        </Fila>
        <Fila etiqueta="Ombra">
          <Interruptor label="Ombra" actiu={p.ombra} onChange={(v) => posa({ ombra: v })} />
        </Fila>
      </Seccio>
      <Seccio titol="Zoom i panoràmica">
        {vista("de")}
        {vista("a")}
        <Fila etiqueta="Temps">
          <CampNumeric label="Inici del zoom" valor={p.zoom.inici} min={0} max={600} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa((x) => ({ ...x, zoom: { ...x.zoom, inici: v } }), "zi")} opcions={[{ nom: "Al capçal", fes: () => posa((x) => ({ ...x, zoom: { ...x.zoom, inici: Math.max(0, rep.t - clip.inici) } })) }]} />
          <CampNumeric label="Durada del zoom" valor={p.zoom.durada} min={0} max={600} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa((x) => ({ ...x, zoom: { ...x.zoom, durada: v } }), "zd")} />
        </Fila>
      </Seccio>
      <Seccio titol="Ressaltat">
        <Fila etiqueta="Actiu">
          <Interruptor label="Ressaltat" actiu={!!r} onChange={(v) => posa({ ressaltat: v ? { x: 0.1, y: 0.3, w: 0.8, h: 0.08, color: "#FACC15", mode: "marcador", aparicio: 1, durada: 0.6 } : null })} />
        </Fila>
        {r && (
          <>
            <Fila etiqueta="Mode">
              <Seleccio label="Mode del ressaltat" valor={r.mode} opcions={[{ id: "marcador", nom: "Marcador" }, { id: "marc", nom: "Marc" }, { id: "focus", nom: "Focus" }]} onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, mode: v } }))} />
            </Fila>
            <Fila etiqueta="Posició">
              <CampNumeric label="Ressaltat X" valor={r.x * 100} min={0} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, x: v / 100 } }), "rx")} />
              <CampNumeric label="Ressaltat Y" valor={r.y * 100} min={0} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, y: v / 100 } }), "ry")} />
            </Fila>
            <Fila etiqueta="Mida">
              <CampNumeric label="Ressaltat amplada" valor={r.w * 100} min={0.1} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, w: v / 100 } }), "rw")} />
              <CampNumeric label="Ressaltat alçada" valor={r.h * 100} min={0.1} max={100} pas={0.5} decimals={1} unitat="%" ample="w-[64px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, h: v / 100 } }), "rh")} />
            </Fila>
            <Fila etiqueta="Color">
              <CampColor label="Color del ressaltat" valor={r.color} onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, color: v } }), "rc")} />
            </Fila>
            <Fila etiqueta="Aparició">
              <CampNumeric label="Aparició del ressaltat" valor={r.aparicio} min={0} max={600} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, aparicio: v } }), "ra")} opcions={[{ nom: "Al capçal", fes: () => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, aparicio: Math.max(0, rep.t - clip.inici) } })) }]} />
              <CampNumeric label="Durada de l'aparició" valor={r.durada} min={0} max={10} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => posa((x) => ({ ...x, ressaltat: { ...x.ressaltat!, durada: v } }), "rd")} />
            </Fila>
          </>
        )}
      </Seccio>
    </>
  );
}

// ─── Targeta (E9) ─────────────────────────────────────────────────────────────

function EditorTargeta({ clip }: { clip: ClipCapa }) {
  const p = clip.props as unknown as PropsTargeta;
  const posa = usePosa<PropsTargeta>(clip);
  return (
    <>
      <Seccio titol="Targeta">
        <Fila etiqueta="Plantilla">
          <Seleccio label="Plantilla" valor={p.plantilla} opcions={PLANTILLES_TARGETA.map((x) => ({ id: x, nom: NOMS_PLANTILLES_TARGETA[x] }))} onChange={(v) => posa({ plantilla: v })} />
        </Fila>
        <Fila etiqueta={p.plantilla === "dada" ? "Xifra" : "Titular"}>
          <CampText label="Titular" valor={p.titol} multilinia={p.plantilla !== "dada"} onChange={(v) => posa({ titol: v }, "titol")} />
        </Fila>
        {p.plantilla !== "tuit" && p.plantilla !== "cita-premsa" && (
          <Fila etiqueta="Text">
            <CampText label="Text" valor={p.text} multilinia onChange={(v) => posa({ text: v }, "text")} />
          </Fila>
        )}
        <Fila etiqueta={p.plantilla === "tuit" ? "Compte" : "Mitjà"}>
          <CampText label="Mitjà" valor={p.mitja} onChange={(v) => posa({ mitja: v }, "mitja")} />
        </Fila>
        <Fila etiqueta={p.plantilla === "tuit" ? "@" : "Autoria"}>
          <CampText label="Autoria" valor={p.autor} onChange={(v) => posa({ autor: v }, "autor")} />
        </Fila>
        <Fila etiqueta="Data">
          <CampText label="Data" valor={p.data} onChange={(v) => posa({ data: v }, "data")} />
        </Fila>
        <Mida p={p} posa={posa} />
      </Seccio>
      <Seccio titol="Estil" obert={false}>
        <Fila etiqueta="Font">
          <Seleccio label="Font" valor={p.font} opcions={OPCIONS_FONT} onChange={(v) => posa({ font: v })} />
        </Fila>
        <Fila etiqueta="Accent">
          <CampColor label="Accent" valor={p.accent} onChange={(v) => posa({ accent: v }, "accent")} />
        </Fila>
        <Fila etiqueta="Fons">
          <CampColor label="Fons" valor={p.fons} onChange={(v) => posa({ fons: v }, "fons")} />
        </Fila>
        <Fila etiqueta="Text">
          <CampColor label="Color del text" valor={p.colorText} onChange={(v) => posa({ colorText: v }, "ct")} />
        </Fila>
        <Fila etiqueta="Entrada">
          <CampNumeric label="Aparició dels elements" valor={p.entrada} min={0} max={5} pas={0.05} decimals={2} unitat="s" onChange={(v) => posa({ entrada: v }, "entrada")} />
        </Fila>
      </Seccio>
    </>
  );
}

// ─── Panell ───────────────────────────────────────────────────────────────────

const CAMP_PRINCIPAL: Record<string, string | null> = { "grafic-dades": "props.titol", targeta: "props.titol", document: null, lottie: null, forma: null };

export function PanellCapa({ clip }: { clip: ClipCapa }) {
  const { ed, e, selecciona, setPestanya } = useEditor();
  const cos =
    clip.capa === "forma" ? <EditorForma clip={clip} /> : clip.capa === "grafic-dades" ? <EditorGraficDades clip={clip} /> : clip.capa === "lottie" ? <EditorLottie clip={clip} /> : clip.capa === "document" ? <EditorDocument clip={clip} /> : clip.capa === "targeta" ? <EditorTargeta clip={clip} /> : null;
  const prop = CAMP_PRINCIPAL[clip.capa];
  const camp = e.camps?.find((c) => c.destins.some((d) => d.clipId === clip.id) || clip.campId === c.id);
  return (
    <>
      {cos}
      {prop && (
        <Seccio titol="Plantilla" obert={!!camp}>
          <Fila etiqueta="Camp">
            {camp ? (
              <BotoText
                onClick={() => {
                  selecciona([]);
                  setPestanya("p5.camps");
                }}
              >
                {camp.nom}
              </BotoText>
            ) : (
              <BotoText onClick={() => ed.canvia("Converteix en camp", (x) => creaCampDeClip(x, clip.id, prop, clip.nom || tipusCapa(clip.capa)?.nom || "Camp").e)}>Converteix en camp</BotoText>
            )}
          </Fila>
        </Seccio>
      )}
    </>
  );
}

/** El panell té editor per a aquest tipus de capa */
export function teEditorCapa(clip: ClipCapa): boolean {
  return ["forma", "grafic-dades", "lottie", "document", "targeta"].includes(clip.capa);
}
