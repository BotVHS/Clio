"use client";

import { useEffect, useRef, useState } from "react";
import { Combine, Plus, RefreshCcw, Split, Trash2 } from "lucide-react";
import {
  FONTS,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  PLANTILLA_SUBTITOLS_LIST,
  arrodoneix,
  nouId,
  pleASortida,
  regenerarSubtitols,
  tallDe,
  type EdicioClip,
  type FontId,
  type LiniaSubtitol,
  type PlantillaSubtitolsId,
} from "@/lib/altaveu";
import { miniaturaUrl } from "@/components/municipi/plens/ui";
import { useEditor } from "../EditorContext";
import { useTempsDerivat } from "../usePlayer";
import { Avis, BotoPetit, FilaInterruptor, Interruptor, Lliscador, Seccio, Segmentat, SelectorColor } from "../controls";
import { MARGE_SUBTITOLS, TextEstilitzat, estilTextCss } from "../capes";
import { divideixLinia, formatTC, fusionaLinies, liniaActiva } from "../util";
import { ESTUDI } from "../../estudi";

export function aplicaPlantilla(x: EdicioClip, id: PlantillaSubtitolsId, format: EdicioClip["formatActiu"], segments: Parameters<typeof regenerarSubtitols>[1]): EdicioClip {
  const p = PLANTILLES_SUBTITOLS[id];
  const abans = x.subtitols.plantilla;
  const nou: EdicioClip = {
    ...x,
    subtitols: {
      ...x.subtitols,
      plantilla: id,
      estil: { ...p.estil, caixa: p.estil.caixa ? { ...p.estil.caixa } : null },
      maxLinies: p.maxLinies,
      paraulesPerGrup: p.paraulesPerGrup,
      posicioY: { ...x.subtitols.posicioY, [format]: p.posicioY },
    },
  };
  // «Paraula a paraula» agrupa diferent: cal tornar a generar les línies
  if ((abans === "paraula") !== (id === "paraula") && segments.length) nou.subtitols = regenerarSubtitols(nou, segments, true);
  return nou;
}

