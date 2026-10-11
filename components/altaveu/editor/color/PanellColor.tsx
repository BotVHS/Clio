"use client";

/**
 * Pestanya «Color» de l'inspector (paquet P2, B1-B12): corbes, rodes,
 * temperatura/tint, HSL per franges, igualar color, LUT pròpia, croma i
 * fusió, màscares de color (Bézier, qualificador), geometria (perspectiva,
 * retall, estabilització) i detall (gra, nitidesa, soroll). Predefinits i
 * copiar/enganxar atributs a la capçalera; els scopes s'obren al visor.
 *
 * Cada correcció és una instància d'efecte del clip (la primera de cada
 * tipus); les fórmules són a lib/altaveu/color/** (les mateixes del render).
 */

import { useRef, useState } from "react";
import { Activity, ClipboardPaste, Copy, Pencil, Plus, Trash2, Upload } from "lucide-react";
import {
  afegeixMascaraColor,
  alternaAnimacioMascara,
  aplicaIgualaColor,
  aplicaPredefinitColor,
  canviaMascara,
  copiaAtributs,
  enganxaAtributs,
  instanciaColor,
  limitaEfecteAMascara,
  posaExpansioMascara,
  posaFusio,
  posaParamsColor,
  predefinitDeClip,
  treuMascara,
} from "@/lib/altaveu/accions";
import { PREDEFINITS_COLOR, RANGS_HSL } from "@/lib/altaveu/cataleg/color";
import { defEfecte } from "@/lib/altaveu/cataleg";
import { RODES } from "@/lib/altaveu/color/canals";
import { num } from "@/lib/altaveu/color/comuns";
import { parseCorba, serialitzaCorba, type PuntCorba } from "@/lib/altaveu/color/corbes";
import { NOMS_FUSIO } from "@/lib/altaveu/color/fusio";
import { expansioDe } from "@/lib/altaveu/color/mascares";
import { MODES_FUSIO, trobaClip, type Clip, type Mascara, type ModeFusio, type ValorParam } from "@/lib/altaveu/edicio";
import type { DadesPredefinitColor } from "@/lib/altaveu/color/actius";
import { useEditor } from "../EditorContext";
import { PropAnimable, useActualitzaClip } from "../inspector/comuns";
import { BotoIcona, BotoText, CampColor, CampNumeric, CampText, Fila, Interruptor, ItemMenu, Menu, Seccio, Segmentat, Seleccio } from "../ui";
import type { SeleccioInspector } from "../registre/tipus";
import { desaPredefinit, eliminaActiu, pujaLut, useActius } from "./actius";
import { EditorCorbes } from "./EditorCorbes";
import { canviaEstatColor, useEstatColor } from "./estat";
import { estadistiquesClip } from "./fotogrames";
import { RodaColor } from "./RodaColor";

/** Tipus de clip amb la pestanya «Color» */
export function teColor(c: Clip | null): boolean {
  return !!c && (c.tipus === "video" || c.tipus === "imatge" || c.tipus === "fotograma" || c.tipus === "sequencia" || c.tipus === "multicam" || c.tipus === "ajust" || c.tipus === "capa");
}

// ─── Ajudants ─────────────────────────────────────────────────────────────────

function useColor(clip: Clip) {
  const { ed, editable } = useEditor();
  const posa = (efecte: string, params: Record<string, ValorParam>, clau?: string, actiu?: boolean) =>
    ed.canvia(defEfecte(efecte)?.nom ?? "Color", (x) => posaParamsColor(x, clip.id, efecte, params, actiu == null ? {} : { actiu }).e, clau ? `p2:${clip.id}:${efecte}:${clau}` : undefined);
  return { ed, editable, posa, ef: (efecte: string) => instanciaColor(clip, efecte) };
}

