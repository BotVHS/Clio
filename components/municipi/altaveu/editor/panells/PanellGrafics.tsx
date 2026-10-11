"use client";

import { Plus, Trash2, Wand2 } from "lucide-react";
import {
  ESTIL_GANXO,
  FORMATS,
  RETOL_DURADA,
  arrodoneix,
  nouId,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  retolsAutomatics,
  tallDe,
  type EdicioClip,
  type Retol,
  type TextSuperposat,
} from "@/lib/altaveu";
import { useEditor } from "../EditorContext";
import { Avis, BotoPetit, CampNumeric, Lliscador, Seccio, Segmentat, SelectorColor, parseTemps } from "../controls";
import { formatTC } from "../util";
import { ESTUDI } from "../../estudi";

const MAX_GANXO = 70;

/** Panell «Rètols» (§11.1): automàtics per regidor i editables. */
export function PanellRetols() {
  const { clip, e, ed, format, player, regidorsRetol, potEditar, seleccio, setSeleccio, avisa } = useEditor();
  const tall = tallDe(e.trams);
  const setR = (id: string, etiqueta: string, canvi: Partial<Retol>, clau?: string) =>
    ed.canvia(etiqueta, (x) => ({ ...x, retols: x.retols.map((r) => (r.id === id ? { ...r, ...canvi } : r)) }), clau);
  const nou = () => {
    const t = player.getT();
    const reg = clip.regidor ? regidorsRetol.find((r) => r.id === clip.regidor!.id) : regidorsRetol[0];
    const r: Retol = {
      id: nouId("r"),
      inici: arrodoneix(t),
      fi: arrodoneix(Math.min(tall.fi, t + RETOL_DURADA)),
      regidorId: reg?.id ?? null,
      nom: reg?.nom ?? "Nom",
      linia2: reg?.linia2,
      color: reg?.color ?? "#0F4C81",
      plantilla: "barra",
      posicio: { [format]: posicioRetolDefecte(format) },
    };
    ed.canvia("Afegeix un rètol", (x) => ({ ...x, retols: [...x.retols, r].sort((a, b) => a.inici - b.inici) }));
    setSeleccio({ tipus: "retol", id: r.id });
  };
  const auto = () => {
    const rs = retolsAutomatics(clip.context.segments, e.trams, regidorsRetol, format);
    if (!rs.length) {
      avisa("No hi ha cap regidor identificat dins del tall");
      return;
    }
    ed.canvia("Rètols automàtics", (x) => ({ ...x, retols: rs }));
    avisa(`${rs.length} ${rs.length === 1 ? "rètol" : "rètols"} automàtics`);
  };

  return (
    <div>
      <Seccio titol="Rètols">
        <p className="text-[11px] text-slate-400 leading-snug">Nom i càrrec de qui parla, amb el color del grup el dia del ple.</p>
        {potEditar && (
          <div className="flex gap-6">
            <BotoPetit onClick={auto} className="flex-1">
              <Wand2 size={12} aria-hidden /> Automàtics
            </BotoPetit>
            <BotoPetit onClick={nou} className="flex-1">
              <Plus size={12} aria-hidden /> Afegeix al capçal
            </BotoPetit>
          </div>
        )}
        {e.retols.length === 0 && <p className="text-[12px] text-slate-400">Aquest clip no té cap rètol.</p>}
      </Seccio>
      {e.retols.map((r) => {
        const sel = seleccio?.tipus === "retol" && seleccio.id === r.id;
        const pos = r.posicio[format] ?? posicioRetolDefecte(format);
        return (
          <Seccio
            key={r.id}
            className={sel ? "bg-white/[0.03]" : ""}
            titol={r.nom || "Rètol"}
            dreta={
              potEditar && (
                <button
                  type="button"
                  aria-label={`Elimina el rètol ${r.nom}`}
                  onClick={() => ed.canvia("Elimina el rètol", (x) => ({ ...x, retols: x.retols.filter((y) => y.id !== r.id) }))}
                  className={`${ESTUDI.icona} w-[28px] h-[28px] hover:!text-red-300`}
                >
                  <Trash2 size={13} aria-hidden />
                </button>
              )
            }
          >
            <div onFocus={() => setSeleccio({ tipus: "retol", id: r.id })} className="space-y-10">
              {regidorsRetol.length > 0 && (
                <label className="block">
                  <span className={ESTUDI.etiqueta}>Regidor</span>
                  <select
                    value={r.regidorId ?? ""}
                    disabled={!potEditar}
                    onChange={(ev) => {
                      const reg = regidorsRetol.find((x) => x.id === ev.target.value);
                      setR(r.id, "Canvia el regidor del rètol", reg ? { regidorId: reg.id, nom: reg.nom, linia2: reg.linia2, color: reg.color } : { regidorId: null });
                    }}
                    className={ESTUDI.camp}
                  >
                    <option value="">Un altre (text lliure)</option>
                    {regidorsRetol.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nom}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block">
                <span className={ESTUDI.etiqueta}>Nom</span>
                <input value={r.nom} readOnly={!potEditar} onChange={(ev) => setR(r.id, "Edita el rètol", { nom: ev.target.value }, `rn-${r.id}`)} onKeyDown={(ev) => ev.stopPropagation()} className={ESTUDI.camp} />
              </label>
              <label className="block">
                <span className={ESTUDI.etiqueta}>Línia 2 (grup · càrrec)</span>
                <input
                  value={r.linia2 ?? ""}
                  readOnly={!potEditar}
                  placeholder="PSC · Regidora d'Hisenda"
                  onChange={(ev) => setR(r.id, "Edita el rètol", { linia2: ev.target.value || undefined }, `rl-${r.id}`)}
                  onKeyDown={(ev) => ev.stopPropagation()}
                  className={ESTUDI.camp}
                />
              </label>
              <SelectorColor label="Color" value={r.color} onChange={(c) => setR(r.id, "Color del rètol", { color: c })} extra={Array.from(new Set(regidorsRetol.map((x) => x.color)))} />
              <Segmentat<Retol["plantilla"]>
                label="Plantilla del rètol"
                value={r.plantilla}
                onChange={(v) => setR(r.id, "Plantilla del rètol", { plantilla: v })}
                opcions={[
                  { id: "barra", label: "Barra de grup" },
                  { id: "targeta", label: "Pastilla" },
                ]}
              />
              <div className="grid grid-cols-2 gap-10">
                <CampNumeric
                  label="Apareix a"
                  value={r.inici - tall.inici}
                  format={(v) => formatTC(v)}
                  parse={parseTemps}
                  onChange={(v) => setR(r.id, "Temps del rètol", { inici: arrodoneix(tall.inici + v), fi: arrodoneix(tall.inici + v + (r.fi - r.inici)) }, `ri-${r.id}`)}
                  onCommit={ed.tancaGrup}
                  disabled={!potEditar}
                />
                <CampNumeric
                  label="Durada"
                  value={r.fi - r.inici}
                  format={(v) => `${v.toFixed(1).replace(".", ",")} s`}
                  parse={(s) => parseTemps(s.replace(/s$/, ""))}
                  min={0.5}
                  onChange={(v) => setR(r.id, "Durada del rètol", { fi: arrodoneix(r.inici + v) }, `rd-${r.id}`)}
                  onCommit={ed.tancaGrup}
                  disabled={!potEditar}
                />
              </div>
              <BotoPetit onClick={() => setR(r.id, "Rètol tot el clip", { inici: tall.inici, fi: tall.fi })} disabled={!potEditar}>
                Tot el clip
              </BotoPetit>
              <Segmentat<string>
                label="Posició del rètol"
                value={pos.y < 0.4 ? "dalt" : "baix"}
                onChange={(v) =>
                  setR(r.id, "Posició del rètol", {
                    posicio: { ...r.posicio, [format]: v === "dalt" ? { x: FORMATS[format].safe.esquerra, y: FORMATS[format].safe.dalt + 0.12 } : posicioRetolDefecte(format) },
                  })
                }
                opcions={[
                  { id: "baix", label: "Baix esquerra" },
                  { id: "dalt", label: "Dalt esquerra" },
                ]}
              />
              <p className="text-[11px] text-slate-400">També el pots arrossegar al visor.</p>
            </div>
          </Seccio>
        );
      })}
    </div>
  );
}

function nouText(tipus: TextSuperposat["tipus"], e: EdicioClip, format: EdicioClip["formatActiu"], t: number): TextSuperposat {
  const tall = tallDe(e.trams);
  return {
    id: nouId("x"),
    tipus,
    inici: tipus === "ganxo" ? tall.inici : arrodoneix(t),
    fi: tipus === "ganxo" ? tall.fi : arrodoneix(Math.min(tall.fi, t + 3)),
    text: "",
    estil: { ...ESTIL_GANXO, caixa: ESTIL_GANXO.caixa ? { ...ESTIL_GANXO.caixa } : null },
    posicio: { [format]: tipus === "ganxo" ? posicioGanxoDefecte(format) : { x: 0.5, y: 0.5 } },
    ampladaMax: 0.86,
    animacio: "fosa",
  };
}

/** Panell «Títol i textos» (§11.1, ganxo). */
export function PanellTextos() {
  const { e, ed, format, player, potEditar, seleccio, setSeleccio } = useEditor();
  const tall = tallDe(e.trams);
  const ganxo = e.textos.find((x) => x.tipus === "ganxo");
  const altres = e.textos.filter((x) => x.tipus !== "ganxo");
  const setX = (id: string, etiqueta: string, canvi: Partial<TextSuperposat>, clau?: string) =>
    ed.canvia(etiqueta, (x) => ({ ...x, textos: x.textos.map((t) => (t.id === id ? { ...t, ...canvi } : t)) }), clau);

  const editorText = (x: TextSuperposat) => {
    const n = x.text.length;
    const pos = x.posicio[format] ?? posicioGanxoDefecte(format);
    const estilEtiqueta = !x.estil.caixa || x.estil.caixa.color !== "#FFFFFF";
    return (
      <div className="space-y-10" onFocus={() => setSeleccio({ tipus: "text", id: x.id })}>
        <label className="block">
          <span className="flex items-center justify-between">
            <span className={ESTUDI.etiqueta}>{x.tipus === "ganxo" ? "Títol (ganxo)" : "Text"}</span>
            <span className={`text-[11px] tabular-nums ${n >= 60 ? "text-amber-200" : "text-slate-400"}`}>
              {n}/{MAX_GANXO}
            </span>
          </span>
          <textarea
            value={x.text}
            rows={2}
            readOnly={!potEditar}
            maxLength={x.tipus === "ganxo" ? 140 : 400}
            placeholder="Ex.: «El pressupost oblida els barris del nord»"
            onChange={(ev) => setX(x.id, "Edita el títol", { text: ev.target.value }, `tx-${x.id}`)}
            onBlur={ed.tancaGrup}
            onKeyDown={(ev) => ev.stopPropagation()}
            className={`${ESTUDI.camp} h-auto py-8 leading-snug resize-none`}
          />
        </label>
        <Segmentat<string>
          label="Estil del títol"
          value={estilEtiqueta ? "etiqueta" : "titular"}
          onChange={(v) =>
            setX(x.id, "Estil del títol", {
              estil:
                v === "titular"
                  ? { ...ESTIL_GANXO, mida: x.estil.mida, caixa: ESTIL_GANXO.caixa ? { ...ESTIL_GANXO.caixa } : null }
                  : { ...ESTIL_GANXO, mida: x.estil.mida, color: "#FFFFFF", majuscules: true, caixa: { color: "#0F4C81", opacitat: 1, farciment: 16, radi: 40 } },
            })
          }
          opcions={[
            { id: "titular", label: "Titular" },
            { id: "etiqueta", label: "Etiqueta" },
          ]}
        />
        {estilEtiqueta && x.estil.caixa && (
          <SelectorColor label="Color de l'etiqueta" value={x.estil.caixa.color} onChange={(c) => setX(x.id, "Color de l'etiqueta", { estil: { ...x.estil, caixa: { ...x.estil.caixa!, color: c } } })} />
        )}
        <Lliscador label="Mida" value={x.estil.mida} min={32} max={140} onChange={(v) => setX(x.id, "Mida del títol", { estil: { ...x.estil, mida: v } }, `tm-${x.id}`)} onCommit={ed.tancaGrup} format={(v) => `${v} px`} disabled={!potEditar} />
        <Lliscador
          label="Posició vertical"
          value={Math.round(pos.y * 100)}
          min={5}
          max={95}
          onChange={(v) => setX(x.id, "Posició del títol", { posicio: { ...x.posicio, [format]: { x: pos.x, y: v / 100 } } }, `tp-${x.id}`)}
          onCommit={ed.tancaGrup}
          format={(v) => `${v} %`}
          disabled={!potEditar}
        />
        {pos.y < FORMATS[format].safe.dalt && <Avis>El títol entra a la zona segura superior del {format}: les xarxes hi posen la seva interfície.</Avis>}
        <Segmentat<string>
          label="Durada"
          value={Math.abs(x.inici - tall.inici) < 0.05 && Math.abs(x.fi - tall.fi) < 0.05 ? "tot" : Math.abs(x.inici - tall.inici) < 0.05 && Math.abs(x.fi - x.inici - 3) < 0.05 ? "3" : "altre"}
          onChange={(v) => v !== "altre" && setX(x.id, "Durada del títol", v === "tot" ? { inici: tall.inici, fi: tall.fi } : { inici: tall.inici, fi: Math.min(tall.fi, tall.inici + 3) })}
          opcions={[
            { id: "tot", label: "Tot el clip" },
            { id: "3", label: "Primers 3 s" },
            { id: "altre", label: "A mida" },
          ]}
        />
        <Segmentat<TextSuperposat["animacio"]>
          label="Animació"
          value={x.animacio}
          onChange={(v) => setX(x.id, "Animació del títol", { animacio: v })}
          opcions={[
            { id: "cap", label: "Cap" },
            { id: "fosa", label: "Fos" },
            { id: "puja", label: "Puja" },
          ]}
        />
      </div>
    );
  };

  return (
    <div>
      <Seccio
        titol="Títol"
        dreta={
          potEditar &&
          (ganxo ? (
            <button
              type="button"
              aria-label="Treu el títol"
              onClick={() => ed.canvia("Treu el títol", (x) => ({ ...x, textos: x.textos.filter((t) => t.id !== ganxo.id) }))}
              className={`${ESTUDI.icona} w-[28px] h-[28px] hover:!text-red-300`}
            >
              <Trash2 size={13} aria-hidden />
            </button>
          ) : null)
        }
      >
        <p className="text-[11px] text-slate-400 leading-snug">Una frase curta a dalt que enganxa en els dos primers segons.</p>
        {ganxo ? (
          editorText(ganxo)
        ) : (
          potEditar && (
            <BotoPetit
              className="w-full"
              onClick={() => {
                const x = nouText("ganxo", e, format, player.getT());
                ed.canvia("Afegeix un títol", (y) => ({ ...y, textos: [...y.textos, x] }));
                setSeleccio({ tipus: "text", id: x.id });
              }}
            >
              <Plus size={12} aria-hidden /> Afegeix un títol
            </BotoPetit>
          )
        )}
      </Seccio>
      <Seccio
        titol="Altres textos"
        dreta={
          potEditar && (
            <BotoPetit
              onClick={() => {
                const x = nouText("lliure", e, format, player.getT());
                x.text = "Text";
                ed.canvia("Afegeix un text", (y) => ({ ...y, textos: [...y.textos, x] }));
                setSeleccio({ tipus: "text", id: x.id });
              }}
            >
              <Plus size={12} aria-hidden /> Al capçal
            </BotoPetit>
          )
        }
      >
        {altres.length === 0 && <p className="text-[12px] text-slate-400">Cap text addicional.</p>}
        {altres.map((x) => (
          <div key={x.id} className={`space-y-8 rounded-small p-8 -mx-8 ${seleccio?.tipus === "text" && seleccio.id === x.id ? "bg-white/[0.03] ring-1 ring-inset ring-sky-400/30" : ""}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] tabular-nums text-slate-400">
                {formatTC(x.inici - tall.inici)} – {formatTC(x.fi - tall.inici)}
              </span>
              {potEditar && (
                <button type="button" aria-label="Elimina el text" onClick={() => ed.canvia("Elimina el text", (y) => ({ ...y, textos: y.textos.filter((t) => t.id !== x.id) }))} className={`${ESTUDI.icona} w-[28px] h-[28px] hover:!text-red-300`}>
                  <Trash2 size={13} aria-hidden />
                </button>
              )}
            </div>
            {editorText(x)}
          </div>
        ))}
      </Seccio>
    </div>
  );
}