/** Panell «Subtítols» (§9). */
export function PanellSubtitols() {
  const { clip, e, ed, format, player, potEditar, seleccio, setSeleccio, avisa, regidorsRetol, parlant, mobil } = useEditor();
  const s = e.subtitols;
  const plantilla = PLANTILLES_SUBTITOLS[s.plantilla];
  const segments = clip.context.segments;
  const [confirmaRegen, setConfirmaRegen] = useState(false);
  const setS = (etiqueta: string, fn: (x: EdicioClip["subtitols"]) => EdicioClip["subtitols"], clau?: string) => ed.canvia(etiqueta, (x) => ({ ...x, subtitols: fn(x.subtitols) }), clau);
  const setEstil = (etiqueta: string, canvi: Partial<EdicioClip["subtitols"]["estil"]>, clau?: string) => setS(etiqueta, (x) => ({ ...x, estil: { ...x.estil, ...canvi } }), clau);
  const y = s.posicioY[format] ?? plantilla.posicioY;
  const colorsGrup = Array.from(new Set(regidorsRetol.map((r) => r.color)));
  const manuals = s.linies.filter((l) => l.manual).length;
  const parlants = Array.from(new Set(s.linies.map((l) => l.parlant).filter(Boolean))) as string[];

  const regenera = (conservar: boolean) => {
    ed.canvia("Regenera els subtítols", (x) => ({ ...x, subtitols: regenerarSubtitols(x, segments, conservar) }));
    setConfirmaRegen(false);
    avisa("Subtítols regenerats des de la transcripció");
  };

  return (
    <div>
      <Seccio titol="Subtítols" dreta={<Interruptor label="Subtítols actius" on={s.activat} onChange={(v) => setS(v ? "Activa els subtítols" : "Desactiva els subtítols", (x) => ({ ...x, activat: v }))} disabled={!potEditar} />}>
        {!s.activat && <Avis>Recomanem subtítols: molta gent mira els vídeos sense so.</Avis>}
        <div role="radiogroup" aria-label="Plantilla de subtítols" className={mobil ? "flex gap-8 overflow-x-auto hide-scrollbar -mx-16 px-16" : "grid grid-cols-3 gap-8"}>
          {PLANTILLA_SUBTITOLS_LIST.map((id) => (
            <TargetaPlantilla key={id} id={id} on={s.plantilla === id} onClick={() => potEditar && ed.canvia(`Plantilla ${PLANTILLES_SUBTITOLS[id].label}`, (x) => aplicaPlantilla(x, id, format, segments))} poster={clip.posterUrl ?? miniaturaUrl(clip.ple.youtubeId)} mobil={mobil} />
          ))}
        </div>
        <p className="text-[11px] text-slate-400 leading-snug">{plantilla.descripcio}</p>
      </Seccio>

      {s.activat && (
        <>
          <Seccio titol="Estil">
            <label className="block">
              <span className={ESTUDI.etiqueta}>Font</span>
              <select
                value={s.estil.font}
                disabled={!potEditar}
                onChange={(ev) => setEstil("Font dels subtítols", { font: ev.target.value as FontId })}
                className={ESTUDI.camp}
              >
                {Object.values(FONTS).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <Lliscador label="Mida" value={s.estil.mida} min={28} max={160} onChange={(v) => setEstil("Mida dels subtítols", { mida: v }, "sub-mida")} onCommit={ed.tancaGrup} format={(v) => `${v} px`} disabled={!potEditar} />
            <SelectorColor label="Color del text" value={s.estil.color} onChange={(c) => setEstil("Color dels subtítols", { color: c })} />
            {plantilla.karaoke && (
              <SelectorColor label="Ressaltat (paraula activa)" value={s.estil.colorRessaltat ?? "#FACC15"} onChange={(c) => setEstil("Color del ressaltat", { colorRessaltat: c })} extra={colorsGrup} />
            )}
            <Lliscador label="Contorn" value={s.estil.contorn} min={0} max={16} onChange={(v) => setEstil("Contorn dels subtítols", { contorn: v }, "sub-contorn")} onCommit={ed.tancaGrup} format={(v) => (v ? `${v} px` : "Cap")} disabled={!potEditar} />
            {s.estil.contorn > 0 && <SelectorColor label="Color del contorn" value={s.estil.colorContorn} onChange={(c) => setEstil("Color del contorn", { colorContorn: c })} />}
            <Lliscador label="Ombra" value={s.estil.ombra} min={0} max={12} onChange={(v) => setEstil("Ombra dels subtítols", { ombra: v }, "sub-ombra")} onCommit={ed.tancaGrup} format={(v) => (v ? `${v} px` : "Cap")} disabled={!potEditar} />
            <FilaInterruptor
              label="Caixa de fons"
              on={!!s.estil.caixa}
              onChange={(v) => setEstil(v ? "Afegeix caixa" : "Treu la caixa", { caixa: v ? { color: "#0F172A", opacitat: 0.85, farciment: 14, radi: 10 } : null })}
              disabled={!potEditar}
            />
            {s.estil.caixa && (
              <>
                <SelectorColor label="Color de la caixa" value={s.estil.caixa.color} onChange={(c) => setEstil("Color de la caixa", { caixa: { ...s.estil.caixa!, color: c } })} />
                <Lliscador
                  label="Opacitat de la caixa"
                  value={Math.round(s.estil.caixa.opacitat * 100)}
                  min={20}
                  max={100}
                  step={5}
                  onChange={(v) => setEstil("Opacitat de la caixa", { caixa: { ...s.estil.caixa!, opacitat: v / 100 } }, "sub-caixa-op")}
                  onCommit={ed.tancaGrup}
                  format={(v) => `${v} %`}
                />
              </>
            )}
            <FilaInterruptor label="Majúscules" on={s.estil.majuscules} onChange={(v) => setEstil("Majúscules", { majuscules: v })} disabled={!potEditar} />
          </Seccio>

          <Seccio titol={`Posició · ${format}`}>
            <Segmentat<"dalt" | "mig" | "baix" | "">
              label="Posició vertical"
              value={y < 0.3 ? "dalt" : y > 0.62 ? "baix" : "mig"}
              onChange={(v) => {
                const ny = v === "dalt" ? FORMATS[format].safe.dalt + 0.08 : v === "mig" ? 0.5 : plantilla.posicioY;
                setS("Posició dels subtítols", (x) => ({ ...x, posicioY: { ...x.posicioY, [format]: ny } }));
              }}
              opcions={[
                { id: "dalt", label: "Dalt" },
                { id: "mig", label: "Mig" },
                { id: "baix", label: "Baix" },
              ]}
            />
            <Lliscador
              label="Desplaçament"
              value={Math.round(y * 100)}
              min={5}
              max={95}
              onChange={(v) => setS("Posició dels subtítols", (x) => ({ ...x, posicioY: { ...x.posicioY, [format]: v / 100 } }), "sub-y")}
              onCommit={ed.tancaGrup}
              format={(v) => `${v} %`}
              disabled={!potEditar}
            />
            <p className="text-[11px] text-slate-400">També els pots arrossegar directament al visor.</p>
          </Seccio>

          <Seccio titol="Línies">
            {s.plantilla === "paraula" ? (
              <Lliscador label="Paraules per grup" value={s.paraulesPerGrup ?? 2} min={1} max={3} onChange={(v) => setS("Paraules per grup", (x) => ({ ...x, paraulesPerGrup: v }), "sub-ppg")} onCommit={ed.tancaGrup} disabled={!potEditar} />
            ) : (
              <>
                <Segmentat<number>
                  label="Línies màximes"
                  value={s.maxLinies}
                  onChange={(v) => setS("Línies per subtítol", (x) => ({ ...x, maxLinies: v as 1 | 2 | 3 }))}
                  opcions={[
                    { id: 1, label: "1 línia" },
                    { id: 2, label: "2 línies" },
                    { id: 3, label: "3 línies" },
                  ]}
                />
                <Lliscador label="Caràcters per línia" value={s.maxCaractersLinia} min={12} max={50} onChange={(v) => setS("Caràcters per línia", (x) => ({ ...x, maxCaractersLinia: v }), "sub-car")} onCommit={ed.tancaGrup} disabled={!potEditar} />
              </>
            )}
            <p className="text-[11px] text-slate-400 leading-snug">Aquests valors s&apos;apliquen en regenerar els subtítols.</p>
            {parlants.length > 1 && (
              <div className="space-y-6">
                <p className={ESTUDI.etiqueta}>Color per parlant</p>
                {parlants.map((p) => {
                  const info = parlant(p);
                  const v = s.colorPerParlant?.[p];
                  return (
                    <div key={p} className="flex items-center gap-8 text-[12px]">
                      <span className="w-[8px] h-[8px] rounded-[2px]" style={{ background: info.color }} aria-hidden />
                      <span className="flex-1 truncate">{info.nom}</span>
                      <input
                        type="color"
                        aria-label={`Color dels subtítols de ${info.nom}`}
                        value={v ?? s.estil.color}
                        onChange={(ev) => setS("Color per parlant", (x) => ({ ...x, colorPerParlant: { ...(x.colorPerParlant ?? {}), [p]: ev.target.value.toUpperCase() } }), `cpp-${p}`)}
                        className="w-[32px] h-[24px] rounded-[6px] bg-slate-800 border border-slate-700 p-0 cursor-pointer"
                      />
                      {v && (
                        <button
                          type="button"
                          onClick={() =>
                            setS("Treu el color per parlant", (x) => {
                              const c = { ...(x.colorPerParlant ?? {}) };
                              delete c[p];
                              return { ...x, colorPerParlant: c };
                            })
                          }
                          className="text-[11px] text-slate-400 hover:text-white"
                        >
                          Treu
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Seccio>

          <Seccio
            titol="Text"
            dreta={
              potEditar && (
                <BotoPetit onClick={() => (manuals ? setConfirmaRegen(true) : regenera(true))} title="Torna a generar les línies a partir de la transcripció">
                  <RefreshCcw size={12} aria-hidden /> Regenera
                </BotoPetit>
              )
            }
          >
            <p className="text-[11px] text-slate-400">Els canvis només afecten aquest clip, no la transcripció del ple.</p>
            {confirmaRegen && (
              <Avis
                accio={
                  <span className="flex gap-4">
                    <BotoPetit onClick={() => regenera(true)}>Conserva-les</BotoPetit>
                    <BotoPetit onClick={() => regenera(false)}>Substitueix-ho tot</BotoPetit>
                  </span>
                }
              >
                Hi ha {manuals} {manuals === 1 ? "línia editada" : "línies editades"} a mà.
              </Avis>
            )}
            {s.origenTemps === "proporcional" && <p className="text-[11px] text-amber-200">Temps per paraula aproximats (sense alineació exacta).</p>}
            {potEditar && (
              <BotoPetit
                onClick={() => {
                  const t = player.getT();
                  const nova: LiniaSubtitol = { id: nouId("l"), inici: arrodoneix(t), fi: arrodoneix(t + 2), text: "Text nou", manual: true };
                  ed.canvia("Afegeix un subtítol", (x) => ({ ...x, subtitols: { ...x.subtitols, linies: [...x.subtitols.linies, nova].sort((a, b) => a.inici - b.inici) } }));
                  setSeleccio({ tipus: "linia", id: nova.id });
                }}
                className="w-full"
              >
                <Plus size={12} aria-hidden /> Afegeix una línia al capçal
              </BotoPetit>
            )}
            <LlistaLinies seleccionada={seleccio?.tipus === "linia" ? seleccio.id : null} />
          </Seccio>
        </>
      )}
    </div>
  );
}

function TargetaPlantilla({ id, on, onClick, poster, mobil }: { id: PlantillaSubtitolsId; on: boolean; onClick: () => void; poster: string | null; mobil: boolean }) {
  const { format } = useEditor();
  const p = PLANTILLES_SUBTITOLS[id];
  const F = FORMATS[format];
  const ample = mobil ? 84 : 96;
  const alt = Math.min(150, (ample * F.h) / F.w);
  const amp = (alt * F.w) / F.h;
  const k = amp / F.w;
  const px = k * (Math.min(F.w, F.h) / 1080);
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={`shrink-0 flex flex-col items-center gap-4 rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400`}>
      <span className={`relative block overflow-hidden rounded-small bg-slate-700 ${on ? "ring-2 ring-sky-400" : "ring-1 ring-slate-700"}`} style={{ width: amp, height: alt }}>
        {poster && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" />
        )}
        <span className="absolute left-1/2" style={{ top: `${p.posicioY * 100}%`, width: F.w * (1 - 2 * MARGE_SUBTITOLS) * k, transform: "translate(-50%,-50%)", ...estilTextCss(p.estil, px) }}>
          <TextEstilitzat text={p.maxLinies === 1 ? "AQUEST" : "Aquest pressupost"} estil={p.estil} px={px} actiu={p.karaoke ? 0 : -1} />
        </span>
      </span>
      <span className={`text-[11px] font-medium ${on ? "text-white" : "text-slate-300"}`}>{p.label}</span>
    </button>
  );
}

function LlistaLinies({ seleccionada }: { seleccionada: string | null }) {
  const { e, ed, player, potEditar, setSeleccio } = useEditor();
  const linies = e.subtitols.linies;
  const actiu = useTempsDerivat(player, (t) => liniaActiva(linies, t)?.id ?? null);
  const llRef = useRef<HTMLOListElement>(null);
  const tall = tallDe(e.trams);

  useEffect(() => {
    if (!seleccionada) return;
    llRef.current?.querySelector(`[data-l="${seleccionada}"]`)?.scrollIntoView({ block: "nearest" });
  }, [seleccionada]);

  const setLinies = (etiqueta: string, fn: (ls: LiniaSubtitol[]) => LiniaSubtitol[], clau?: string) =>
    ed.canvia(etiqueta, (x) => ({ ...x, subtitols: { ...x.subtitols, linies: fn(x.subtitols.linies) } }), clau);

  if (!linies.length) return <p className="text-[12px] text-slate-400">No hi ha cap línia. Regenera-les des de la transcripció o afegeix-ne una.</p>;

  return (
    <ol ref={llRef} className="-mx-8">
      {linies.map((l, i) => {
        const fora = pleASortida(e.trams, (l.inici + l.fi) / 2) == null;
        return (
          <li
            key={l.id}
            data-l={l.id}
            className={`grid grid-cols-[56px_1fr_auto] gap-8 py-6 px-8 rounded-small border-b border-slate-800/70 ${l.id === actiu ? "bg-sky-400/10" : ""} ${l.id === seleccionada ? "ring-1 ring-inset ring-sky-400/50" : ""} ${fora ? "opacity-50" : ""}`}
          >
            <button type="button" onClick={() => player.seek(l.inici)} className="h-[28px] text-left text-[11px] tabular-nums text-slate-400 hover:text-sky-300" title={fora ? "Fora del tall" : "Ves a aquesta línia"}>
              {formatTC(l.inici - tall.inici)}
            </button>
            <textarea
              value={l.text}
              rows={Math.max(1, l.text.split("\n").length)}
              readOnly={!potEditar}
              onFocus={() => setSeleccio({ tipus: "linia", id: l.id })}
              onChange={(ev) => {
                const text = ev.target.value;
                setLinies(
                  "Edita el subtítol",
                  (ls) =>
                    ls.map((y) => {
                      if (y.id !== l.id) return y;
                      const mateixes = y.paraules && y.paraules.length === text.replace(/\n/g, " ").split(/\s+/).filter(Boolean).length;
                      return { ...y, text, manual: true, paraules: mateixes ? y.paraules!.map((w, k) => ({ ...w, t: text.replace(/\n/g, " ").split(/\s+/).filter(Boolean)[k] })) : undefined };
                    }),
                  `txt-${l.id}`,
                );
              }}
              onBlur={ed.tancaGrup}
              onKeyDown={(ev) => ev.stopPropagation()}
              aria-label={`Text del subtítol ${i + 1}`}
              className="w-full resize-none bg-transparent hover:bg-white/5 focus:bg-slate-800 rounded-[4px] px-4 py-4 text-[13px] leading-snug text-slate-100 outline-none focus:ring-1 focus:ring-sky-400"
            />
            {potEditar && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  title="Divideix al cursor"
                  aria-label="Divideix al cursor"
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={(ev) => {
                    const ta = (ev.currentTarget.parentElement?.previousElementSibling as HTMLTextAreaElement | null) ?? null;
                    const pos = ta?.selectionStart ?? Math.floor(l.text.length / 2);
                    const k = l.text.slice(0, pos).replace(/\n/g, " ").split(/\s+/).filter(Boolean).length;
                    const parts = divideixLinia(l, k || Math.ceil(l.text.split(/\s+/).length / 2));
                    if (parts) setLinies("Divideix el subtítol", (ls) => ls.flatMap((y) => (y.id === l.id ? parts : [y])));
                  }}
                  className={`${ESTUDI.icona} w-[24px] h-[24px]`}
                >
                  <Split size={12} aria-hidden />
                </button>
                {i < linies.length - 1 && (
                  <button
                    type="button"
                    title="Uneix amb la següent"
                    aria-label="Uneix amb la següent"
                    onClick={() => setLinies("Uneix subtítols", (ls) => ls.flatMap((y, j) => (y.id === l.id ? [fusionaLinies(y, ls[j + 1])] : j > 0 && ls[j - 1].id === l.id ? [] : [y])))}
                    className={`${ESTUDI.icona} w-[24px] h-[24px]`}
                  >
                    <Combine size={12} aria-hidden />
                  </button>
                )}
                <button type="button" title="Elimina" aria-label="Elimina el subtítol" onClick={() => setLinies("Elimina el subtítol", (ls) => ls.filter((y) => y.id !== l.id))} className={`${ESTUDI.icona} w-[24px] h-[24px] hover:!text-red-300`}>
                  <Trash2 size={12} aria-hidden />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
