"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { enllacYoutube, tallDe } from "@/lib/altaveu";
import { copiaText } from "@/components/municipi/plens/ui";
import { useEditor } from "../EditorContext";
import { BotoPetit, FilaInterruptor, Lliscador, Seccio, Segmentat, SelectorColor } from "../controls";
import { textPublicacioSuggerit } from "../util";
import { ESTUDI } from "../../estudi";

/** Panell «Marca»: barra de progrés (§11.4). */
export function PanellMarca() {
  const { e, ed, potEditar, regidorsRetol, clip } = useEditor();
  const b = e.barraProgres;
  const set = (etiqueta: string, canvi: Partial<typeof b>, clau?: string) => ed.canvia(etiqueta, (x) => ({ ...x, barraProgres: { ...x.barraProgres, ...canvi } }), clau);
  const colorGrup = clip.regidor?.grup?.color ?? regidorsRetol[0]?.color;
  return (
    <div>
      <Seccio titol="Barra de progrés">
        <FilaInterruptor label="Mostra la barra de progrés" hint="Ajuda a retenir: qui mira sap quant falta." on={b.activat} onChange={(v) => set(v ? "Activa la barra de progrés" : "Desactiva la barra de progrés", { activat: v })} disabled={!potEditar} />
        {b.activat && (
          <>
            <Segmentat<typeof b.posicio>
              label="Posició de la barra"
              value={b.posicio}
              onChange={(v) => set("Posició de la barra", { posicio: v })}
              opcions={[
                { id: "dalt", label: "Dalt" },
                { id: "baix", label: "Baix" },
              ]}
            />
            <SelectorColor label="Color" value={b.color} onChange={(c) => set("Color de la barra", { color: c })} extra={colorGrup ? [colorGrup] : []} />
            <Lliscador label="Gruix" value={b.gruix} min={4} max={24} onChange={(v) => set("Gruix de la barra", { gruix: v }, "barra-gruix")} onCommit={ed.tancaGrup} format={(v) => `${v} px`} disabled={!potEditar} />
          </>
        )}
      </Seccio>
      <Seccio titol="Logo i intro">
        <p className="text-[12px] text-slate-400 leading-snug">El logo, la intro i l&apos;outro arribaran amb els kits de marca de l&apos;espai.</p>
      </Seccio>
    </div>
  );
}

/** Panell «Àudio» (§12). */
export function PanellAudio() {
  const { e, ed, potEditar } = useEditor();
  const a = e.audio;
  const set = (etiqueta: string, canvi: Partial<typeof a>, clau?: string) => ed.canvia(etiqueta, (x) => ({ ...x, audio: { ...x.audio, ...canvi } }), clau);
  const fmtS = (v: number) => (v ? `${v.toFixed(2).replace(".", ",")} s` : "Cap");
  return (
    <div>
      <Seccio titol="Àudio">
        <FilaInterruptor
          label="Normalitza el volum"
          hint="Iguala el volum perquè se senti bé al mòbil (−14 LUFS)."
          on={a.normalitzar}
          onChange={(v) => set(v ? "Activa la normalització" : "Desactiva la normalització", { normalitzar: v })}
          disabled={!potEditar}
        />
        <Lliscador
          label="Volum"
          value={a.volum}
          min={-20}
          max={10}
          step={0.5}
          marca={0}
          onChange={(v) => set("Volum", { volum: v }, "volum")}
          onCommit={ed.tancaGrup}
          format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toString().replace(".", ",")} dB`}
          disabled={!potEditar}
        />
        <p className="text-[11px] text-slate-400">A la previsualització només s&apos;aplica la reducció de volum; l&apos;exportació aplica el guany i la normalització.</p>
      </Seccio>
      <Seccio titol="Foses">
        <Lliscador label="Entrada" value={a.fosaEntrada} min={0} max={2} step={0.05} onChange={(v) => set("Fosa d'entrada", { fosaEntrada: v }, "fosa-in")} onCommit={ed.tancaGrup} format={fmtS} disabled={!potEditar} />
        <Lliscador label="Sortida" value={a.fosaSortida} min={0} max={2} step={0.05} onChange={(v) => set("Fosa de sortida", { fosaSortida: v }, "fosa-out")} onCommit={ed.tancaGrup} format={fmtS} disabled={!potEditar} />
        <p className="text-[11px] text-slate-400">Als talls interns s&apos;hi aplica una microfosa automàtica perquè no se senti el salt.</p>
      </Seccio>
    </div>
  );
}

/** Panell «Publicació»: text suggerit + enllaç al moment del ple. */
export function PanellPublicacio() {
  const { clip, e, ed, potEditar, avisa } = useEditor();
  const tall = tallDe(e.trams);
  const enllac = enllacYoutube(clip.ple.youtubeId, tall.inici);
  const pub = e.publicacio ?? { text: "", enllacAlMoment: true };
  const suggerit = textPublicacioSuggerit({
    edicio: e,
    regidor: clip.regidor ? { nom: clip.regidor.nom, grup: clip.regidor.grup?.sigles || clip.regidor.grup?.nom } : null,
    dataPle: clip.ple.dataPle,
    enllac: null,
  });
  const [text, setText] = useState(pub.text || suggerit);
  useEffect(() => {
    if (!pub.text) setText(suggerit);
    // Només quan canvia el suggeriment i no s'ha escrit res
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggerit]);
  const final = `${text.trim()}${pub.enllacAlMoment ? `\n\n${enllac}` : ""}`;
  const set = (canvi: Partial<typeof pub>, clau?: string) => ed.canvia("Text de la publicació", (x) => ({ ...x, publicacio: { ...(x.publicacio ?? { text: "", enllacAlMoment: true }), ...canvi } }), clau);
  return (
    <div>
      <Seccio titol="Text de la publicació">
        <textarea
          value={text}
          rows={8}
          readOnly={!potEditar}
          onChange={(ev) => {
            setText(ev.target.value);
            set({ text: ev.target.value }, "pub-text");
          }}
          onBlur={ed.tancaGrup}
          onKeyDown={(ev) => ev.stopPropagation()}
          className={`${ESTUDI.camp} h-auto py-8 leading-relaxed resize-y`}
          aria-label="Text de la publicació"
        />
        <FilaInterruptor label="Afegeix l'enllaç al moment del ple" hint="Enllaç de YouTube al minut exacte: context complet per a qui vulgui veure-ho." on={pub.enllacAlMoment} onChange={(v) => set({ enllacAlMoment: v, text })} disabled={!potEditar} />
        {pub.enllacAlMoment && (
          <a href={enllac} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] text-sky-300 hover:text-sky-200 break-all">
            <ExternalLink size={12} aria-hidden /> {enllac}
          </a>
        )}
        <div className="flex gap-6">
          <BotoPetit
            className="flex-1"
            onClick={async () => avisa((await copiaText(final)) ? "Text de la publicació copiat" : "No s'ha pogut copiar")}
          >
            <Copy size={12} aria-hidden /> Copia el text
          </BotoPetit>
          {potEditar && text !== suggerit && (
            <BotoPetit
              onClick={() => {
                setText(suggerit);
                set({ text: "" });
              }}
            >
              Suggeriment
            </BotoPetit>
          )}
        </div>
        <p className="text-[11px] text-slate-400 leading-snug">Fragment breu amb atribució i enllaç a la sessió completa: és l&apos;ús de cita i crítica política.</p>
      </Seccio>
    </div>
  );
}