/** Camp numèric d'un paràmetre d'un efecte de color (animable si el catàleg ho diu i l'efecte ja existeix) */
function ParamNum({ clip, efecte, param, etiqueta, factor = 1, decimals = 2, unitat }: { clip: Clip; efecte: string; param: string; etiqueta?: string; factor?: number; decimals?: number; unitat?: string }) {
  const { ed, editable, posa, ef } = useColor(clip);
  const def = defEfecte(efecte)?.params.find((p) => p.id === param);
  if (!def || def.tipus !== "numero") return null;
  const inst = ef(efecte);
  const nom = etiqueta ?? def.nom;
  if (inst && def.animable) return <PropAnimable clip={clip} prop={`fx:${inst.id}:${param}`} etiqueta={nom} min={def.min!} max={def.max!} pas={def.pas ?? 0.01} decimals={decimals} factor={factor} unitat={unitat ?? def.unitat} defecte={def.defecte as number} />;
  const v = num(inst?.params, param, def.defecte as number);
  return (
    <Fila etiqueta={nom} modificat={Math.abs(v - (def.defecte as number)) > 1e-9} onRestableix={() => posa(efecte, { [param]: def.defecte })}>
      <CampNumeric label={nom} valor={v * factor} min={def.min! * factor} max={def.max! * factor} pas={(def.pas ?? 0.01) * factor} decimals={decimals} unitat={unitat ?? def.unitat} disabled={!editable} onChange={(nv) => posa(efecte, { [param]: nv / factor }, param)} onFinal={() => ed.tancaGrup()} />
    </Fila>
  );
}

/** Interruptor d'activació d'un efecte (el crea si cal) */
function Actiu({ clip, efecte, etiqueta = "Actiu" }: { clip: Clip; efecte: string; etiqueta?: string }) {
  const { editable, posa, ef } = useColor(clip);
  const inst = ef(efecte);
  return (
    <Fila etiqueta={etiqueta}>
      <Interruptor label={`${defEfecte(efecte)?.nom ?? efecte}: ${etiqueta}`} actiu={!!inst?.actiu} disabled={!editable} onChange={(on) => posa(efecte, {}, undefined, on)} />
    </Fila>
  );
}

// ─── Seccions ─────────────────────────────────────────────────────────────────

const CANALS = [
  { id: "master", nom: "Llum", color: "#E6E6E6" },
  { id: "r", nom: "R", color: "#E5484D" },
  { id: "g", nom: "G", color: "#46A758" },
  { id: "b", nom: "B", color: "#4C8BD9" },
] as const;

function SeccioCorbes({ clip }: { clip: Clip }) {
  const { ed, editable, posa, ef } = useColor(clip);
  const [canal, setCanal] = useState<(typeof CANALS)[number]["id"]>("master");
  const inst = ef("corbes-rgb");
  const punts = parseCorba(inst?.params[canal]);
  const c = CANALS.find((x) => x.id === canal)!;
  return (
    <Seccio titol="Corbes" accio={inst ? <Interruptor label="Corbes actives" actiu={inst.actiu} disabled={!editable} onChange={(on) => posa("corbes-rgb", {}, undefined, on)} /> : undefined}>
      <div className="flex items-center gap-6 pb-4">
        <Segmentat label="Canal de la corba" valor={canal} opcions={CANALS.map((x) => ({ id: x.id, nom: x.nom }))} onChange={setCanal} />
        <BotoText disabled={!editable || punts.length === 2 && punts[0][1] === 0 && punts[1][1] === 1} onClick={() => posa("corbes-rgb", { [canal]: "[[0,0],[1,1]]" })}>
          Restableix
        </BotoText>
      </div>
      <EditorCorbes label={`Corba ${c.nom}`} punts={punts} color={c.color} disabled={!editable} onChange={(p: PuntCorba[]) => posa("corbes-rgb", { [canal]: serialitzaCorba(p) }, `corba:${canal}`)} onFinal={() => ed.tancaGrup()} />
    </Seccio>
  );
}

const NOMS_RODA: Record<(typeof RODES)[number], string> = { lift: "Ombres", gamma: "Mitjos", gain: "Llums", offset: "Desplaçament" };

function SeccioRodes({ clip }: { clip: Clip }) {
  const { ed, editable, posa, ef } = useColor(clip);
  const p = ef("rodes-color")?.params;
  return (
    <Seccio titol="Rodes de color">
      <div className="grid grid-cols-2 gap-y-8 py-4">
        {RODES.map((r) => (
          <RodaColor key={r} nom={NOMS_RODA[r]} disabled={!editable} rgb={[num(p, `${r}R`, 0), num(p, `${r}G`, 0), num(p, `${r}B`, 0)]} onChange={(rgb) => posa("rodes-color", { [`${r}R`]: rgb[0], [`${r}G`]: rgb[1], [`${r}B`]: rgb[2] }, `roda:${r}`)} onFinal={() => ed.tancaGrup()} />
        ))}
      </div>
      {RODES.map((r) => (
        <ParamNum key={r} clip={clip} efecte="rodes-color" param={`${r}Y`} etiqueta={`${NOMS_RODA[r]}: llum`} />
      ))}
    </Seccio>
  );
}

