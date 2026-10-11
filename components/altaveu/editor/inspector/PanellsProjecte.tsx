"use client";

/**
 * Panells de l'Inspector sense selecció: Projecte (formats, fons, marca,
 * barra de progrés, publicació), Subtítols, Mescla (ducking, pistes, màster) i
 * Marcadors (capítols per a YouTube).
 */

import { useMemo, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { actualitzaEdicio, actualitzaMarcador, afegeixMarcador, eliminaMarcador, textCapitols } from "@/lib/altaveu/accions-edicio";
import { FORMAT_LIST, PLANTILLES_SUBTITOLS, PLANTILLA_SUBTITOLS_LIST } from "@/lib/altaveu/base";
import type { Edicio } from "@/lib/altaveu/edicio";
import { liniesALaLiniaDeTemps } from "@/lib/altaveu/temps";
import { useEditor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import { BotoIcona, BotoText, CampColor, CampNumeric, CampText, FOCUS, Fila, Interruptor, Lliscador, Seccio, Segmentat, Seleccio } from "../ui";
import { EditorEstil } from "./PanellsClip";
import { diferit } from "../registre/diferit";

// Mida, posició i amplada per format (els mateixos camps que la manipulació al visor, paquet P8)
const CampsDisposicio = diferit(() => import("../visor/transformacio/PanellDisposicio").then((m) => m.CampsDisposicio), { alcada: 96 });

function useCanviaE() {
  const { ed } = useEditor();
  return (etiqueta: string, fn: (e: Edicio) => void, clau?: string) => ed.canvia(etiqueta, (x) => actualitzaEdicio(x, fn), clau);
}

export function PanellProjecte() {
  const { e, ed, projecte } = useEditor();
  const canvia = useCanviaE();
  return (
    <>
      <Seccio titol="Formats">
        <Fila etiqueta="Principal" htmlFor="fmt-principal">
          <Seleccio
            id="fmt-principal"
            label="Format principal"
            valor={e.formatPrincipal}
            opcions={FORMAT_LIST.map((f) => ({ id: f, nom: f }))}
            onChange={(f) => canvia("Format principal", (x) => {
              x.formatPrincipal = f;
              if (!x.formats.includes(f)) x.formats = [f, ...x.formats];
            })}
          />
        </Fila>
        <Fila etiqueta="També">
          <div className="flex gap-4 flex-wrap">
            {FORMAT_LIST.filter((f) => f !== e.formatPrincipal).map((f) => {
              const on = e.formats.includes(f);
              return (
                <BotoText key={f} actiu={on} onClick={() => canvia(on ? "Treu un format" : "Afegeix un format", (x) => (x.formats = on ? x.formats.filter((y) => y !== f) : [...x.formats, f]))}>
                  <span className="font-mono">{f}</span>
                </BotoText>
              );
            })}
          </div>
        </Fila>
        <Fila etiqueta="Fotogrames">
          <Segmentat label="Fotogrames per segon" valor={String(e.fps) as "25" | "30"} opcions={[{ id: "25", nom: "25" }, { id: "30", nom: "30" }]} onChange={(v) => canvia("Fotogrames per segon", (x) => (x.fps = Number(v) as 25 | 30))} />
        </Fila>
        <Fila etiqueta="Fons">
          <CampColor label="Color de fons" valor={e.fons} onChange={(v) => canvia("Fons", (x) => (x.fons = v), "fons")} />
        </Fila>
      </Seccio>
      <Seccio titol="Marca">
        {projecte.marca ? (
          <>
            <p className="pl-[96px] text-[11px] text-studio-text-3 truncate">{projecte.marca.nom}</p>
            {(["logo", "intro", "outro"] as const).map((k) => (
              <Fila key={k} etiqueta={{ logo: "Logo", intro: "Intro", outro: "Outro" }[k]}>
                <Interruptor label={k} actiu={e.marca[k]} onChange={(v) => canvia("Marca", (x) => (x.marca = { ...x.marca, [k]: v }))} />
              </Fila>
            ))}
          </>
        ) : (
          <p className="text-[11px] text-studio-text-3 py-4">Sense marca assignada.</p>
        )}
      </Seccio>
      <Seccio titol="Barra de progrés" obert={e.barraProgres.activat}>
        <Fila etiqueta="Mostra">
          <Interruptor label="Barra de progrés" actiu={e.barraProgres.activat} onChange={(v) => canvia("Barra de progrés", (x) => (x.barraProgres.activat = v))} />
        </Fila>
        <Fila etiqueta="Posició">
          <Segmentat label="Posició" valor={e.barraProgres.posicio} opcions={[{ id: "dalt", nom: "Dalt" }, { id: "baix", nom: "Baix" }]} onChange={(v) => canvia("Barra de progrés", (x) => (x.barraProgres.posicio = v))} />
        </Fila>
        <Fila etiqueta="Color">
          <CampColor label="Color de la barra" valor={e.barraProgres.color} onChange={(v) => canvia("Barra de progrés", (x) => (x.barraProgres.color = v), "barra")} />
        </Fila>
        <Fila etiqueta="Gruix">
          <CampNumeric label="Gruix" valor={e.barraProgres.gruix} min={2} max={40} pas={1} decimals={0} unitat="px" onChange={(v) => canvia("Barra de progrés", (x) => (x.barraProgres.gruix = v), "gruix")} onFinal={() => ed.tancaGrup()} />
        </Fila>
      </Seccio>
      <Seccio titol="Publicació" obert={false}>
        <CampText label="Text de publicació" multilinia placeholder="Text per a la xarxa" valor={e.publicacio?.text ?? ""} onChange={(v) => canvia("Text de publicació", (x) => (x.publicacio = { text: v, enllacAlMoment: x.publicacio?.enllacAlMoment ?? true }), "pub")} />
        <Fila etiqueta="Enllaç al ple">
          <Interruptor label="Enllaç al moment del ple" actiu={e.publicacio?.enllacAlMoment ?? true} onChange={(v) => canvia("Publicació", (x) => (x.publicacio = { text: x.publicacio?.text ?? "", enllacAlMoment: v }))} />
        </Fila>
      </Seccio>
    </>
  );
}

export function PanellSubtitols() {
  const { e, rep, ed, format, editable } = useEditor();
  const canvia = useCanviaE();
  const t = useTemps(rep, 8);
  const s = e.subtitols;
  const linies = useMemo(() => liniesALaLiniaDeTemps(e), [e]);
  const actual = linies.findIndex((l) => t >= l.inici && t < l.fi);
  const desde = Math.max(0, (actual >= 0 ? actual : linies.findIndex((l) => l.inici > t)) - 3);
  const visibles = linies.slice(desde, desde + 40);
  return (
    <>
      <Seccio titol="Subtítols">
        <Fila etiqueta="Mostra">
          <Interruptor label="Subtítols" actiu={s.activat} onChange={(v) => canvia(v ? "Activa els subtítols" : "Desactiva els subtítols", (x) => (x.subtitols.activat = v))} />
        </Fila>
        <Fila etiqueta="Plantilla" htmlFor="sub-plantilla">
          <Seleccio
            id="sub-plantilla"
            label="Plantilla de subtítols"
            valor={s.plantilla}
            opcions={PLANTILLA_SUBTITOLS_LIST.map((id) => ({ id, nom: PLANTILLES_SUBTITOLS[id].label }))}
            onChange={(id) =>
              canvia("Plantilla de subtítols", (x) => {
                const p = PLANTILLES_SUBTITOLS[id];
                x.subtitols.plantilla = id;
                x.subtitols.estil = { ...p.estil, caixa: p.estil.caixa ? { ...p.estil.caixa } : null };
                x.subtitols.maxLinies = p.maxLinies;
              })
            }
          />
        </Fila>
        <Fila etiqueta={`Posició ${format}`}>
          <Lliscador label="Posició vertical" valor={s.posicioY[format] ?? PLANTILLES_SUBTITOLS[s.plantilla].posicioY} min={0.05} max={0.95} pas={0.005} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={(v) => canvia("Posició dels subtítols", (x) => (x.subtitols.posicioY = { ...x.subtitols.posicioY, [format]: v }), "suby")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Línies">
          <Segmentat label="Línies màximes" valor={String(s.maxLinies) as "1" | "2" | "3"} opcions={[{ id: "1", nom: "1" }, { id: "2", nom: "2" }, { id: "3", nom: "3" }]} onChange={(v) => canvia("Línies", (x) => (x.subtitols.maxLinies = Number(v) as 1 | 2 | 3))} />
        </Fila>
      </Seccio>
      <Seccio titol={`Disposició · ${format}`} obert={false}>
        <CampsDisposicio el={{ tipus: "subtitols" }} />
      </Seccio>
      <Seccio titol="Estil" obert={false}>
        <EditorEstil prefix="sub" estil={s.estil} onChange={(c, clau) => canvia("Estil dels subtítols", (x) => (x.subtitols.estil = { ...x.subtitols.estil, ...c }), clau ? `subestil:${clau}` : undefined)} />
      </Seccio>
      <Seccio titol={`Línies (${linies.length})`}>
        {visibles.length === 0 && <p className="text-[11px] text-studio-text-3 py-4">Cap línia.</p>}
        <ol className="-mx-10">
          {visibles.map((l) => {
            const on = t >= l.inici && t < l.fi;
            return (
              <li key={l.id + l.inici} className={`grid grid-cols-[52px_minmax(0,1fr)] gap-x-6 px-10 py-3 ${on ? "bg-studio-3" : ""}`}>
                <button type="button" onClick={() => rep.seek(l.inici)} className={`self-start pt-4 text-left font-mono text-[11px] ${on ? "text-accent" : "text-studio-text-3"} hover:text-studio-text ${FOCUS}`}>
                  {formatTC(l.inici)}
                </button>
                <input
                  aria-label={`Línia a ${formatTC(l.inici)}`}
                  defaultValue={l.text.replace(/\n/g, " / ")}
                  disabled={!editable}
                  onKeyDown={(ev) => {
                    ev.stopPropagation();
                    if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
                  }}
                  onBlur={(ev) => {
                    const nou = ev.target.value.replace(/\s*\/\s*/g, "\n");
                    if (nou === l.text) return;
                    canvia("Edita un subtítol", (x) => {
                      const ll = x.subtitols.linies.find((y) => y.id === l.id);
                      if (ll) {
                        ll.text = nou;
                        ll.manual = true;
                        delete ll.paraules;
                      }
                    });
                  }}
                  className={`h-24 px-4 text-[12px] text-ellipsis bg-transparent text-studio-text border border-transparent hover:border-studio-line-strong focus:border-accent rounded-[4px] outline-none`}
                />
              </li>
            );
          })}
        </ol>
      </Seccio>
    </>
  );
}

export function PanellMescla() {
  const { e, ed } = useEditor();
  const canvia = useCanviaE();
  const d = e.ducking;
  return (
    <>
      <Seccio titol="Ducking">
        <Fila etiqueta="Automàtic">
          <Interruptor label="Ducking automàtic" actiu={d.activat} onChange={(v) => canvia("Ducking", (x) => (x.ducking.activat = v))} />
        </Fila>
        <Fila etiqueta="Reducció">
          <Lliscador label="Reducció" valor={d.reduccio} min={-30} max={0} pas={1} decimals={0} unitat="dB" onChange={(v) => canvia("Ducking", (x) => (x.ducking.reduccio = v), "duck")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Atac">
          <CampNumeric label="Atac" valor={d.atac} min={0} max={2} pas={0.05} unitat="s" onChange={(v) => canvia("Ducking", (x) => (x.ducking.atac = v), "atac")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Alliberament">
          <CampNumeric label="Alliberament" valor={d.alliberament} min={0} max={3} pas={0.05} unitat="s" onChange={(v) => canvia("Ducking", (x) => (x.ducking.alliberament = v), "alli")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        {(d.ajustos?.length ?? 0) > 0 && (
          <Fila etiqueta="Ajustos">
            <span className="font-mono text-[11px] text-studio-text-2">{d.ajustos!.length}</span>
            <BotoText onClick={() => canvia("Treu els ajustos de ducking", (x) => (x.ducking.ajustos = []))}>Treu-los</BotoText>
          </Fila>
        )}
      </Seccio>
      <Seccio titol="Pistes">
        {e.pistes
          .filter((p) => p.tipus === "audio")
          .map((p) =>
            p.tipus === "audio" ? (
              <Fila key={p.id} etiqueta={p.nom}>
                <Lliscador label={`Volum de ${p.nom}`} valor={p.volum} min={-30} max={12} pas={0.5} decimals={1} unitat="dB" onChange={(v) => canvia("Volum de la pista", (x) => {
                  const pp = x.pistes.find((y) => y.id === p.id);
                  if (pp && pp.tipus === "audio") pp.volum = v;
                }, `pv:${p.id}`)} onFinal={() => ed.tancaGrup()} />
              </Fila>
            ) : null,
          )}
      </Seccio>
      <Seccio titol="Màster">
        <Fila etiqueta="Normalitza">
          <Interruptor label="Normalitza el volum" actiu={e.audioMaster.normalitzar} onChange={(v) => canvia("Màster", (x) => (x.audioMaster.normalitzar = v))} />
          <Segmentat label="LUFS" valor={String(e.audioMaster.lufs) as "-14" | "-16" | "-23"} opcions={[{ id: "-14", nom: "−14" }, { id: "-16", nom: "−16" }, { id: "-23", nom: "−23" }]} onChange={(v) => canvia("LUFS", (x) => (x.audioMaster.lufs = Number(v) as -14 | -16 | -23))} />
        </Fila>
        <Fila etiqueta="Limitador">
          <Interruptor label="Limitador" actiu={e.audioMaster.limitador} onChange={(v) => canvia("Màster", (x) => (x.audioMaster.limitador = v))} />
        </Fila>
      </Seccio>
    </>
  );
}

export function PanellMarcadors() {
  const { e, ed, rep, avisa, editable } = useEditor();
  const [copiat, setCopiat] = useState(false);
  const caps = textCapitols(e);
  return (
    <Seccio
      titol={`Marcadors (${e.marcadors.length})`}
      accio={editable ? <BotoIcona icona={Plus} label="Afegeix un marcador al capçal" drecera="M" onClick={() => ed.canvia("Afegeix un marcador", (x) => afegeixMarcador(x, rep.t).e)} /> : undefined}
    >
      {e.marcadors.length === 0 && <p className="text-[11px] text-studio-text-3 py-4">Cap marcador.</p>}
      <ul className="-mx-10">
        {e.marcadors.map((m) => (
          <li key={m.id} className="grid grid-cols-[10px_52px_minmax(0,1fr)_auto_auto] items-center gap-x-6 px-10 h-28">
            <span className="w-8 h-8 rotate-45 scale-75" style={{ background: m.color }} aria-hidden />
            <button type="button" onClick={() => rep.seek(m.t)} className={`font-mono text-[11px] text-studio-text-3 hover:text-studio-text text-left ${FOCUS}`}>
              {formatTC(m.t)}
            </button>
            <input
              aria-label="Nom del marcador"
              defaultValue={m.nom}
              disabled={!editable}
              onKeyDown={(ev) => ev.stopPropagation()}
              onBlur={(ev) => ev.target.value !== m.nom && ed.canvia("Marcador", (x) => actualitzaMarcador(x, m.id, { nom: ev.target.value }))}
              className="h-24 px-4 min-w-0 text-[12px] bg-transparent text-studio-text border border-transparent hover:border-studio-line-strong focus:border-accent rounded-[4px] outline-none"
            />
            <BotoText actiu={m.tipus === "capitol"} title="Capítol de l'MP4 i de YouTube" onClick={() => ed.canvia("Marcador", (x) => actualitzaMarcador(x, m.id, { tipus: m.tipus === "capitol" ? "nota" : "capitol" }))}>
              Capítol
            </BotoText>
            {editable && <BotoIcona icona={Trash2} label="Treu el marcador" onClick={() => ed.canvia("Treu el marcador", (x) => eliminaMarcador(x, m.id))} />}
          </li>
        ))}
      </ul>
      {caps && (
        <div className="pt-6">
          <BotoText
            onClick={() => {
              navigator.clipboard
                ?.writeText(caps)
                .then(() => {
                  setCopiat(true);
                  avisa("Capítols copiats");
                  setTimeout(() => setCopiat(false), 2000);
                })
                .catch(() => avisa("No s'han pogut copiar", "error"));
            }}
          >
            <Copy size={12} aria-hidden /> {copiat ? "Copiats" : "Copia els capítols per a YouTube"}
          </BotoText>
        </div>
      )}
    </Seccio>
  );
}
