"use client";

/**
 * E1/E7/E11: inspector «Estil ric» d'un text: estils per tram (font, pes,
 * color, mida) sobre la selecció del text, degradat, contorns i ombres
 * múltiples, fons, tipografia, animació per lletra/paraula/línia amb retard
 * escalonat, text en camí, farciment amb vídeo i font pujada del kit de marca.
 */

import { useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { FONTS, type EstilText, type FontId } from "@/lib/altaveu/base";
import { creaCampDeClip, posaAnimLletra, posaCamiText, posaEspaiatText, posaEstilRic, posaEstilTram, posaFarcimentText, posaPesText, treuEstilsTram } from "@/lib/altaveu/accions/grafics";
import { PESOS_FONTS } from "@/lib/altaveu/capes/pintura/comu";
import { estilDeCaracter, tipografiaDe } from "@/lib/altaveu/capes/text-ric";
import { ANIMACIONS_LLETRA } from "@/lib/altaveu/cataleg/grafics";
import type { ClipText, Edicio, EstilRic } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { useActualitzaClip } from "../inspector/comuns";
import { BotoIcona, BotoText, CampColor, CampNumeric, Fila, Interruptor, Lliscador, Seccio, Seleccio } from "../ui";
import { useActius } from "./comuns";

const OPCIONS_FONT = (Object.values(FONTS) as Array<(typeof FONTS)[FontId]>).map((f) => ({ id: f.id, nom: f.label }));
const NOMS_PES: Record<number, string> = { 400: "Normal", 600: "Seminegreta", 700: "Negreta", 800: "Extranegreta", 900: "Negra" };

function useCanvi() {
  const { ed } = useEditor();
  return (etiqueta: string, fn: (e: Edicio) => Edicio, clau?: string) => ed.canvia(etiqueta, fn, clau);
}

/** Trams: selecció sobre el text i estil del tram */
function Trams({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [sel, setSel] = useState<{ a: number; b: number }>({ a: 0, b: 0 });
  const rang = sel.b > sel.a ? sel : null;
  const actual = estilDeCaracter(clip, rang ? rang.a : 0);
  const tip = tipografiaDe(clip);
  const pesActual = (rang && tip?.trams?.find((t) => rang.a >= t.inici && rang.a < t.fi)?.pes) || tip?.pes || FONTS[actual.font].pes;
  const llegeix = () => {
    const t = ref.current;
    if (t) setSel({ a: Math.min(t.selectionStart, t.selectionEnd), b: Math.max(t.selectionStart, t.selectionEnd) });
  };
  const aplica = (estil: Partial<EstilText>, clau?: string) => {
    if (!rang) return;
    canvia("Estil del tram", (e) => posaEstilTram(e, clip.id, rang.a, rang.b, estil), clau ? `${clip.id}:tram:${clau}` : undefined);
  };
  return (
    <Seccio titol="Trams">
      <textarea
        ref={ref}
        readOnly
        value={clip.text}
        aria-label="Selecciona el tram del text"
        onSelect={llegeix}
        onKeyUp={llegeix}
        onPointerUp={llegeix}
        onKeyDown={(e) => e.stopPropagation()}
        rows={2}
        className="w-full px-6 py-4 text-[12px] leading-[1.4] bg-studio-3 text-studio-text border border-studio-line-strong rounded-[4px] resize-y"
      />
      <div className={rang ? "" : "opacity-40 pointer-events-none"} aria-disabled={!rang}>
        <Fila etiqueta="Font">
          <Seleccio label="Font del tram" valor={actual.font} opcions={OPCIONS_FONT} onChange={(v) => aplica({ font: v })} />
        </Fila>
        <Fila etiqueta="Pes">
          <Seleccio
            label="Pes del tram"
            valor={String(pesActual)}
            opcions={PESOS_FONTS[actual.font].map((p) => ({ id: String(p), nom: NOMS_PES[p] ?? String(p) }))}
            onChange={(v) => rang && canvia("Pes del tram", (e) => posaPesText(e, clip.id, Number(v), { inici: rang.a, fi: rang.b }))}
          />
        </Fila>
        <Fila etiqueta="Color">
          <CampColor label="Color del tram" valor={actual.color} onChange={(v) => aplica({ color: v }, "color")} />
        </Fila>
        <Fila etiqueta="Mida">
          <CampNumeric label="Mida del tram" valor={actual.mida} min={12} max={240} pas={1} decimals={0} unitat="px" onChange={(v) => aplica({ mida: v }, "mida")} />
        </Fila>
      </div>
      {!!clip.trams?.length && (
        <div className="flex items-center gap-6">
          <span className="font-mono text-[11px] text-studio-text-3 flex-1">{clip.trams.length} trams</span>
          <BotoText onClick={() => canvia("Treu els estils dels trams", (e) => treuEstilsTram(e, clip.id))}>Neteja</BotoText>
        </div>
      )}
    </Seccio>
  );
}

function EstilRicEditor({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const r: EstilRic = clip.estilRic ?? {};
  const posa = (nou: EstilRic, clau?: string) => canvia("Estil ric", (e) => posaEstilRic(e, clip.id, nou), clau ? `${clip.id}:ric:${clau}` : undefined);
  const deg = r.degradat;
  const contorns = r.contorns ?? [];
  const ombres = r.ombres ?? [];
  return (
    <>
      <Seccio titol="Degradat">
        <Fila etiqueta="Actiu">
          <Interruptor label="Degradat" actiu={!!deg?.colors?.length} onChange={(v) => posa({ ...r, degradat: v ? { colors: [clip.estil.color, "#FACC15"], angle: 0 } : null })} />
        </Fila>
        {deg?.colors?.length ? (
          <>
            {deg.colors.map((col, i) => (
              <Fila key={i} etiqueta={`Color ${i + 1}`}>
                <CampColor label={`Color ${i + 1} del degradat`} valor={col} onChange={(v) => posa({ ...r, degradat: { ...deg, colors: deg.colors.map((x, j) => (j === i ? v : x)) } }, `dc${i}`)} />
                {deg.colors.length > 2 && <BotoIcona icona={Minus} label="Treu el color" onClick={() => posa({ ...r, degradat: { ...deg, colors: deg.colors.filter((_, j) => j !== i) } })} />}
              </Fila>
            ))}
            {deg.colors.length < 4 && <BotoText onClick={() => posa({ ...r, degradat: { ...deg, colors: [...deg.colors, "#FFFFFF"] } })}>Afegeix un color</BotoText>}
            <Fila etiqueta="Angle">
              <Lliscador label="Angle del degradat" valor={deg.angle} min={0} max={360} pas={1} decimals={0} unitat="°" onChange={(v) => posa({ ...r, degradat: { ...deg, angle: v } }, "angle")} />
            </Fila>
          </>
        ) : null}
      </Seccio>
      <Seccio titol="Contorns" accio={contorns.length < 4 ? <BotoIcona icona={Plus} label="Afegeix un contorn" onClick={() => posa({ ...r, contorns: [...contorns, { color: "#000000", gruix: contorns.length ? (contorns[contorns.length - 1].gruix + 6) : 6 }] })} /> : undefined}>
        {contorns.map((k, i) => (
          <Fila key={i} etiqueta={`Contorn ${i + 1}`}>
            <CampColor label={`Color del contorn ${i + 1}`} valor={k.color} onChange={(v) => posa({ ...r, contorns: contorns.map((x, j) => (j === i ? { ...x, color: v } : x)) }, `kc${i}`)} />
            <CampNumeric label={`Gruix del contorn ${i + 1}`} valor={k.gruix} min={0} max={60} pas={0.5} decimals={1} unitat="px" ample="w-[72px]" onChange={(v) => posa({ ...r, contorns: contorns.map((x, j) => (j === i ? { ...x, gruix: v } : x)) }, `kg${i}`)} />
            <BotoIcona icona={Minus} label="Treu el contorn" onClick={() => posa({ ...r, contorns: contorns.filter((_, j) => j !== i) })} />
          </Fila>
        ))}
      </Seccio>
      <Seccio titol="Ombres" accio={ombres.length < 4 ? <BotoIcona icona={Plus} label="Afegeix una ombra" onClick={() => posa({ ...r, ombres: [...ombres, { color: "#000000", dx: 0, dy: 6, difuminat: 12, opacitat: 0.6 }] })} /> : undefined}>
        {ombres.map((o, i) => (
          <div key={i} className="pb-4 border-b border-studio-line last:border-b-0">
            <Fila etiqueta={`Ombra ${i + 1}`}>
              <CampColor label={`Color de l'ombra ${i + 1}`} valor={o.color} onChange={(v) => posa({ ...r, ombres: ombres.map((x, j) => (j === i ? { ...x, color: v } : x)) }, `oc${i}`)} />
              <BotoIcona icona={Minus} label="Treu l'ombra" onClick={() => posa({ ...r, ombres: ombres.filter((_, j) => j !== i) })} />
            </Fila>
            <Fila etiqueta="Desplaçament">
              <CampNumeric label="Desplaçament X" valor={o.dx} min={-100} max={100} pas={0.5} decimals={1} ample="w-[72px]" onChange={(v) => posa({ ...r, ombres: ombres.map((x, j) => (j === i ? { ...x, dx: v } : x)) }, `ox${i}`)} />
              <CampNumeric label="Desplaçament Y" valor={o.dy} min={-100} max={100} pas={0.5} decimals={1} ample="w-[72px]" onChange={(v) => posa({ ...r, ombres: ombres.map((x, j) => (j === i ? { ...x, dy: v } : x)) }, `oy${i}`)} />
            </Fila>
            <Fila etiqueta="Difuminat">
              <Lliscador label="Difuminat" valor={o.difuminat} min={0} max={60} pas={0.5} decimals={1} onChange={(v) => posa({ ...r, ombres: ombres.map((x, j) => (j === i ? { ...x, difuminat: v } : x)) }, `od${i}`)} />
            </Fila>
            <Fila etiqueta="Opacitat">
              <Lliscador label="Opacitat de l'ombra" valor={o.opacitat} min={0} max={1} pas={0.01} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={(v) => posa({ ...r, ombres: ombres.map((x, j) => (j === i ? { ...x, opacitat: v } : x)) }, `oo${i}`)} />
            </Fila>
          </div>
        ))}
      </Seccio>
    </>
  );
}

function Tipografia({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const act = useActualitzaClip(clip.id);
  const { projecte } = useEditor();
  const tip = tipografiaDe(clip);
  const fonts = useActius("FONT");
  const kit = new Set(projecte.marca?.dades.fontsActius ?? []);
  const opcionsKit = (fonts.data ?? []).filter((f) => kit.has(f.id) || !kit.size || f.marcaId === projecte.marca?.id).map((f) => ({ id: f.id, nom: f.nom }));
  return (
    <Seccio titol="Tipografia">
      <Fila etiqueta="Font del kit">
        <Seleccio
          label="Font pujada del kit de marca"
          valor={clip.estil.fontActiu ?? ""}
          opcions={[{ id: "", nom: FONTS[clip.estil.font].label }, ...opcionsKit]}
          onChange={(v) => act("Font del kit", (c) => c.tipus === "text" && (c.estil = { ...c.estil, fontActiu: v || null }))}
        />
      </Fila>
      <Fila etiqueta="Pes">
        <Seleccio label="Pes del text" valor={String(tip?.pes ?? "")} opcions={[{ id: "", nom: "Per defecte" }, ...PESOS_FONTS[clip.estil.font].map((p) => ({ id: String(p), nom: NOMS_PES[p] ?? String(p) }))]} onChange={(v) => canvia("Pes", (e) => posaPesText(e, clip.id, v ? Number(v) : null))} />
      </Fila>
      <Fila etiqueta="Espaiat">
        <CampNumeric label="Espaiat entre lletres" valor={tip?.espaiat ?? 0} min={-20} max={80} pas={0.5} decimals={1} unitat="px" onChange={(v) => canvia("Espaiat", (e) => posaEspaiatText(e, clip.id, v), `${clip.id}:espaiat`)} />
      </Fila>
    </Seccio>
  );
}

function AnimacioLletra({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const a = clip.animLletra;
  const posa = (nou: ClipText["animLletra"], clau?: string) => canvia("Animació per lletra", (e) => posaAnimLletra(e, clip.id, nou), clau ? `${clip.id}:al:${clau}` : undefined);
  return (
    <Seccio titol="Animació per lletra">
      <Fila etiqueta="Animació">
        <Seleccio label="Animació per lletra" valor={a?.id ?? ""} opcions={[{ id: "", nom: "Cap" }, ...ANIMACIONS_LLETRA.map((x) => ({ id: x.id, nom: x.nom }))]} onChange={(v) => posa(v ? { id: v, unitat: a?.unitat ?? "lletra", retard: a?.retard ?? 0.05, durada: a?.durada ?? 0.4 } : null)} />
      </Fila>
      {a && (
        <>
          <Fila etiqueta="Unitat">
            <Seleccio label="Unitat" valor={a.unitat} opcions={[{ id: "lletra", nom: "Lletra" }, { id: "paraula", nom: "Paraula" }, { id: "linia", nom: "Línia" }]} onChange={(v) => posa({ ...a, unitat: v })} />
          </Fila>
          <Fila etiqueta="Retard">
            <CampNumeric label="Retard entre unitats" valor={a.retard} min={0} max={2} pas={0.01} decimals={2} unitat="s" onChange={(v) => posa({ ...a, retard: v }, "retard")} />
          </Fila>
          <Fila etiqueta="Durada">
            <CampNumeric label="Durada de cada unitat" valor={a.durada} min={0} max={5} pas={0.01} decimals={2} unitat="s" onChange={(v) => posa({ ...a, durada: v }, "durada")} />
          </Fila>
        </>
      )}
    </Seccio>
  );
}

function CamiIFarciment({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const { recursos, rep } = useEditor();
  const visuals = useMemo(() => Array.from(recursos.values()).filter((r) => r.tipus === "VIDEO" || r.tipus === "IMATGE"), [recursos]);
  const cami = clip.cami;
  const f = clip.farcimentRecurs;
  return (
    <Seccio titol="Camí i farciment" obert={!!(cami || f)}>
      <Fila etiqueta="Camí">
        <Seleccio
          label="Text en camí"
          valor={cami?.tipus ?? ""}
          opcions={[
            { id: "", nom: "Recte" },
            { id: "arc", nom: "Arc" },
            { id: "cercle", nom: "Cercle" },
            { id: "ona", nom: "Ona" },
          ]}
          onChange={(v) => canvia("Camí del text", (e) => posaCamiText(e, clip.id, v ? { tipus: v as "arc" | "cercle" | "ona", corba: cami?.corba ?? 0.5 } : null))}
        />
      </Fila>
      {cami && (
        <Fila etiqueta="Corba">
          <Lliscador label="Corba" valor={cami.corba} min={-1} max={1} pas={0.01} decimals={2} onChange={(v) => canvia("Corba", (e) => posaCamiText(e, clip.id, { ...cami, corba: v }), `${clip.id}:corba`)} />
        </Fila>
      )}
      <Fila etiqueta="Vídeo dins">
        <Seleccio
          label="Vídeo o imatge dins de les lletres"
          valor={f?.recursId ?? ""}
          opcions={[{ id: "", nom: "Cap" }, ...visuals.map((r) => ({ id: r.id, nom: r.nom }))]}
          onChange={(v) => canvia("Vídeo dins del text", (e) => posaFarcimentText(e, clip.id, v ? { recursId: v, entrada: recursos.get(v)?.origenInici ?? 0 } : null))}
        />
      </Fila>
      {f && recursos.get(f.recursId)?.tipus === "VIDEO" && (
        <Fila etiqueta="Entrada">
          <CampNumeric label="Entrada del vídeo (s del recurs)" valor={f.entrada} min={0} max={36000} pas={0.1} decimals={1} unitat="s" onChange={(v) => canvia("Entrada del vídeo", (e) => posaFarcimentText(e, clip.id, { ...f, entrada: v }), `${clip.id}:entrada`)} opcions={[{ nom: "Al capçal", fes: () => canvia("Entrada del vídeo", (e) => posaFarcimentText(e, clip.id, { ...f, entrada: Math.max(0, f.entrada + (rep.t - clip.inici)) })) }]} />
        </Fila>
      )}
    </Seccio>
  );
}

export function PanellTextRic({ clip }: { clip: ClipText }) {
  const canvia = useCanvi();
  const { e, selecciona, setPestanya } = useEditor();
  const camp = e.camps?.find((c) => c.destins.some((d) => d.clipId === clip.id) || clip.campId === c.id);
  return (
    <>
      <Trams clip={clip} />
      <EstilRicEditor clip={clip} />
      <Tipografia clip={clip} />
      <AnimacioLletra clip={clip} />
      <CamiIFarciment clip={clip} />
      <Seccio titol="Plantilla">
        <Fila etiqueta="Camp">
          {camp ? (
            <BotoText onClick={() => { selecciona([]); setPestanya("p5.camps"); }}>{camp.nom}</BotoText>
          ) : (
            <BotoText onClick={() => canvia("Converteix en camp", (x) => creaCampDeClip(x, clip.id, "text", clip.nom || clip.text.slice(0, 30)).e)}>Converteix en camp</BotoText>
          )}
        </Fila>
      </Seccio>
    </>
  );
}