function SeccioTemperatura({ clip }: { clip: Clip }) {
  return (
    <Seccio titol="Balanç de blancs">
      <ParamNum clip={clip} efecte="temperatura-tint" param="temperatura" decimals={0} />
      <ParamNum clip={clip} efecte="temperatura-tint" param="tint" decimals={0} />
    </Seccio>
  );
}

function SeccioHsl({ clip }: { clip: Clip }) {
  const [franja, setFranja] = useState<string>(RANGS_HSL[0].id);
  const r = RANGS_HSL.find((x) => x.id === franja)!;
  return (
    <Seccio titol="HSL per colors" obert={false}>
      <div className="flex gap-4 py-4" role="radiogroup" aria-label="Franja de color">
        {RANGS_HSL.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === franja}
            title={x.nom}
            aria-label={x.nom}
            onClick={() => setFranja(x.id)}
            className={`w-20 h-20 rounded-[4px] ${x.id === franja ? "ring-1 ring-accent ring-offset-1 ring-offset-studio-1" : ""}`}
            style={{ background: `hsl(${x.to} 55% 45%)` }}
          />
        ))}
      </div>
      <ParamNum clip={clip} efecte="hsl" param={`${r.id}To`} etiqueta="To" decimals={0} />
      <ParamNum clip={clip} efecte="hsl" param={`${r.id}Sat`} etiqueta="Saturació" factor={100} decimals={0} unitat="%" />
      <ParamNum clip={clip} efecte="hsl" param={`${r.id}Llum`} etiqueta="Lluminositat" factor={100} decimals={0} unitat="%" />
    </Seccio>
  );
}

function SeccioIguala({ clip }: { clip: Clip }) {
  const c = useEditor();
  const { ed, e, editable, avisa, recursos } = c;
  const candidats = e.pistes.flatMap((p) => (p.tipus === "video" ? p.clips : [])).filter((x) => x.id !== clip.id && (x.tipus === "video" || x.tipus === "imatge" || x.tipus === "fotograma"));
  const [ref, setRef] = useState<string>(candidats[0]?.id ?? "");
  const [fent, setFent] = useState(false);
  const inst = instanciaColor(clip, "iguala-color");
  const iguala = async () => {
    const r = trobaClip(e, ref)?.clip;
    if (!r) return;
    setFent(true);
    try {
      const [sf, sr] = await Promise.all([estadistiquesClip(clip, recursos), estadistiquesClip(r, recursos)]);
      if (!sf || !sr) return avisa("No s'ha pogut llegir cap fotograma d'un dels clips", "error");
      const { paramsIguala } = await import("@/lib/altaveu/color/iguala");
      ed.canvia("Iguala el color", (x) => aplicaIgualaColor(x, clip.id, paramsIguala(sf, sr)));
    } finally {
      setFent(false);
    }
  };
  return (
    <Seccio titol="Iguala el color" obert={false}>
      <Fila etiqueta="Referència">
        <Seleccio label="Clip de referència" valor={ref} opcions={candidats.map((x, i) => ({ id: x.id, nom: x.nom || `Clip ${i + 1}` }))} onChange={setRef} />
      </Fila>
      <div className="flex gap-6 pl-[92px]">
        <BotoText disabled={!editable || !ref || fent} onClick={() => void iguala()}>
          {fent ? "Calculant…" : "Iguala"}
        </BotoText>
        {inst && (
          <BotoText disabled={!editable} onClick={() => ed.canvia("Treu la igualació", (x) => posaParamsColor(x, clip.id, "iguala-color", { guanyR: 1, guanyG: 1, guanyB: 1, despR: 0, despG: 0, despB: 0 }).e)}>
            Restableix
          </BotoText>
        )}
      </div>
    </Seccio>
  );
}

