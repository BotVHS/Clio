"use client";

/**
 * Panells de l'Inspector per al clip seleccionat: Clip (temps, velocitat,
 * transformació, encaix), Efectes, Àudio, Màscares, Animació, Text, Rètol,
 * Transició i selecció múltiple. Etiquetes curtes, sense frases d'ajuda.
 */

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { canviaEfecte, canviaVelocitat, duradaMaxTransicio, duradaTransicio, posaTransicio, reordenaEfecte, retallaClip, slipClip, treuEfecte, treuTransicio, afegeixEfecte } from "@/lib/altaveu/accions-edicio";
import { ENQUADRE_DEFECTE, FONTS, posicioRetolDefecte, type EstilText, type FontId } from "@/lib/altaveu/base";
import { ANIMACIONS, ANIMACIO_IDS, DISPOSICIONS, DISPOSICIO_IDS, EFECTES, EFECTE_IDS, TRANSICIONS, TRANSICIO_IDS, defEfecte, defTransicio, type AnimacioTextId, type EfecteId, type TransicioId } from "@/lib/altaveu/cataleg";
import { nouId } from "@/lib/altaveu/base";
import { pistaPrincipal, trobaClip, type Clip, type ClipAudio, type ClipText, type ClipVideo, type EfecteAplicat, type Mascara } from "@/lib/altaveu/edicio";
import { duradaClip } from "@/lib/altaveu/temps";
import { estatAnimacio } from "@/lib/altaveu/escena";
import { useEditor } from "../EditorContext";
import { formatNum, formatTC, parseTemps } from "../format";
import { useOperacions } from "../operacions";
import { Avis, BotoIcona, BotoText, CampColor, CampNumeric, CampText, Fila, Interruptor, ItemMenu, Lliscador, Menu, Seccio, Segmentat, Seleccio } from "../ui";
import { Buit, PropAnimable, useActualitzaClip } from "./comuns";

// ─── Clip ─────────────────────────────────────────────────────────────────────

