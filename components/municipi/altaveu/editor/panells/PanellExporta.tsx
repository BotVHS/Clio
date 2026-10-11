"use client";

import { useState } from "react";
import { AlertTriangle, Ban, Captions, Copy, Download, Library, Loader2, RotateCcw, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import {
  EXPORT_ESTAT_INFO,
  FORMATS,
  FORMAT_LIST,
  duradaSortida,
  exportActiu,
  posicioGanxoDefecte,
  type ExportResum,
  type FormatClip,
} from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { copiaText, formatMida, tempsRelatiu } from "@/components/municipi/plens/ui";
import { useAltaveuMutacions } from "../../useAltaveu";
import { EXPORT_META } from "../../estats";
import { ESTUDI } from "../../estudi";
import { ConfirmaDialog, IconaFormat } from "../../comuns";
import { descarregaUrl, useCompartirVideo } from "../../compartir";
import { titolClip } from "../../estats";
import { useEditor } from "../EditorContext";
import { Avis, Seccio } from "../controls";
import { avisosTall, formatTC } from "../util";

/** Panell «Exporta» (§13): variants, comprovacions, progrés i descàrregues. */
export function PanellExporta() {
  const { clip, e, formatsExport, setFormatsExport, potEditar, llancaExport, exportant, paraules, material, setEina } = useEditor();
  const { basePath } = useMunicipi();
  const durada = duradaSortida(e.trams);
  const avisos: string[] = [];
  if (avisosTall(e.trams, clip.context.segments, paraules.totes, material).length) avisos.push("El tall comença o acaba a mitja frase.");
  if (durada > 90) avisos.push(`El clip dura ${formatTC(durada, 0)}: per a xarxes, millor per sota de 90 s.`);
  if (!e.subtitols.activat) avisos.push("Recomanem subtítols: molta gent mira els vídeos sense so.");
  for (const f of formatsExport) {
    const fora = e.textos.some((x) => (x.posicio[f] ?? posicioGanxoDefecte(f)).y < FORMATS[f].safe.dalt);
    if (fora) avisos.push(`Un títol entra a la zona segura superior del ${f}.`);
  }
  if (!clip.regidor && e.retols.length === 0) avisos.push("El parlant no està identificat: revisa que el clip sigui d'un regidor.");

  const toggle = (f: FormatClip) => setFormatsExport(formatsExport.includes(f) ? formatsExport.filter((x) => x !== f) : [...formatsExport, f]);
  const n = formatsExport.length;
  const exps = [...clip.exportacions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div>
      <Seccio titol="Exporta">
        <fieldset className="space-y-4">
          <legend className="text-[11px] font-semibold text-slate-400 mb-6">Variants</legend>
          {FORMAT_LIST.map((f) => (
            <label key={f} className="flex items-center gap-10 min-h-[40px] px-10 rounded-small bg-slate-800/60 hover:bg-slate-800 cursor-pointer">
              <input type="checkbox" checked={formatsExport.includes(f)} onChange={() => toggle(f)} className="accent-sky-400 w-[16px] h-[16px]" />
              <IconaFormat format={f} className="text-slate-300" />
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-semibold tabular-nums">
                  {FORMATS[f].label} <span className="text-slate-400 font-medium">· {FORMATS[f].w}×{FORMATS[f].h}</span>
                </span>
                <span className="block text-[11px] text-slate-400 truncate">{FORMATS[f].us}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="text-[12px] text-slate-300">
          Durada final <span className="tabular-nums font-semibold">{formatTC(durada)}</span> · subtítols {e.subtitols.activat ? "cremats al vídeo i també en fitxer .srt" : "desactivats"}
        </p>
        {avisos.length > 0 && (
          <ul className="space-y-4">
            {avisos.map((a) => (
              <li key={a} className="flex items-start gap-6 text-[12px] text-amber-200">
                <AlertTriangle size={12} className="mt-2 shrink-0" aria-hidden /> {a}
              </li>
            ))}
          </ul>
        )}
        {n === 0 && <p className="text-[12px] text-red-300">Tria almenys una variant.</p>}
        {clip.estat !== "LLEST" && clip.estat !== "AMPLIANT" && (
          <Avis to="curs">El vídeo encara s&apos;està preparant: l&apos;exportació començarà automàticament quan estigui a punt.</Avis>
        )}
        {potEditar && (
          <button type="button" disabled={n === 0 || exportant} onClick={() => llancaExport(formatsExport)} className={`${ESTUDI.botoPrimari} w-full h-[40px] text-[13px]`}>
            {exportant ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Download size={14} aria-hidden />}
            {n <= 1 ? "Exporta 1 vídeo" : `Exporta ${n} vídeos`}
          </button>
        )}
        {clip.exportarEnLlest.length > 0 && clip.estat !== "LLEST" && (
          <p className="text-[11px] text-slate-400">Pendents de preparar: {clip.exportarEnLlest.join(", ")}</p>
        )}
      </Seccio>

      <Seccio titol="Exportacions" dreta={exps.some((x) => x.estat === "COMPLETAT") ? <Link href={`${basePath}/altaveu/biblioteca`} className="inline-flex items-center gap-4 text-[11px] text-sky-300 hover:text-sky-200"><Library size={12} aria-hidden /> Biblioteca</Link> : null}>
        {exps.length === 0 ? (
          <p className="text-[12px] text-slate-400">Encara no s&apos;ha exportat cap variant.</p>
        ) : (
          <ul className="space-y-8" aria-live="polite">
            {exps.map((x) => (
              <FilaExport key={x.id} x={x} onReintenta={() => llancaExport([x.format])} onTornaExporta={() => llancaExport([x.format])} />
            ))}
          </ul>
        )}
        <button type="button" onClick={() => setEina("publicacio")} className="text-[12px] text-sky-300 hover:text-sky-200">
          Prepara el text de la publicació →
        </button>
      </Seccio>
    </div>
  );
}

function FilaExport({ x, onReintenta, onTornaExporta }: { x: ExportResum; onReintenta: () => void; onTornaExporta: () => void }) {
  const { clip, potEditar, avisa } = useEditor();
  const { eliminarExport } = useAltaveuMutacions();
  const { suportat, estat, comparteix } = useCompartirVideo();
  const [confirma, setConfirma] = useState(false);
  const actiu = exportActiu(x.estat);
  const meta = EXPORT_META[x.estat];
  const v = Math.round(x.progres);
  const cls =
    x.estat === "ERROR" ? "bg-red-500/10 border-red-500/30" : x.estat === "COMPLETAT" ? "bg-emerald-500/[0.06] border-emerald-500/20" : actiu ? "bg-indigo-500/10 border-indigo-400/30" : "bg-slate-800/50 border-slate-700";
  return (
    <li className={`rounded-small border px-10 py-8 space-y-6 ${cls}`}>
      <div className="flex items-center gap-8">
        <IconaFormat format={x.format} className="text-slate-300" />
        <span className="text-[13px] font-semibold tabular-nums">{x.format}</span>
        <span className={`inline-flex items-center text-[10px] font-semibold px-6 py-[1px] rounded-pill border ${meta.clsFosc}`}>{EXPORT_ESTAT_INFO[x.estat].label}</span>
        {x.desactualitzada && x.estat === "COMPLETAT" && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border bg-amber-500/10 text-amber-200 border-amber-400/30">Desactualitzada</span>}
        <span className="flex-1" />
        {potEditar && (
          <button
            type="button"
            aria-label={actiu ? `Cancel·la l'exportació ${x.format}` : `Elimina l'exportació ${x.format}`}
            title={actiu ? "Cancel·la" : "Elimina"}
            onClick={() => (actiu ? eliminarExport.mutate({ id: clip.id, expId: x.id }) : setConfirma(true))}
            className={`${ESTUDI.icona} w-[28px] h-[28px] hover:!text-red-300`}
          >
            {actiu ? <Ban size={13} aria-hidden /> : <Trash2 size={13} aria-hidden />}
          </button>
        )}
      </div>
      {actiu && (
        <div className="space-y-4">
          <div className="flex items-center gap-8 text-[12px]">
            <span className="flex-1 min-w-0 truncate text-indigo-200" aria-live="polite">
              {x.fase || (x.estat === "PENDENT" ? "A la cua" : `Renderitzant ${x.format}`)}
              <span className="text-slate-400"> · iniciat {tempsRelatiu(x.createdAt)}</span>
            </span>
            {x.estat === "RENDERITZANT" && <span className="tabular-nums font-semibold">{v}%</span>}
          </div>
          <div
            role="progressbar"
            aria-label={`Exportació ${x.format}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={x.estat === "PENDENT" ? undefined : v}
            aria-valuetext={x.estat === "PENDENT" ? "A la cua" : `${v} %, ${x.fase ?? "renderitzant"}`}
            className="h-[6px] rounded-full bg-white/10 overflow-hidden"
          >
            {x.estat === "PENDENT" ? (
              <div className="h-full w-1/3 rounded-full bg-indigo-400/60 animate-pulse motion-reduce:animate-none" />
            ) : (
              <div className={`h-full rounded-full ${meta.bar} transition-all duration-700 motion-reduce:transition-none`} style={{ width: `${v}%` }} />
            )}
          </div>
          <p className="text-[11px] text-slate-400">Pots continuar editant: els canvis posteriors quedaran com a «Canvis sense exportar».</p>
        </div>
      )}
      {x.estat === "ERROR" && (
        <div className="space-y-6">
          <p className="text-[12px] text-red-300">{x.error || `No s'ha pogut renderitzar el ${x.format}.`}</p>
          <div className="flex flex-wrap gap-6">
            {potEditar && (
              <button type="button" onClick={onReintenta} className={`${ESTUDI.botoSecundari} h-[30px] px-10 text-[12px]`}>
                <RotateCcw size={12} aria-hidden /> Torna-ho a provar
              </button>
            )}
            <button
              type="button"
              onClick={async () => avisa((await copiaText(`Clip ${clip.id} · exportació ${x.id} (${x.format}): ${x.error ?? "error"}`)) ? "Detall copiat" : "No s'ha pogut copiar")}
              className={`${ESTUDI.botoFantasma} h-[30px] px-10 text-[12px]`}
            >
              <Copy size={12} aria-hidden /> Copia el detall
            </button>
          </div>
        </div>
      )}
      {x.estat === "COMPLETAT" && (
        <div className="space-y-6">
          <p className="text-[11px] text-slate-400 tabular-nums">
            {x.amplada ?? FORMATS[x.format].w}×{x.alcada ?? FORMATS[x.format].h}
            {x.mida ? ` · ${formatMida(x.mida)}` : ""}
            {x.durada ? ` · ${formatTC(x.durada)}` : ""} · {tempsRelatiu(x.completatAt ?? x.createdAt)}
          </p>
          <div className="flex flex-wrap gap-6">
            {x.descarregaUrl && (
              <button type="button" onClick={() => descarregaUrl(x.descarregaUrl!, x.nomFitxer)} className={`${ESTUDI.botoSecundari} h-[32px] px-10 text-[12px]`}>
                <Download size={12} aria-hidden /> Descarrega{x.mida ? ` · ${formatMida(x.mida)}` : ""}
              </button>
            )}
            {suportat && x.url && (
              <button
                type="button"
                disabled={estat === "preparant"}
                onClick={async () => {
                  const r = await comparteix(x.url!, x.nomFitxer, titolClip(clip));
                  if (r === "error" || r === "nosuportat") avisa("Aquest navegador no pot compartir el vídeo: descarrega'l");
                }}
                className={`${ESTUDI.botoPrimari} h-[32px] px-10 text-[12px]`}
              >
                {estat === "preparant" ? <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Share2 size={12} aria-hidden />}
                {estat === "preparant" ? "Preparant…" : estat === "llest" ? "Toca per compartir" : "Comparteix"}
              </button>
            )}
            {x.srtUrl && (
              <button type="button" onClick={() => descarregaUrl(x.srtUrl!, x.nomFitxer.replace(/\.mp4$/, ".srt"))} className={`${ESTUDI.botoFantasma} h-[32px] px-8 text-[12px]`}>
                <Captions size={12} aria-hidden /> .srt
              </button>
            )}
            {x.desactualitzada && potEditar && (
              <button type="button" onClick={onTornaExporta} className={`${ESTUDI.botoFantasma} h-[32px] px-8 text-[12px] !text-amber-200`}>
                <RotateCcw size={12} aria-hidden /> Torna a exportar
              </button>
            )}
          </div>
        </div>
      )}
      <ConfirmaDialog
        open={confirma}
        title={`Eliminar l'exportació ${x.format}?`}
        text="S'esborrarà el fitxer exportat. Sempre el pots tornar a exportar."
        loading={eliminarExport.isPending}
        onConfirm={() => eliminarExport.mutate({ id: clip.id, expId: x.id }, { onSuccess: () => setConfirma(false) })}
        onClose={() => setConfirma(false)}
      />
    </li>
  );
}