function SeccioLut({ clip }: { clip: Clip }) {
  const { editable, avisa } = useEditor();
  const { posa, ef } = useColor(clip);
  const { actius, recarrega } = useActius("LUT");
  const fitxer = useRef<HTMLInputElement>(null);
  const [pujant, setPujant] = useState(false);
  const inst = ef("lut-propia");
  const actual = typeof inst?.params.actiu === "string" ? inst.params.actiu : "";
  return (
    <Seccio
      titol="LUT pròpia"
      obert={!!inst}
      accio={editable ? <BotoIcona icona={Upload} label="Puja una LUT (.cube)" disabled={pujant} onClick={() => fitxer.current?.click()} /> : undefined}
    >
      <input
        ref={fitxer}
        type="file"
        accept=".cube,text/plain"
        className="hidden"
        onChange={async (ev) => {
          const f = ev.target.files?.[0];
          ev.target.value = "";
          if (!f) return;
          setPujant(true);
          const r = await pujaLut(f);
          setPujant(false);
          if ("error" in r) avisa(r.error, "error");
          else posa("lut-propia", { actiu: r.actiu.id }, undefined, true);
        }}
      />
      {!actius.length && <p className="text-[11px] text-studio-text-3 py-4">{pujant ? "Pujant…" : "Cap LUT pujada."}</p>}
      <ul className="space-y-2" role="listbox" aria-label="LUTs">
        {actius.map((a) => {
          const mostra = (a.dades?.mostra as string[] | undefined) ?? [];
          const sel = a.id === actual;
          return (
            <li key={a.id} role="option" aria-selected={sel} className={`flex items-center gap-6 h-28 px-4 rounded-[4px] ${sel ? "bg-studio-3" : "hover:bg-studio-4"}`}>
              <button type="button" disabled={!editable} className="flex-1 flex items-center gap-6 min-w-0 text-left" onClick={() => posa("lut-propia", { actiu: sel ? "" : a.id }, undefined, true)}>
                <span className="flex h-12 w-[72px] shrink-0 overflow-hidden rounded-[2px]" aria-hidden>
                  {mostra.map((c, i) => (
                    <span key={i} className="flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className={`truncate text-[12px] ${sel ? "text-studio-text" : "text-studio-text-2"}`}>{a.nom}</span>
                <span className="ml-auto font-mono tabular-nums text-[10px] text-studio-text-3">{String(a.dades?.mida ?? "")}³</span>
              </button>
              {a.editable && (
                <BotoIcona
                  icona={Trash2}
                  label={`Elimina ${a.nom}`}
                  onClick={async () => {
                    if (await eliminaActiu(a.id, "LUT")) recarrega();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {inst && actual && <ParamNum clip={clip} efecte="lut-propia" param="intensitat" factor={100} decimals={0} unitat="%" />}
    </Seccio>
  );
}

function SeccioCroma({ clip, principal }: { clip: Clip; principal: boolean }) {
  const { ed, editable, posa, ef } = useColor(clip);
  const fusio = ((clip as { fusio?: ModeFusio }).fusio ?? "normal") as ModeFusio;
  const croma = ef("fusio-croma");
  const potFusio = clip.tipus !== "ajust";
  return (
    <Seccio titol="Croma i fusió" obert={fusio !== "normal" || !!croma}>
      {potFusio && (
        <Fila etiqueta="Fusió">
          <Seleccio label="Mode de fusió" valor={fusio} opcions={MODES_FUSIO.map((m) => ({ id: m, nom: NOMS_FUSIO[m] }))} onChange={(m) => editable && ed.canvia("Mode de fusió", (x) => posaFusio(x, clip.id, m))} />
        </Fila>
      )}
      {potFusio && principal && fusio !== "normal" && <p className="text-[11px] text-studio-text-3 pl-[92px]">A la pista principal no hi ha res a sota.</p>}
      <Actiu clip={clip} efecte="fusio-croma" etiqueta="Croma" />
      {croma?.actiu && (
        <>
          <Fila etiqueta="Color clau">
            <CampColor label="Color clau" valor={String(croma.params.color ?? "#00FF00")} onChange={(v) => posa("fusio-croma", { color: v }, "color")} />
          </Fila>
          <ParamNum clip={clip} efecte="fusio-croma" param="similitud" factor={100} decimals={0} unitat="%" />
          <ParamNum clip={clip} efecte="fusio-croma" param="suavitat" factor={100} decimals={0} unitat="%" />
          <ParamNum clip={clip} efecte="fusio-croma" param="despill" factor={100} decimals={0} unitat="%" />
        </>
      )}
    </Seccio>
  );
}

const EFECTES_MASCARA: Array<{ id: Mascara["efecte"]; nom: string }> = [
  { id: "limita", nom: "Limita correccions" },
  { id: "alfa", nom: "Retalla (alfa)" },
  { id: "difuminat", nom: "Difuminat" },
  { id: "pixelat", nom: "Pixelat" },
  { id: "negre", nom: "Negre" },
  { id: "color", nom: "Color" },
];

function SeccioMascares({ clip }: { clip: Clip }) {
  const c = useEditor();
  const { ed, editable, rep } = c;
  const estat = useEstatColor();
  const mascares = ("mascares" in clip ? clip.mascares ?? [] : []).filter((m) => m.forma === "bezier" || m.forma === "qualificador");
  const efectes = ("efectes" in clip ? clip.efectes ?? [] : []).filter((x) => defEfecte(x.efecte) && defEfecte(x.efecte)!.categoria !== "audio");
  const totes = "mascares" in clip ? clip.mascares ?? [] : [];
  const canvia = (m: Mascara, canvi: Partial<Mascara>, clau?: string) => ed.canvia("Màscara", (x) => canviaMascara(x, clip.id, m.id, canvi), clau ? `p2m:${m.id}:${clau}` : undefined);
  const afegeix = (forma: "bezier" | "qualificador") => {
    let nou: string | null = null;
    ed.canvia(forma === "bezier" ? "Màscara Bézier" : "Qualificador", (x) => {
      const r = afegeixMascaraColor(x, clip.id, forma);
      nou = r.id;
      return r.e;
    });
    if (nou && forma === "bezier") canviaEstatColor({ mascara: { clipId: clip.id, mascaraId: nou } });
  };
  const graus = (v: number) => Math.round(v * 360);
  return (
    <Seccio titol={`Màscares de color${mascares.length ? ` (${mascares.length})` : ""}`} obert={mascares.length > 0}>
      {mascares.map((m, i) => {
        const editant = estat.mascara?.clipId === clip.id && estat.mascara.mascaraId === m.id;
        const animada = Object.keys(clip.keyframes ?? {}).some((k) => k.startsWith(`mask:${m.id}:p`));
        return (
          <div key={m.id} className="border-t border-studio-line pt-4">
            <div className="h-28 flex items-center gap-4">
              <span className="flex-1 text-[12px] text-studio-text">{m.forma === "bezier" ? `Bézier ${i + 1}` : `Qualificador ${i + 1}`}</span>
              {m.forma === "bezier" && editable && (
                <BotoIcona icona={Pencil} label={editant ? "Deixa d'editar al visor" : "Edita al visor"} commuta actiu={editant} onClick={() => canviaEstatColor({ mascara: editant ? null : { clipId: clip.id, mascaraId: m.id } })} />
              )}
              {editable && (
                <BotoIcona
                  icona={Trash2}
                  label="Treu la màscara"
                  onClick={() => {
                    if (editant) canviaEstatColor({ mascara: null });
                    ed.canvia("Treu la màscara", (x) => treuMascara(x, clip.id, m.id));
                  }}
                />
              )}
            </div>
            <Fila etiqueta="Efecte">
              <Seleccio label="Efecte de la màscara" valor={m.efecte} opcions={EFECTES_MASCARA} onChange={(v) => canvia(m, { efecte: v })} />
            </Fila>
            {(m.efecte === "difuminat" || m.efecte === "pixelat") && (
              <Fila etiqueta="Intensitat">
                <CampNumeric label="Intensitat" valor={m.intensitat} min={2} max={80} pas={1} decimals={0} unitat="px" disabled={!editable} onChange={(v) => canvia(m, { intensitat: v }, "int")} onFinal={() => ed.tancaGrup()} />
              </Fila>
            )}
            {m.efecte === "color" && (
              <Fila etiqueta="Color">
                <CampColor label="Color de la màscara" valor={m.color ?? "#000000"} onChange={(v) => canvia(m, { color: v }, "color")} />
              </Fila>
            )}
            {m.forma === "bezier" && (
              <>
                <Fila etiqueta="Ploma">
                  <CampNumeric label="Ploma" valor={m.ploma} min={0} max={500} pas={1} decimals={0} unitat="px" disabled={!editable} onChange={(v) => canvia(m, { ploma: v }, "ploma")} onFinal={() => ed.tancaGrup()} />
                </Fila>
                <Fila etiqueta="Expansió">
                  <CampNumeric label="Expansió" valor={expansioDe(clip.ext, m.id)} min={-200} max={200} pas={1} decimals={0} unitat="px" disabled={!editable} onChange={(v) => ed.canvia("Expansió", (x) => posaExpansioMascara(x, clip.id, m.id, v), `p2m:${m.id}:exp`)} onFinal={() => ed.tancaGrup()} />
                </Fila>
                <Fila etiqueta="Animació">
                  <Interruptor label="Anima la forma (fotogrames clau dels punts)" actiu={animada} disabled={!editable} onChange={() => ed.canvia(animada ? "Treu l'animació" : "Anima la màscara", (x) => alternaAnimacioMascara(x, clip.id, m.id, Math.max(0, rep.t - clip.inici)))} />
                </Fila>
              </>
            )}
            {m.forma === "qualificador" && m.qualificador && (
              <>
                {(
                  [
                    ["to", "To", 360, "°"],
                    ["saturacio", "Saturació", 100, "%"],
                    ["lluminositat", "Lluminositat", 100, "%"],
                  ] as const
                ).map(([k, nom, f, u]) => (
                  <Fila key={k} etiqueta={nom}>
                    <CampNumeric label={`${nom}: mínim`} valor={m.qualificador![k][0] * f} min={0} max={f} pas={1} decimals={0} unitat={u} disabled={!editable} onChange={(v) => canvia(m, { qualificador: { ...m.qualificador!, [k]: [v / f, m.qualificador![k][1]] } }, `${k}0`)} onFinal={() => ed.tancaGrup()} />
                    <CampNumeric label={`${nom}: màxim`} valor={m.qualificador![k][1] * f} min={0} max={f} pas={1} decimals={0} unitat={u} disabled={!editable} onChange={(v) => canvia(m, { qualificador: { ...m.qualificador!, [k]: [m.qualificador![k][0], v / f] } }, `${k}1`)} onFinal={() => ed.tancaGrup()} />
                  </Fila>
                ))}
                <Fila etiqueta="Suavitat">
                  <CampNumeric label="Suavitat del qualificador" valor={m.qualificador.suavitat * 100} min={0} max={50} pas={1} decimals={0} unitat="%" disabled={!editable} onChange={(v) => canvia(m, { qualificador: { ...m.qualificador!, suavitat: v / 100 } }, "suau")} onFinal={() => ed.tancaGrup()} />
                </Fila>
                <span className="block pl-[92px] text-[10px] font-mono text-studio-text-3">
                  {graus(m.qualificador.to[0])}°–{graus(m.qualificador.to[1])}°
                </span>
              </>
            )}
            <Fila etiqueta="Inverteix">
              <Interruptor label="Inverteix la màscara" actiu={m.invertida} disabled={!editable} onChange={(v) => canvia(m, { invertida: v })} />
            </Fila>
          </div>
        );
      })}
      {editable && (
        <div className="flex gap-6 py-4">
          <BotoText onClick={() => afegeix("bezier")}>
            <Plus size={12} aria-hidden /> Bézier
          </BotoText>
          <BotoText onClick={() => afegeix("qualificador")}>
            <Plus size={12} aria-hidden /> Qualificador
          </BotoText>
        </div>
      )}
      {totes.length > 0 && efectes.length > 0 && (
        <div className="border-t border-studio-line pt-4">
          <p className="text-[11px] text-studio-text-2 pb-2">Abast de cada correcció</p>
          {efectes.map((x) => (
            <Fila key={x.id} etiqueta={defEfecte(x.efecte)!.nom}>
              <Seleccio
                label={`Abast de ${defEfecte(x.efecte)!.nom}`}
                valor={x.mascaraId && totes.some((m) => m.id === x.mascaraId) ? x.mascaraId : "__tot"}
                opcions={[{ id: "__tot", nom: "Tot el clip" }, ...totes.map((m, i) => ({ id: m.id, nom: m.forma === "bezier" ? `Bézier ${i + 1}` : m.forma === "qualificador" ? `Qualificador ${i + 1}` : `Màscara ${i + 1}` }))]}
                onChange={(v) => ed.canvia("Abast de l'efecte", (y) => limitaEfecteAMascara(y, clip.id, x.id, v === "__tot" ? null : v))}
              />
            </Fila>
          ))}
        </div>
      )}
    </Seccio>
  );
}

const CANTONADES = [
  ["0", "Dalt esq."],
  ["1", "Dalt dreta"],
  ["2", "Baix esq."],
  ["3", "Baix dreta"],
] as const;

function SeccioGeometria({ clip }: { clip: Clip }) {
  const { ed, editable } = useEditor();
  const act = useActualitzaClip(clip.id);
  const { posa, ef } = useColor(clip);
  const estab = ef("estabilitza");
  const retall = "transform" in clip && clip.tipus !== "adhesiu" && clip.tipus !== "text" ? (clip.transform as { retall?: { dalt: number; baix: number; esquerra: number; dreta: number } }).retall : undefined;
  const persp = ef("perspectiva");
  return (
    <Seccio titol="Geometria" obert={!!persp || !!estab}>
      {retall && (
        <>
          {(["dalt", "baix", "esquerra", "dreta"] as const).map((k) => (
            <Fila key={k} etiqueta={`Retall ${k}`} modificat={retall[k] > 0} onRestableix={() => act("Retall", (c) => "transform" in c && (c.transform as { retall: Record<string, number> }).retall && ((c.transform as { retall: Record<string, number> }).retall[k] = 0))}>
              <CampNumeric
                label={`Retall ${k}`}
                valor={retall[k] * 100}
                min={0}
                max={95}
                pas={0.1}
                decimals={1}
                unitat="%"
                disabled={!editable}
                onChange={(v) => act("Retall", (c) => "transform" in c && (c.transform as { retall: Record<string, number> }).retall && ((c.transform as { retall: Record<string, number> }).retall[k] = v / 100), `retall:${k}`)}
                onFinal={() => ed.tancaGrup()}
              />
            </Fila>
          ))}
        </>
      )}
      <Actiu clip={clip} efecte="perspectiva" etiqueta="Perspectiva" />
      {persp?.actiu &&
        CANTONADES.map(([i, nom]) => (
          <Fila key={i} etiqueta={nom}>
            <CampNumeric label={`${nom} X`} valor={num(persp.params, `x${i}`, i === "1" || i === "3" ? 1 : 0) * 100} min={-50} max={150} pas={0.1} decimals={1} unitat="%" disabled={!editable} onChange={(v) => posa("perspectiva", { [`x${i}`]: v / 100 }, `x${i}`)} onFinal={() => ed.tancaGrup()} />
            <CampNumeric label={`${nom} Y`} valor={num(persp.params, `y${i}`, i === "2" || i === "3" ? 1 : 0) * 100} min={-50} max={150} pas={0.1} decimals={1} unitat="%" disabled={!editable} onChange={(v) => posa("perspectiva", { [`y${i}`]: v / 100 }, `y${i}`)} onFinal={() => ed.tancaGrup()} />
          </Fila>
        ))}
      {clip.tipus === "video" && (
        <>
          <Actiu clip={clip} efecte="estabilitza" etiqueta="Estabilitza" />
          {estab?.actiu && (
            <>
              <ParamNum clip={clip} efecte="estabilitza" param="suavitat" decimals={0} />
              <ParamNum clip={clip} efecte="estabilitza" param="zoom" decimals={0} />
              <p className="text-[11px] text-studio-text-3 pl-[92px]">{clip.velocitat !== 1 || clip.rampa?.length || clip.revers ? "Només a velocitat 1, sense rampa ni revers." : "Es veurà estabilitzat a l'exportació."}</p>
            </>
          )}
        </>
      )}
    </Seccio>
  );
}

function SeccioDetall({ clip }: { clip: Clip }) {
  const { editable, posa, ef } = useColor(clip);
  const gra = ef("gra");
  const nit = ef("nitidesa-avancada");
  const sor = ef("redueix-soroll-imatge");
  return (
    <Seccio titol="Detall" obert={!!(gra || nit || sor)}>
      <Actiu clip={clip} efecte="nitidesa-avancada" etiqueta="Nitidesa" />
      {nit?.actiu && (
        <>
          <ParamNum clip={clip} efecte="nitidesa-avancada" param="quantitat" />
          <ParamNum clip={clip} efecte="nitidesa-avancada" param="radi" decimals={0} />
        </>
      )}
      <Actiu clip={clip} efecte="redueix-soroll-imatge" etiqueta="Redueix soroll" />
      {sor?.actiu && (
        <>
          <ParamNum clip={clip} efecte="redueix-soroll-imatge" param="espacial" decimals={1} />
          <ParamNum clip={clip} efecte="redueix-soroll-imatge" param="temporal" decimals={1} />
        </>
      )}
      <Actiu clip={clip} efecte="gra" etiqueta="Gra" />
      {gra?.actiu && (
        <>
          <ParamNum clip={clip} efecte="gra" param="quantitat" factor={100} decimals={0} unitat="%" />
          <ParamNum clip={clip} efecte="gra" param="mida" decimals={1} unitat="px" />
          <Fila etiqueta="En color">
            <Interruptor label="Gra en color" actiu={gra.params.color === true} disabled={!editable} onChange={(v) => posa("gra", { color: v })} />
          </Fila>
        </>
      )}
    </Seccio>
  );
}

// ─── Capçalera: scopes, predefinits, atributs ─────────────────────────────────

function Capcalera({ clip }: { clip: Clip }) {
  const { ed, e, editable, avisa, seleccio } = useEditor();
  const estat = useEstatColor();
  const [menu, setMenu] = useState(false);
  const [desant, setDesant] = useState<string | null>(null);
  const { actius: propis } = useActius("PREDEFINIT_COLOR");
  const destins = seleccio.length > 1 ? seleccio : [clip.id];
  const aplica = (nom: string, efectes: DadesPredefinitColor["efectes"]) => {
    ed.canvia(`Predefinit «${nom}»`, (x) => aplicaPredefinitColor(x, destins, efectes));
    setMenu(false);
  };
  return (
    <div className="h-28 px-10 flex items-center gap-2 border-b border-studio-line">
      <BotoIcona icona={Activity} label="Scopes" commuta actiu={estat.scopes} onClick={() => canviaEstatColor({ scopes: !estat.scopes })} />
      <BotoIcona
        icona={Copy}
        label="Copia els atributs de color"
        drecera="Ctrl+Alt+C"
        onClick={() => {
          const a = copiaAtributs(e, clip.id);
          if (a) {
            canviaEstatColor({ atributs: a, atributsDe: clip.nom ?? clip.id });
            avisa("Atributs copiats");
          }
        }}
      />
      <BotoIcona icona={ClipboardPaste} label="Enganxa els atributs" drecera="Ctrl+Alt+V" disabled={!editable || !estat.atributs} onClick={() => estat.atributs && ed.canvia("Enganxa els atributs", (x) => enganxaAtributs(x, destins, estat.atributs!))} />
      <div className="relative ml-auto">
        <BotoText disabled={!editable} onClick={() => setMenu((m) => !m)}>
          Predefinits
        </BotoText>
        {menu && (
          <Menu onTanca={() => setMenu(false)} className="right-0 top-[26px] w-[220px] max-h-[360px] overflow-y-auto" label="Predefinits de color">
            {PREDEFINITS_COLOR.map((p) => (
              <ItemMenu key={p.id} onClick={() => aplica(p.nom, p.efectes)}>
                {p.nom}
              </ItemMenu>
            ))}
            {propis.map((p) => (
              <ItemMenu key={p.id} onClick={() => aplica(p.nom, (p.dades as unknown as DadesPredefinitColor | null)?.efectes ?? [])}>
                {p.nom}
              </ItemMenu>
            ))}
            <ItemMenu
              onClick={() => {
                setMenu(false);
                setDesant("");
              }}
            >
              Desa el color d&apos;aquest clip…
            </ItemMenu>
          </Menu>
        )}
      </div>
      {desant != null && (
        <div className="absolute left-0 right-0 top-28 z-10 bg-studio-2 border-b border-studio-line px-10 py-4 flex items-center gap-4">
          <CampText label="Nom del predefinit" valor={desant} placeholder="Nom del predefinit" onChange={setDesant} className="flex-1" />
          <BotoText
            disabled={!desant.trim()}
            onClick={async () => {
              const efs = predefinitDeClip(clip);
              const ok = efs.length ? await desaPredefinit(desant.trim(), efs) : false;
              avisa(ok ? "Predefinit desat" : efs.length ? "No s'ha pogut desar" : "Aquest clip no té correccions", ok ? "info" : "error");
              setDesant(null);
            }}
          >
            Desa
          </BotoText>
          <BotoText onClick={() => setDesant(null)}>Cancel·la</BotoText>
        </div>
      )}
    </div>
  );
}

// ─── Panell ───────────────────────────────────────────────────────────────────

export function PanellColor({ sel }: { sel: SeleccioInspector }) {
  const clip = sel.clip;
  if (!clip || !teColor(clip)) return null;
  return (
    <div className="relative">
      <Capcalera clip={clip} />
      <SeccioCorbes clip={clip} />
      <SeccioRodes clip={clip} />
      <SeccioTemperatura clip={clip} />
      <SeccioHsl clip={clip} />
      {clip.tipus !== "ajust" && <SeccioIguala clip={clip} />}
      <SeccioLut clip={clip} />
      <SeccioCroma clip={clip} principal={sel.principal} />
      <SeccioMascares clip={clip} />
      {clip.tipus !== "ajust" && <SeccioGeometria clip={clip} />}
      <SeccioDetall clip={clip} />
    </div>
  );
}