export function PanellClip({ clip }: { clip: Clip }) {
  const { e, ed, format, limits, editable, recursos } = useEditor();
  const act = useActualitzaClip(clip.id);
  const f = trobaClip(e, clip.id)!;
  const esPrincipal = f.pista.tipus === "video" && f.pista.principal;
  const d = duradaClip(clip);
  const recurs = "recursId" in clip && clip.recursId ? recursos.get(clip.recursId) : undefined;
  const ambTransform = clip.tipus === "video" || clip.tipus === "imatge" || clip.tipus === "fotograma" || clip.tipus === "adhesiu";
  const usaEncaix = esPrincipal && (clip.tipus === "video" || clip.tipus === "imatge" || clip.tipus === "fotograma") && !("ajust" in clip && clip.ajust);
  const enc = usaEncaix && "encaix" in clip ? (clip.encaix?.[format] ?? ENQUADRE_DEFECTE) : null;
  return (
    <>
      <Seccio titol="Temps">
        <Fila etiqueta="Inici">
          <CampNumeric
            label="Inici"
            valor={clip.inici}
            format={(v) => formatTC(v)}
            parse={parseTemps}
            pas={1 / e.fps}
            min={0}
            disabled={!editable || esPrincipal}
            onChange={(v) => act("Mou el clip", (c) => (c.inici = Math.round(v * 1000) / 1000), "inici")}
            onFinal={() => ed.tancaGrup()}
          />
        </Fila>
        <Fila etiqueta="Durada">
          <CampNumeric
            label="Durada"
            valor={d}
            format={(v) => formatTC(v)}
            parse={parseTemps}
            pas={1 / e.fps}
            min={0.1}
            disabled={!editable}
            onChange={(v) => ed.canvia("Durada", (x) => retallaClip(x, clip.id, "fi", clip.inici + v, { limits }), `${clip.id}:durada`)}
            onFinal={() => ed.tancaGrup()}
          />
        </Fila>
        {(clip.tipus === "video" || clip.tipus === "audio") && (
          <>
            <Fila etiqueta="Entrada">
              <CampNumeric
                label="Entrada"
                valor={clip.entrada}
                format={(v) => formatTC(v)}
                parse={parseTemps}
                pas={1 / e.fps}
                disabled={!editable}
                onChange={(v) => ed.canvia("Slip", (x) => slipClip(x, clip.id, v - clip.entrada, { limits }), `${clip.id}:slip`)}
                onFinal={() => ed.tancaGrup()}
              />
            </Fila>
            <Fila etiqueta="Velocitat">
              <CampNumeric
                label="Velocitat"
                valor={clip.velocitat}
                min={0.25}
                max={4}
                pas={0.05}
                unitat="×"
                disabled={!editable}
                opcions={[0.5, 1, 1.5, 2].map((v) => ({ nom: `${formatNum(v)}×`, fes: () => ed.canvia("Velocitat", (x) => canviaVelocitat(x, clip.id, v, { limits })) }))}
                onChange={(v) => ed.canvia("Velocitat", (x) => canviaVelocitat(x, clip.id, v, { limits }), `${clip.id}:vel`)}
                onFinal={() => ed.tancaGrup()}
              />
            </Fila>
            {recurs?.origenTipus === "PLE_MUNICIPAL" && recurs.origenInici != null && recurs.origenFi != null && (
              <p className="pl-[96px] font-mono text-[11px] text-studio-text-3">
                Font {formatTC(recurs.origenInici, 0)} – {formatTC(recurs.origenFi, 0)}
              </p>
            )}
          </>
        )}
      </Seccio>

      {ambTransform && "transform" in clip && (
        <Seccio titol="Transformació">
          <PropAnimable clip={clip} prop="x" etiqueta="Posició X" min={-1} max={2} pas={0.001} decimals={1} factor={100} unitat="%" defecte={0.5} />
          <PropAnimable clip={clip} prop="y" etiqueta="Posició Y" min={-1} max={2} pas={0.001} decimals={1} factor={100} unitat="%" defecte={0.5} />
          <PropAnimable clip={clip} prop="escala" etiqueta="Escala" min={0.05} max={8} pas={0.001} decimals={1} factor={100} unitat="%" defecte={esPrincipal ? 1 : undefined} />
          <PropAnimable clip={clip} prop="rotacio" etiqueta="Rotació" min={-3600} max={3600} pas={0.1} decimals={1} unitat="°" defecte={0} />
          <PropAnimable clip={clip} prop="opacitat" etiqueta="Opacitat" min={0} max={1} pas={0.01} decimals={0} factor={100} unitat="%" defecte={1} />
          {clip.tipus !== "adhesiu" && (
            <Fila etiqueta="Mirall">
              <BotoText actiu={clip.transform.mirallH} onClick={() => act("Mirall", (c) => "transform" in c && "mirallH" in c.transform && (c.transform.mirallH = !c.transform.mirallH))}>
                Horitzontal
              </BotoText>
              <BotoText actiu={clip.transform.mirallV} onClick={() => act("Mirall", (c) => "transform" in c && "mirallV" in c.transform && (c.transform.mirallV = !c.transform.mirallV))}>
                Vertical
              </BotoText>
            </Fila>
          )}
          {!esPrincipal && (clip.tipus === "video" || clip.tipus === "imatge") && (
            <Fila etiqueta="Ajust">
              <Segmentat
                label="Ajust"
                valor={clip.ajust ?? "contenir"}
                opcions={[
                  { id: "contenir", nom: "Contenir" },
                  { id: "cobrir", nom: "Cobrir" },
                  { id: "original", nom: "Original" },
                ]}
                onChange={(v) => act("Ajust", (c) => (c.tipus === "video" || c.tipus === "imatge") && (c.ajust = v))}
              />
            </Fila>
          )}
        </Seccio>
      )}

      {enc && (
        <Seccio titol={`Encaix ${format}`}>
          <Fila etiqueta="Mode">
            <Segmentat
              label="Mode d'encaix"
              valor={enc.mode}
              opcions={[
                { id: "retall", nom: "Retall" },
                { id: "encaixat", nom: "Bandes" },
                { id: "difuminat", nom: "Difuminat", title: "Útil per a plans oberts" },
              ]}
              onChange={(m) => act("Encaix", (c) => "encaix" in c && (c.encaix = { ...c.encaix, [format]: { ...enc, mode: m } }))}
            />
          </Fila>
          {enc.mode === "retall" && (
            <>
              <Fila etiqueta="Zoom">
                <Lliscador label="Zoom" valor={enc.zoom} min={1} max={3} pas={0.01} unitat="×" onChange={(v) => act("Zoom", (c) => "encaix" in c && (c.encaix = { ...c.encaix, [format]: { ...enc, zoom: v } }), "zoom")} onFinal={() => ed.tancaGrup()} />
              </Fila>
              <Fila etiqueta="Centre X">
                <Lliscador label="Centre X" valor={enc.cx} min={0} max={1} pas={0.005} onChange={(v) => act("Reenquadra", (c) => "encaix" in c && (c.encaix = { ...c.encaix, [format]: { ...enc, cx: v } }), "cx")} onFinal={() => ed.tancaGrup()} />
              </Fila>
            </>
          )}
          {enc.mode === "encaixat" && (
            <Fila etiqueta="Fons">
              <CampColor label="Color de les bandes" valor={enc.fons ?? "#000000"} onChange={(v) => act("Fons", (c) => "encaix" in c && (c.encaix = { ...c.encaix, [format]: { ...enc, fons: v } }), "fons")} />
            </Fila>
          )}
        </Seccio>
      )}

      {clip.tipus === "imatge" && (
        <Seccio titol="Moviment">
          <Fila etiqueta="Ken Burns">
            <Interruptor
              label="Ken Burns"
              actiu={!!clip.keyframes?.escala?.length}
              onChange={(on) =>
                act("Ken Burns", (c) => {
                  if (c.tipus !== "imatge") return;
                  if (on) c.kenBurns = { de: { x: 0.5, y: 0.5, escala: 1 }, a: { x: 0.5, y: 0.5, escala: 1.08 }, interp: "suau" };
                  else if (c.keyframes) for (const p of ["x", "y", "escala"]) delete c.keyframes[p];
                })
              }
            />
          </Fila>
        </Seccio>
      )}

      {clip.tipus === "color" && (
        <Seccio titol="Color">
          <Fila etiqueta="Color">
            <CampColor label="Color" valor={clip.color} onChange={(v) => act("Color", (c) => c.tipus === "color" && (c.color = v), "color")} />
          </Fila>
          <Fila etiqueta="Degradat">
            <Interruptor label="Degradat" actiu={!!clip.color2} onChange={(on) => act("Degradat", (c) => c.tipus === "color" && (c.color2 = on ? "#000000" : null))} />
            {clip.color2 && <CampColor label="Segon color" valor={clip.color2} onChange={(v) => act("Color", (c) => c.tipus === "color" && (c.color2 = v), "color2")} />}
          </Fila>
          <PropAnimable clip={clip} prop="opacitat" etiqueta="Opacitat" min={0} max={1} pas={0.01} decimals={0} factor={100} unitat="%" />
        </Seccio>
      )}

      {clip.ranura && <Avis>Ranura de plantilla: deixa-hi un mitjà des de Mitjans.</Avis>}
    </>
  );
}

