"use client";

import { useState } from "react";
import { AlertTriangle, CloudDownload, Crosshair, Loader2, RotateCcw, Scissors, Trash2, Undo2 } from "lucide-react";
import { arrodoneix, duradaSortida, nouId, tallDe } from "@/lib/altaveu";
import { useEditor } from "../EditorContext";
import { Avis, BotoPetit, CampNumeric, FilaInterruptor, Seccio, parseTemps } from "../controls";
import { ajustaAFrase, avisosTall, buits, clamp, divideix, formatPle, formatTC, mouEntrada, mouSortida, recuperaBuit } from "../util";
import { valoracioDurada } from "../../estats";
import { ESTUDI } from "../../estudi";

/** Panell «Retall»: entrada/sortida, ampliar el tall, talls interns, avisos. */
export function PanellRetall() {
  const { clip, e, ed, player, material, paraules, amplia, ampliant, potEditar, seleccio, setSeleccio, avisa } = useEditor();
  const [frases, setFrases] = useState(true);
  const tall = tallDe(e.trams);
  const durada = duradaSortida(e.trams);
  const val = valoracioDurada(durada);
  const original = { inici: clip.origenInici, fi: clip.origenFi };
  const modificat = Math.abs(tall.inici - original.inici) > 0.05 || Math.abs(tall.fi - original.fi) > 0.05 || e.trams.length > 1;
  const avisos = avisosTall(e.trams, clip.context.segments, paraules.totes, material);
  const forats = buits(e.trams);
  const limitPle = clip.duradaPle ?? Infinity;

  const posaEntrada = (t: number, clau?: string) =>
    ed.canvia("Mou l'entrada", (x) => ({ ...x, trams: mouEntrada(x.trams, arrodoneix(clamp(t, material.inici, material.fi))) }), clau);
  const posaSortida = (t: number, clau?: string) =>
    ed.canvia("Mou la sortida", (x) => ({ ...x, trams: mouSortida(x.trams, arrodoneix(clamp(t, material.inici, material.fi))) }), clau);

  /** Ajust amb botons: fora del material → demana ampliar */
  const desplaça = (extrem: "entrada" | "sortida", d: number) => {
    const base = extrem === "entrada" ? tall.inici : tall.fi;
    let t = base + d;
    if (frases && Math.abs(d) >= 1) t = ajustaAFrase(clip.context.segments, paraules.totes, t, extrem === "entrada" ? "inici" : "fi", Math.min(3, Math.abs(d) / 2));
    if (t < material.inici - 0.01 && material.inici > 0.01) {
      amplia("abans", Math.max(30, Math.ceil(material.inici - t + 5)));
      avisa("Recuperant material anterior…");
    } else if (t > material.fi + 0.01 && material.fi < limitPle - 0.01) {
      amplia("despres", Math.max(30, Math.ceil(t - material.fi + 5)));
      avisa("Recuperant material posterior…");
    }
    if (extrem === "entrada") posaEntrada(t);
    else posaSortida(t);
  };

  const necessitaAmpliar = (extrem: "entrada" | "sortida", d: number) => {
    const t = (extrem === "entrada" ? tall.inici : tall.fi) + d;
    return (t < material.inici - 0.01 && material.inici > 0.01) || (t > material.fi + 0.01 && material.fi < limitPle - 0.01);
  };

  const trSel = seleccio?.tipus === "tram" ? e.trams.find((x) => x.id === seleccio.id) : null;

  return (
    <div>
      <Seccio titol="Tall">
        <div className="grid grid-cols-2 gap-10">
          <div className="space-y-4">
            <CampNumeric
              label="Entrada"
              value={tall.inici - original.inici}
              format={(v) => formatTC(v)}
              parse={parseTemps}
              onChange={(v) => posaEntrada(original.inici + v, "entrada-camp")}
              onCommit={ed.tancaGrup}
              pas={0.1}
              disabled={!potEditar}
              hint={`${formatPle(tall.inici)} al ple`}
            />
            <BotoPetit onClick={() => posaEntrada(player.getT())} disabled={!potEditar} className="w-full" title="Posa l'entrada al capçal (I)">
              <Crosshair size={12} aria-hidden /> Al capçal
            </BotoPetit>
          </div>
          <div className="space-y-4">
            <CampNumeric
              label="Sortida"
              value={tall.fi - original.inici}
              format={(v) => formatTC(v)}
              parse={parseTemps}
              onChange={(v) => posaSortida(original.inici + v, "sortida-camp")}
              onCommit={ed.tancaGrup}
              pas={0.1}
              disabled={!potEditar}
              hint={`${formatPle(tall.fi)} al ple`}
            />
            <BotoPetit onClick={() => posaSortida(player.getT())} disabled={!potEditar} className="w-full" title="Posa la sortida al capçal (O)">
              <Crosshair size={12} aria-hidden /> Al capçal
            </BotoPetit>
          </div>
        </div>
        <div className="flex items-baseline justify-between gap-8">
          <span className="text-[11px] font-semibold text-slate-400">Durada</span>
          <span className="text-[18px] font-semibold tabular-nums">{formatTC(durada)}</span>
        </div>
        <p className={`text-[11px] ${val.to === "ok" ? "text-emerald-300" : val.to === "avis" ? "text-amber-200" : "text-red-300"}`}>{val.text}</p>
        {modificat && potEditar && (
          <button
            type="button"
            onClick={() =>
              ed.canvia("Torna al tall original", (x) => ({ ...x, trams: [{ id: nouId("t"), inici: clamp(original.inici, material.inici, material.fi), fi: clamp(original.fi, material.inici, material.fi) }] }))
            }
            className={`${ESTUDI.botoFantasma} h-[30px] px-8 text-[12px]`}
          >
            <RotateCcw size={12} aria-hidden /> Torna al tall original
          </button>
        )}
        {avisos.map((a) => (
          <Avis
            key={a.extrem}
            accio={
              potEditar && (
                <BotoPetit onClick={() => (a.extrem === "entrada" ? posaEntrada(a.proposta) : posaSortida(a.proposta))}>Ajusta</BotoPetit>
              )
            }
          >
            <span className="inline-flex items-start gap-6">
              <AlertTriangle size={12} className="mt-2 shrink-0" aria-hidden />
              {a.extrem === "entrada" ? "L'entrada" : "La sortida"} talla {a.motiu === "paraula" ? "una paraula" : "a mitja frase"}.
            </span>
          </Avis>
        ))}
      </Seccio>

      <Seccio titol="Amplia el tall">
        {(["entrada", "sortida"] as const).map((extrem) => (
          <div key={extrem} className="flex items-center gap-4">
            <span className="w-[44px] text-[11px] font-semibold text-slate-400">{extrem === "entrada" ? "Inici" : "Final"}</span>
            {[-10, -1, 1, 10].map((d) => (
              <BotoPetit key={d} disabled={!potEditar || ampliant} onClick={() => desplaça(extrem, d)} className="flex-1 px-4" title={necessitaAmpliar(extrem, d) ? "Cal descarregar més material" : undefined}>
                {necessitaAmpliar(extrem, d) && <CloudDownload size={11} aria-hidden />}
                {d > 0 ? `+${d}` : `−${-d}`} s
              </BotoPetit>
            ))}
          </div>
        ))}
        <FilaInterruptor label="Ajusta a frases completes" hint="Els botons de ±10 s i ±1 s encaixen al límit de frase més proper." on={frases} onChange={setFrases} />
        <p className="text-[11px] text-slate-400 leading-snug">
          Material descarregat: {formatPle(material.inici)} – {formatPle(material.fi)}
          {clip.font ? "" : " (en preparació)"}.
        </p>
        {clip.font && potEditar && (
          <div className="flex gap-6">
            <BotoPetit className="flex-1" disabled={ampliant || material.inici <= 0.01} onClick={() => amplia("abans", 30)}>
              {ampliant ? <Loader2 size={11} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <CloudDownload size={11} aria-hidden />} 30 s anteriors
            </BotoPetit>
            <BotoPetit className="flex-1" disabled={ampliant || material.fi >= limitPle - 0.01} onClick={() => amplia("despres", 30)}>
              {ampliant ? <Loader2 size={11} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <CloudDownload size={11} aria-hidden />} 30 s posteriors
            </BotoPetit>
          </div>
        )}
        {clip.estat === "AMPLIANT" && (
          <Avis to="curs">
            {clip.fase || "Descarregant més material"} · {Math.round(clip.progres)} %. Pots continuar editant.
          </Avis>
        )}
      </Seccio>

      <Seccio titol="Talls interns">
        <p className="text-[11px] text-slate-400 leading-snug">
          Divideix al capçal (S) i elimina un tram, o selecciona paraules a la transcripció i tria «Elimina del clip».
        </p>
        <div className="flex gap-6">
          <BotoPetit
            className="flex-1"
            disabled={!potEditar}
            onClick={() => {
              const t = player.getT();
              if (!divideix(e.trams, t)) return avisa("El capçal ha de ser dins d'un tram");
              ed.canvia("Divideix al capçal", (x) => ({ ...x, trams: divideix(x.trams, t) ?? x.trams }));
            }}
          >
            <Scissors size={12} aria-hidden /> Divideix al capçal
          </BotoPetit>
          <BotoPetit
            className="flex-1"
            disabled={!potEditar || !trSel || e.trams.length < 2}
            onClick={() => {
              if (!trSel) return;
              ed.canvia("Elimina el tram", (x) => ({ ...x, trams: x.trams.filter((t) => t.id !== trSel.id) }));
              setSeleccio(null);
            }}
          >
            <Trash2 size={12} aria-hidden /> Elimina el tram
          </BotoPetit>
        </div>
        {e.trams.length > 1 && (
          <ol className="space-y-4">
            {e.trams.map((tr, i) => (
              <li key={tr.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSeleccio({ tipus: "tram", id: tr.id });
                    player.seek(tr.inici);
                  }}
                  className={`w-full flex items-center gap-8 h-[30px] px-8 rounded-small text-[12px] tabular-nums text-left ${trSel?.id === tr.id ? "bg-sky-500/15 ring-1 ring-inset ring-sky-400/40" : "hover:bg-white/5"}`}
                >
                  <span className="text-slate-400">{i + 1}</span>
                  <span className="flex-1">
                    {formatTC(tr.inici - tall.inici)} – {formatTC(tr.fi - tall.inici)}
                  </span>
                  <span className="text-slate-400">{formatTC(tr.fi - tr.inici)}</span>
                </button>
                {forats.find((f) => f.i === i) && potEditar && (
                  <button
                    type="button"
                    onClick={() => ed.canvia("Recupera el fragment eliminat", (x) => ({ ...x, trams: recuperaBuit(x.trams, i) }))}
                    className="ml-16 inline-flex items-center gap-4 h-[26px] px-6 text-[11px] text-red-200 hover:text-white"
                  >
                    <Undo2 size={11} aria-hidden /> Recupera el fragment eliminat ({formatTC((forats.find((f) => f.i === i)?.fi ?? 0) - (forats.find((f) => f.i === i)?.inici ?? 0))})
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </Seccio>
    </div>
  );
}