// ─── Efectes ──────────────────────────────────────────────────────────────────

function FilaEfecte({ clip, ef, audio, primer, ultim }: { clip: Clip; ef: EfecteAplicat; audio: boolean; primer: boolean; ultim: boolean }) {
  const { ed, editable } = useEditor();
  const def = defEfecte(ef.efecte);
  if (!def) return null;
  return (
    <div className="border-b border-studio-line last:border-b-0">
      <div className="h-28 px-10 flex items-center gap-2">
        <span className={`flex-1 truncate text-[12px] ${ef.actiu ? "text-studio-text" : "text-studio-text-3 line-through"}`}>{def.nom}</span>
        {def.nomesRender && <span className="text-[10px] text-studio-text-3" title="S'aplica a l'exportació">exportació</span>}
        {editable && (
          <>
            <BotoIcona icona={ef.actiu ? Eye : EyeOff} label={ef.actiu ? "Desactiva" : "Activa"} onClick={() => ed.canvia("Efecte", (x) => canviaEfecte(x, clip.id, ef.id, { actiu: !ef.actiu }))} />
            {!audio && <BotoIcona icona={ArrowUp} label="Puja" disabled={primer} onClick={() => ed.canvia("Ordre dels efectes", (x) => reordenaEfecte(x, clip.id, ef.id, -1))} />}
            {!audio && <BotoIcona icona={ArrowDown} label="Baixa" disabled={ultim} onClick={() => ed.canvia("Ordre dels efectes", (x) => reordenaEfecte(x, clip.id, ef.id, 1))} />}
            <BotoIcona icona={Trash2} label="Treu l'efecte" onClick={() => ed.canvia("Treu l'efecte", (x) => treuEfecte(x, clip.id, ef.id))} />
          </>
        )}
      </div>
      {ef.actiu && def.params.length > 0 && (
        <div className="px-10 pb-6">
          {def.params.map((p) => {
            const v = ef.params[p.id] ?? p.defecte;
            if (p.tipus === "numero" && p.animable)
              return <PropAnimable key={p.id} clip={clip} prop={`fx:${ef.id}:${p.id}`} etiqueta={p.nom} min={p.min!} max={p.max!} pas={p.pas ?? 0.01} decimals={(p.pas ?? 0.01) >= 1 ? 0 : 2} unitat={p.unitat} defecte={p.defecte as number} />;
            if (p.tipus === "numero")
              return (
                <Fila key={p.id} etiqueta={p.nom} modificat={v !== p.defecte} onRestableix={() => ed.canvia(p.nom, (x) => canviaEfecte(x, clip.id, ef.id, { params: { [p.id]: p.defecte } }))}>
                  <Lliscador label={p.nom} valor={Number(v)} min={p.min!} max={p.max!} pas={p.pas ?? 0.01} decimals={(p.pas ?? 0.01) >= 1 ? 0 : 2} unitat={p.unitat} onChange={(nv) => ed.canvia(p.nom, (x) => canviaEfecte(x, clip.id, ef.id, { params: { [p.id]: nv } }), `fx:${ef.id}:${p.id}`)} onFinal={() => ed.tancaGrup()} />
                </Fila>
              );
            if (p.tipus === "opcio" || p.tipus === "lut")
              return (
                <Fila key={p.id} etiqueta={p.nom}>
                  <Seleccio label={p.nom} valor={String(v)} opcions={p.opcions ?? []} onChange={(nv) => ed.canvia(p.nom, (x) => canviaEfecte(x, clip.id, ef.id, { params: { [p.id]: nv } }))} />
                </Fila>
              );
            if (p.tipus === "color")
              return (
                <Fila key={p.id} etiqueta={p.nom}>
                  <CampColor label={p.nom} valor={String(v)} onChange={(nv) => ed.canvia(p.nom, (x) => canviaEfecte(x, clip.id, ef.id, { params: { [p.id]: nv } }), `fx:${ef.id}:${p.id}`)} />
                </Fila>
              );
            // v3 (P2): corbes i actius (LUT pròpia) s'editen a la pestanya «Color»
            if (p.tipus === "corba" || p.tipus === "actiu" || p.tipus === "text")
              return (
                <Fila key={p.id} etiqueta={p.nom}>
                  <span className="text-[11px] text-studio-text-3">a la pestanya Color</span>
                </Fila>
              );
            return (
              <Fila key={p.id} etiqueta={p.nom}>
                <Interruptor label={p.nom} actiu={!!v} onChange={(nv) => ed.canvia(p.nom, (x) => canviaEfecte(x, clip.id, ef.id, { params: { [p.id]: nv } }))} />
              </Fila>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MenuAfegeixEfecte({ clip, audio }: { clip: Clip; audio: boolean }) {
  const { ed, avisa } = useEditor();
  const [obert, setObert] = useState(false);
  const llista = EFECTE_IDS.filter((id) => EFECTES[id].fase === "mvp" && (audio ? EFECTES[id].categoria === "audio" : EFECTES[id].categoria !== "audio" && EFECTES[id].aplicaA.includes(clip.tipus as "video")));
  return (
    <div className="relative">
      <BotoIcona icona={Plus} label={audio ? "Afegeix un efecte d'àudio" : "Afegeix un efecte"} aria-haspopup="menu" aria-expanded={obert} onClick={() => setObert((o) => !o)} />
      {obert && (
        <Menu onTanca={() => setObert(false)} className="right-0 top-[26px] max-h-[320px] overflow-y-auto" label="Efectes">
          {llista.map((id) => (
            <ItemMenu
              key={id}
              onClick={() => {
                let ok = false;
                ed.canvia("Aplica un efecte", (x) => {
                  const r = afegeixEfecte(x, clip.id, id as EfecteId);
                  ok = !!r.instancia;
                  return r.e;
                });
                if (!ok) avisa("Aquest efecte no s'hi pot aplicar");
                setObert(false);
              }}
            >
              {EFECTES[id].nom}
            </ItemMenu>
          ))}
        </Menu>
      )}
    </div>
  );
}

export function PanellEfectes({ clip }: { clip: Clip }) {
  const { editable } = useEditor();
  if (!("efectes" in clip)) return <Buit>Aquest clip no admet efectes visuals.</Buit>;
  const l = clip.efectes ?? [];
  return (
    <Seccio titol={`Efectes${l.length ? ` (${l.length})` : ""}`} accio={editable ? <MenuAfegeixEfecte clip={clip} audio={false} /> : undefined}>
      {l.length ? l.map((ef, i) => <FilaEfecte key={ef.id} clip={clip} ef={ef} audio={false} primer={i === 0} ultim={i === l.length - 1} />) : <p className="text-[11px] text-studio-text-3 py-4">Cap efecte.</p>}
    </Seccio>
  );
}

// ─── Àudio ────────────────────────────────────────────────────────────────────

export function PanellAudio({ clip }: { clip: ClipVideo | ClipAudio }) {
  const { e, ed, editable } = useEditor();
  const act = useActualitzaClip(clip.id);
  const f = trobaClip(e, clip.id)!;
  const pista = f.pista.tipus === "audio" ? f.pista : null;
  return (
    <>
      <Seccio titol="Volum">
        <Fila etiqueta="So">
          <Interruptor label="So del clip" actiu={!clip.audio.silenciat} disabled={!editable} onChange={(on) => act(on ? "Activa el so" : "Silencia", (c) => (c.tipus === "video" || c.tipus === "audio") && (c.audio.silenciat = !on))} />
        </Fila>
        <PropAnimable clip={clip} prop="volum" etiqueta="Volum" min={-60} max={12} pas={0.5} decimals={1} unitat="dB" defecte={0} />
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
      <Seccio titol="Efectes d'àudio" accio={editable ? <MenuAfegeixEfecte clip={clip} audio /> : undefined}>
        {clip.audio.efectes.length ? (
          clip.audio.efectes.map((ef, i) => <FilaEfecte key={ef.id} clip={clip} ef={ef} audio primer={i === 0} ultim={i === clip.audio.efectes.length - 1} />)
        ) : (
          <p className="text-[11px] text-studio-text-3 py-4">Cap efecte.</p>
        )}
      </Seccio>
      {pista && (
        <Seccio titol={`Pista · ${pista.nom}`}>
          <Fila etiqueta="Volum">
            <Lliscador
              label="Volum de la pista"
              valor={pista.volum}
              min={-30}
              max={12}
              pas={0.5}
              decimals={1}
              unitat="dB"
              onChange={(v) => ed.canvia("Volum de la pista", (x) => ({ ...x, pistes: x.pistes.map((p) => (p.id === pista.id ? { ...p, volum: v } : p)) }), `pv:${pista.id}`)}
              onFinal={() => ed.tancaGrup()}
            />
          </Fila>
        </Seccio>
      )}
    </>
  );
}

// ─── Màscares (censura) ───────────────────────────────────────────────────────

export function PanellMascares({ clip }: { clip: Clip }) {
  const { editable, ed } = useEditor();
  const act = useActualitzaClip(clip.id);
  if (!("mascares" in clip)) return <Buit>Aquest clip no admet màscares.</Buit>;
  const afegeix = (forma: Mascara["forma"]) =>
    act("Afegeix una màscara", (c) => {
      if (!("mascares" in c)) return;
      (c.mascares ??= []).push({ id: nouId("m"), forma, cx: 0.5, cy: 0.4, w: 0.3, h: 0.2, rotacio: 0, ploma: 12, efecte: "difuminat", intensitat: 20, invertida: false });
    });
  const canvia = (m: Mascara, camp: Partial<Mascara>, clau?: string) =>
    act(
      "Màscara",
      (c) => {
        if (!("mascares" in c)) return;
        const x = c.mascares?.find((y) => y.id === m.id);
        if (x) Object.assign(x, camp);
      },
      clau,
    );
  return (
    <>
      {/* v3 (P2): les màscares Bézier i els qualificadors s'editen a la pestanya «Color» */}
      {(clip.mascares ?? []).filter((m) => m.forma === "rectangle" || m.forma === "el·lipse").map((m, i) => (
        <Seccio
          key={m.id}
          titol={`Màscara ${i + 1}`}
          accio={
            editable ? (
              <BotoIcona
                icona={Trash2}
                label="Treu la màscara"
                onClick={() =>
                  act("Treu la màscara", (c) => {
                    if (!("mascares" in c)) return;
                    c.mascares = (c.mascares ?? []).filter((x) => x.id !== m.id);
                    if (c.keyframes) for (const k of Object.keys(c.keyframes)) if (k.startsWith(`mask:${m.id}:`)) delete c.keyframes[k];
                  })
                }
              />
            ) : undefined
          }
        >
          <Fila etiqueta="Forma">
            <Segmentat label="Forma" valor={m.forma} opcions={[{ id: "rectangle", nom: "Rectangle" }, { id: "el·lipse", nom: "El·lipse" }]} onChange={(v) => canvia(m, { forma: v })} />
          </Fila>
          <Fila etiqueta="Efecte">
            <Seleccio
              label="Efecte"
              valor={m.efecte}
              opcions={[
                { id: "difuminat", nom: "Difuminat" },
                { id: "pixelat", nom: "Pixelat" },
                { id: "negre", nom: "Negre" },
                { id: "color", nom: "Color" },
              ]}
              onChange={(v) => canvia(m, { efecte: v })}
            />
          </Fila>
          {(m.efecte === "difuminat" || m.efecte === "pixelat") && (
            <Fila etiqueta="Intensitat">
              <Lliscador label="Intensitat" valor={m.intensitat} min={2} max={80} pas={1} decimals={0} unitat="px" onChange={(v) => canvia(m, { intensitat: v }, `mi:${m.id}`)} onFinal={() => ed.tancaGrup()} />
            </Fila>
          )}
          {m.efecte === "color" && (
            <Fila etiqueta="Color">
              <CampColor label="Color" valor={m.color ?? "#000000"} onChange={(v) => canvia(m, { color: v }, `mc:${m.id}`)} />
            </Fila>
          )}
          <PropAnimable clip={clip} prop={`mask:${m.id}:cx`} etiqueta="Centre X" min={0} max={1} pas={0.001} decimals={1} factor={100} unitat="%" />
          <PropAnimable clip={clip} prop={`mask:${m.id}:cy`} etiqueta="Centre Y" min={0} max={1} pas={0.001} decimals={1} factor={100} unitat="%" />
          <PropAnimable clip={clip} prop={`mask:${m.id}:w`} etiqueta="Amplada" min={0.01} max={1} pas={0.001} decimals={1} factor={100} unitat="%" />
          <PropAnimable clip={clip} prop={`mask:${m.id}:h`} etiqueta="Alçada" min={0.01} max={1} pas={0.001} decimals={1} factor={100} unitat="%" />
          <Fila etiqueta="Vora suau">
            <CampNumeric label="Vora suau" valor={m.ploma} min={0} max={200} pas={1} decimals={0} unitat="px" onChange={(v) => canvia(m, { ploma: v }, `mp:${m.id}`)} onFinal={() => ed.tancaGrup()} />
          </Fila>
          <Fila etiqueta="Inverteix">
            <Interruptor label="Inverteix" actiu={m.invertida} onChange={(v) => canvia(m, { invertida: v })} />
          </Fila>
        </Seccio>
      ))}
      {editable && (
        <div className="px-10 py-8 flex gap-6">
          <BotoText onClick={() => afegeix("rectangle")}>
            <Plus size={12} aria-hidden /> Rectangle
          </BotoText>
          <BotoText onClick={() => afegeix("el·lipse")}>
            <Plus size={12} aria-hidden /> El·lipse
          </BotoText>
        </div>
      )}
    </>
  );
}

// ─── Animació ─────────────────────────────────────────────────────────────────

/** «Aa» animat amb la mateixa avaluació que l'escena (estatAnimacio) mentre s'hi passa el ratolí */
function PreviewAnimacio({ id, quina }: { id: AnimacioTextId; quina: "entrada" | "sortida" }) {
  const ref = useRef<HTMLSpanElement>(null);
  const raf = useRef(0);
  const pinta = (tRel: number) => {
    const el = ref.current;
    if (!el) return;
    const dur = 1.6;
    const anim = { id, durada: 0.6 };
    const st = estatAnimacio(quina === "entrada" ? { animEntrada: anim } : { animSortida: anim }, quina === "entrada" ? tRel : dur - 0.6 + tRel, dur);
    el.style.opacity = String(st.opacitat);
    el.style.transform = `translate(${st.dx * 60}px, ${st.dy * 60}px) scale(${st.escala}) rotate(${st.rotacio}deg)`;
    el.style.filter = st.difuminat ? `blur(${st.difuminat / 8}px)` : "";
    el.style.clipPath = st.revela < 1 ? `inset(0 ${(1 - st.revela) * 100}% 0 0)` : "";
  };
  const inicia = () => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    const pas = () => {
      const t = ((performance.now() - t0) / 1000) % 1.2;
      pinta(Math.min(0.6, t));
      raf.current = requestAnimationFrame(pas);
    };
    raf.current = requestAnimationFrame(pas);
  };
  const atura = () => {
    cancelAnimationFrame(raf.current);
    pinta(quina === "entrada" ? 0.6 : 0);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <span onPointerEnter={inicia} onPointerLeave={atura} className="absolute inset-0 flex items-start justify-center pt-6" aria-hidden>
      <span ref={ref} className="text-[13px] font-semibold leading-none text-studio-text inline-block">
        Aa
      </span>
    </span>
  );
}

function GraellaAnimacions({ valor, onTria, quina }: { valor: AnimacioTextId | null; onTria: (id: AnimacioTextId | null) => void; quina: "entrada" | "sortida" }) {
  return (
    <div className="grid grid-cols-3 gap-4 py-4" role="radiogroup" aria-label={`Animació de ${quina}`}>
      {[null, ...ANIMACIO_IDS].map((id) => (
        <button
          key={id ?? "cap"}
          type="button"
          role="radio"
          aria-checked={valor === id}
          onClick={() => onTria(id)}
          className={`relative h-[44px] rounded-[4px] border text-[11px] flex flex-col items-center justify-end pb-4 ${valor === id ? "border-accent text-studio-text bg-studio-3" : "border-studio-line-strong text-studio-text-2 hover:bg-studio-4"}`}
        >
          {id ? <PreviewAnimacio id={id} quina={quina} /> : <span className="absolute inset-x-0 top-6 text-center text-[13px] leading-none text-studio-mute" aria-hidden>—</span>}
          <span className="relative truncate max-w-full px-2">{id ? ANIMACIONS[id].nom : "Cap"}</span>
        </button>
      ))}
    </div>
  );
}

export function PanellAnimacio({ clip }: { clip: Clip }) {
  const ops = useOperacions();
  const act = useActualitzaClip(clip.id);
  const { ed } = useEditor();
  const tipusClip: string = clip.tipus;
  if (!["text", "adhesiu", "video", "imatge"].includes(tipusClip)) return <Buit>Aquest clip no admet animacions.</Buit>;
  const c = clip as Clip & { animEntrada?: { id: AnimacioTextId; durada: number } | null; animSortida?: { id: AnimacioTextId; durada: number } | null; animContinua?: { id: "batec" | "flota" | null } | null };
  const d = duradaClip(clip);
  return (
    <>
      {(["entrada", "sortida"] as const).map((q) => {
        const a = q === "entrada" ? c.animEntrada : c.animSortida;
        return (
          <Seccio key={q} titol={q === "entrada" ? "Entrada" : "Sortida"}>
            <GraellaAnimacions quina={q} valor={a?.id ?? null} onTria={(id) => ops.aplicaAnimacio(q, id, clip.id)} />
            {a && (
              <Fila etiqueta="Durada">
                <CampNumeric
                  label={`Durada de l'animació de ${q}`}
                  valor={a.durada}
                  min={0.1}
                  max={Math.max(0.1, d / 2)}
                  pas={0.05}
                  unitat="s"
                  onChange={(v) => act("Durada de l'animació", (x) => {
                    const xx = x as typeof c;
                    if (q === "entrada" && xx.animEntrada) xx.animEntrada = { ...xx.animEntrada, durada: v };
                    if (q === "sortida" && xx.animSortida) xx.animSortida = { ...xx.animSortida, durada: v };
                  }, `anim:${q}`)}
                  onFinal={() => ed.tancaGrup()}
                />
              </Fila>
            )}
          </Seccio>
        );
      })}
      {(clip.tipus === "text" || clip.tipus === "adhesiu") && (
        <Seccio titol="Contínua">
          <Fila etiqueta="Moviment">
            <Segmentat
              label="Animació contínua"
              valor={c.animContinua?.id ?? "cap"}
              opcions={[
                { id: "cap", nom: "Cap" },
                { id: "batec", nom: "Batec" },
                { id: "flota", nom: "Flota" },
              ]}
              onChange={(v) => act("Animació contínua", (x) => ((x as typeof c).animContinua = v === "cap" ? null : { id: v }))}
            />
          </Fila>
        </Seccio>
      )}
    </>
  );
}

// ─── Text ─────────────────────────────────────────────────────────────────────

const OPCIONS_FONT = (Object.keys(FONTS) as FontId[]).map((id) => ({ id, nom: FONTS[id].label }));

export function EditorEstil({ estil, onChange, prefix }: { estil: EstilText; onChange: (canvi: Partial<EstilText>, clau?: string) => void; prefix: string }) {
  const { ed } = useEditor();
  return (
    <>
      <Fila etiqueta="Font" htmlFor={`${prefix}-font`}>
        <Seleccio id={`${prefix}-font`} label="Font" valor={estil.font} opcions={OPCIONS_FONT} onChange={(v) => onChange({ font: v })} />
      </Fila>
      <Fila etiqueta="Mida">
        <CampNumeric label="Mida" valor={estil.mida} min={16} max={200} pas={1} decimals={0} unitat="px" onChange={(v) => onChange({ mida: v }, "mida")} onFinal={() => ed.tancaGrup()} />
      </Fila>
      <Fila etiqueta="Color">
        <CampColor label="Color del text" valor={estil.color} onChange={(v) => onChange({ color: v }, "color")} />
      </Fila>
      {estil.colorRessaltat != null && (
        <Fila etiqueta="Ressaltat">
          <CampColor label="Color de la paraula activa" valor={estil.colorRessaltat} onChange={(v) => onChange({ colorRessaltat: v }, "ress")} />
        </Fila>
      )}
      <Fila etiqueta="Caixa">
        <Interruptor label="Caixa de fons" actiu={!!estil.caixa} onChange={(on) => onChange({ caixa: on ? { color: "#FFFFFF", opacitat: 1, farciment: 18, radi: 12 } : null })} />
        {estil.caixa && <CampColor label="Color de la caixa" valor={estil.caixa.color} onChange={(v) => onChange({ caixa: { ...estil.caixa!, color: v } }, "caixa")} />}
      </Fila>
      {!estil.caixa && (
        <Fila etiqueta="Contorn">
          <CampNumeric label="Contorn" valor={estil.contorn} min={0} max={20} pas={0.5} decimals={1} unitat="px" onChange={(v) => onChange({ contorn: v }, "contorn")} onFinal={() => ed.tancaGrup()} ample="w-[72px]" />
          <CampColor label="Color del contorn" valor={estil.colorContorn} onChange={(v) => onChange({ colorContorn: v }, "ccont")} />
        </Fila>
      )}
      <Fila etiqueta="Majúscules">
        <Interruptor label="Majúscules" actiu={estil.majuscules} onChange={(v) => onChange({ majuscules: v })} />
      </Fila>
      <Fila etiqueta="Alineació">
        <Segmentat
          label="Alineació"
          valor={estil.alineacio}
          opcions={[
            { id: "esquerra", nom: "Esq." },
            { id: "centre", nom: "Centre" },
            { id: "dreta", nom: "Dreta" },
          ]}
          onChange={(v) => onChange({ alineacio: v })}
        />
      </Fila>
    </>
  );
}

export function PanellText({ clip }: { clip: ClipText }) {
  const act = useActualitzaClip(clip.id);
  const { ed } = useEditor();
  return (
    <>
      <Seccio titol="Text">
        <CampText label="Text" valor={clip.text} multilinia onChange={(v) => act("Edita el text", (c) => c.tipus === "text" && (c.text = v), "text")} />
        <Fila etiqueta="Funció">
          <Seleccio
            label="Funció"
            valor={clip.funcio}
            opcions={[
              { id: "ganxo", nom: "Títol" },
              { id: "titol", nom: "Titular" },
              { id: "cita", nom: "Cita" },
              { id: "capitol", nom: "Capítol" },
              { id: "lliure", nom: "Lliure" },
            ]}
            onChange={(v) => act("Funció", (c) => c.tipus === "text" && (c.funcio = v))}
          />
        </Fila>
        <Fila etiqueta="Amplada màx.">
          <Lliscador label="Amplada màxima" valor={clip.ampladaMax} min={0.2} max={1} pas={0.01} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={(v) => act("Amplada", (c) => c.tipus === "text" && (c.ampladaMax = v), "ample")} onFinal={() => ed.tancaGrup()} />
        </Fila>
      </Seccio>
      <Seccio titol="Estil">
        <EditorEstil prefix={clip.id} estil={clip.estil} onChange={(canvi, clau) => act("Estil del text", (c) => c.tipus === "text" && (c.estil = { ...c.estil, ...canvi }), clau ? `estil:${clau}` : undefined)} />
      </Seccio>
      <Seccio titol="Transformació">
        <PropAnimable clip={clip} prop="x" etiqueta="Posició X" min={-1} max={2} pas={0.001} decimals={1} factor={100} unitat="%" />
        <PropAnimable clip={clip} prop="y" etiqueta="Posició Y" min={-1} max={2} pas={0.001} decimals={1} factor={100} unitat="%" />
        <PropAnimable clip={clip} prop="escala" etiqueta="Escala" min={0.05} max={8} pas={0.001} decimals={1} factor={100} unitat="%" defecte={1} />
        <PropAnimable clip={clip} prop="rotacio" etiqueta="Rotació" min={-360} max={360} pas={0.1} decimals={1} unitat="°" defecte={0} />
        <PropAnimable clip={clip} prop="opacitat" etiqueta="Opacitat" min={0} max={1} pas={0.01} decimals={0} factor={100} unitat="%" defecte={1} />
      </Seccio>
    </>
  );
}

// ─── Rètol ────────────────────────────────────────────────────────────────────

export function PanellRetol({ clip }: { clip: Extract<Clip, { tipus: "retol" }> }) {
  const act = useActualitzaClip(clip.id);
  const { projecte, format, ed } = useEditor();
  const regidors = projecte.context.regidors;
  const pos = clip.posicio[format] ?? posicioRetolDefecte(format);
  return (
    <Seccio titol="Rètol">
      {regidors.length > 0 && (
        <Fila etiqueta="Regidor" htmlFor={`reg-${clip.id}`}>
          <Seleccio
            id={`reg-${clip.id}`}
            label="Regidor"
            valor={clip.regidorId ?? ""}
            opcions={[{ id: "", nom: "Cap" }, ...regidors.map((r) => ({ id: r.id, nom: r.nom }))]}
            onChange={(id) =>
              act("Regidor", (c) => {
                if (c.tipus !== "retol") return;
                const r = regidors.find((x) => x.id === id);
                c.regidorId = id || null;
                if (r) {
                  c.nom = r.nom;
                  c.linia2 = [r.grup?.sigles ?? r.grup?.nom, r.carrec].filter(Boolean).join(" · ");
                  c.color = r.grup?.color ?? c.color;
                }
              })
            }
          />
        </Fila>
      )}
      <Fila etiqueta="Nom">
        <CampText label="Nom" valor={clip.nom} onChange={(v) => act("Nom del rètol", (c) => c.tipus === "retol" && (c.nom = v), "nom")} />
      </Fila>
      <Fila etiqueta="Línia 2">
        <CampText label="Segona línia" valor={clip.linia2 ?? ""} placeholder="Opcional" onChange={(v) => act("Rètol", (c) => c.tipus === "retol" && (c.linia2 = v), "l2")} />
      </Fila>
      <Fila etiqueta="Color">
        <CampColor label="Color del grup" valor={clip.color} onChange={(v) => act("Color del rètol", (c) => c.tipus === "retol" && (c.color = v), "color")} />
      </Fila>
      <Fila etiqueta="Plantilla">
        <Segmentat label="Plantilla" valor={clip.plantilla} opcions={[{ id: "barra", nom: "Barra" }, { id: "targeta", nom: "Targeta" }]} onChange={(v) => act("Plantilla del rètol", (c) => c.tipus === "retol" && (c.plantilla = v))} />
      </Fila>
      <Fila etiqueta={`Posició ${format}`}>
        <CampNumeric label="Posició X" valor={pos.x * 100} min={0} max={100} pas={0.1} decimals={1} unitat="%" onChange={(v) => act("Posició", (c) => c.tipus === "retol" && (c.posicio = { ...c.posicio, [format]: { ...pos, x: v / 100 } }), "px")} onFinal={() => ed.tancaGrup()} />
        <CampNumeric label="Posició Y" valor={pos.y * 100} min={0} max={100} pas={0.1} decimals={1} unitat="%" onChange={(v) => act("Posició", (c) => c.tipus === "retol" && (c.posicio = { ...c.posicio, [format]: { ...pos, y: v / 100 } }), "py")} onFinal={() => ed.tancaGrup()} />
      </Fila>
      <PropAnimable clip={clip} prop="opacitat" etiqueta="Opacitat" min={0} max={1} pas={0.01} decimals={0} factor={100} unitat="%" />
    </Seccio>
  );
}

// ─── Transició ────────────────────────────────────────────────────────────────

export function PanellTransicio({ id }: { id: string }) {
  const { e, ed, seleccionaTransicio, editable } = useEditor();
  const tr = e.transicions.find((t) => t.id === id);
  if (!tr) return <Buit>La transició ja no existeix.</Buit>;
  const def = defTransicio(tr.tipus);
  if (!def) return <Buit>Transició desconeguda.</Buit>;
  const max = Math.min(def.duradaMax, duradaMaxTransicio(e, tr.clipA));
  return (
    <Seccio titol="Transició">
      <Fila etiqueta="Tipus" htmlFor={`tr-${id}`}>
        <Seleccio
          id={`tr-${id}`}
          label="Tipus de transició"
          valor={tr.tipus}
          opcions={TRANSICIO_IDS.filter((x) => TRANSICIONS[x].fase === "mvp").map((x) => ({ id: x, nom: TRANSICIONS[x].nom }))}
          onChange={(v) => ed.canvia("Transició", (x) => posaTransicio(x, tr.clipA, v as TransicioId, tr.durada).e)}
        />
      </Fila>
      <Fila etiqueta="Durada">
        <CampNumeric label="Durada de la transició" valor={tr.durada} min={def.duradaMin} max={max} pas={1 / e.fps} decimals={2} unitat="s" disabled={!editable} onChange={(v) => ed.canvia("Durada de la transició", (x) => duradaTransicio(x, id, v), `tr:${id}`)} onFinal={() => ed.tancaGrup()} />
      </Fila>
      {def.audio === "tall" && <p className="pl-[96px] text-[11px] text-studio-text-3">Àudio: tall a la meitat</p>}
      {editable && (
        <div className="pt-6">
          <BotoText
            onClick={() => {
              ed.canvia("Treu la transició", (x) => treuTransicio(x, id));
              seleccionaTransicio(null);
            }}
          >
            <Trash2 size={12} aria-hidden /> Treu la transició
          </BotoText>
        </div>
      )}
    </Seccio>
  );
}

// ─── Selecció múltiple ────────────────────────────────────────────────────────

export function PanellSeleccio() {
  const { seleccio, e } = useEditor();
  const ops = useOperacions();
  const visuals = seleccio.filter((id) => {
    const t = trobaClip(e, id)?.clip.tipus;
    return t === "video" || t === "imatge" || t === "fotograma";
  });
  const principal = pistaPrincipal(e);
  return (
    <>
      <Seccio titol={`${seleccio.length} clips`}>
        <div className="flex flex-wrap gap-6 py-4">
          <BotoText onClick={() => ops.duplica()}>Duplica</BotoText>
          <BotoText onClick={() => ops.elimina()}>Elimina</BotoText>
        </div>
      </Seccio>
      {visuals.length === 2 && (
        <Seccio titol="Disposició">
          <div className="grid grid-cols-2 gap-6 py-4">
            {DISPOSICIO_IDS.map((id) => (
              <BotoText key={id} onClick={() => ops.disposicio(id)} className="justify-center border border-studio-line-strong">
                {DISPOSICIONS[id].nom}
              </BotoText>
            ))}
          </div>
          {principal && !visuals.some((id) => principal.clips.some((c) => c.id === id)) && <Avis>Cap dels dos és a la pista principal.</Avis>}
        </Seccio>
      )}
    </>
  );
}

