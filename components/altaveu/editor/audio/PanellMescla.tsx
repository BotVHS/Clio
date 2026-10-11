"use client";

/**
 * Panell «Mescla» v3 (substitueix el base): ducking, fosos creuats als talls
 * (D7), normalització per plataforma (D9), sonoritat en directe (D3), informe
 * de l'última exportació (D3) i accés al mesclador (D6).
 */

import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { aplicaPlataforma, fosCreuatDe, posaFosCreuat, posaObjectiuSonoritat } from "@/lib/altaveu/accions";
import { avisosInforme, type InformeSonoritat } from "@/lib/altaveu/audio/loudnorm";
import { textLufs } from "@/lib/altaveu/audio/lufs";
import { muta } from "@/lib/altaveu/accions/comuns";
import { NORMALITZACIO_PLATAFORMES } from "@/lib/altaveu/cataleg/audio";
import { useEditor } from "../EditorContext";
import { altaveuFetch } from "../../useAltaveu";
import { BotoText, CampNumeric, Fila, Interruptor, Lliscador, Seccio, Seleccio } from "../ui";
import { LecturaLufs, useMesures } from "./Nivells";

/** Normalització i limitador del màster (també al mesclador) */
export function ControlsMaster() {
  const { e, ed, editable } = useEditor();
  const m = e.audioMaster;
  const opcions = [{ id: "", nom: "Personalitzat" }, ...NORMALITZACIO_PLATAFORMES.map((p) => ({ id: p.id, nom: `${p.nom} · ${p.lufs}` }))];
  return (
    <div className="space-y-2">
      <Fila etiqueta="Normalitza">
        <Interruptor label="Normalitza la sonoritat a l'exportació" actiu={m.normalitzar} disabled={!editable} onChange={(v) => ed.canvia("Màster", (x) => posaObjectiuSonoritat(x, { normalitzar: v }))} />
      </Fila>
      {m.normalitzar && (
        <>
          <Fila etiqueta="Plataforma" htmlFor="p4-plataforma">
            <Seleccio id="p4-plataforma" label="Plataforma" valor={m.plataforma ?? ""} opcions={opcions} onChange={(v) => ed.canvia("Plataforma", (x) => aplicaPlataforma(x, v || null))} />
          </Fila>
          <Fila etiqueta="Objectiu">
            <CampNumeric label="Sonoritat objectiu" valor={m.lufs} min={-30} max={-8} pas={0.5} decimals={1} unitat="LUFS" disabled={!editable} onChange={(v) => ed.canvia("Objectiu de sonoritat", (x) => posaObjectiuSonoritat(x, { lufs: v }), "p4-lufs")} onFinal={() => ed.tancaGrup()} />
          </Fila>
          <Fila etiqueta="Pic real">
            <CampNumeric label="Pic real màxim" valor={m.picMaxim ?? -1.5} min={-9} max={0} pas={0.1} decimals={1} unitat="dBTP" disabled={!editable} onChange={(v) => ed.canvia("Pic màxim", (x) => posaObjectiuSonoritat(x, { picMaxim: v }), "p4-pic")} onFinal={() => ed.tancaGrup()} />
          </Fila>
        </>
      )}
      <Fila etiqueta="Limitador">
        <Interruptor label="Limitador del màster" actiu={m.limitador} disabled={!editable} onChange={(v) => ed.canvia("Màster", (x) => posaObjectiuSonoritat(x, { limitador: v }))} />
      </Fila>
    </div>
  );
}

/** Informe de sonoritat de l'última exportació final completada */
function InformeExportacio() {
  const { dades, projecte } = useEditor();
  const [inf, setInf] = useState<{ format: string; inf: InformeSonoritat } | null | "cap">(null);
  useEffect(() => {
    if (dades.mode !== "api") return setInf("cap");
    let viu = true;
    dades
      .exportacions(projecte.id)
      .then(async (r) => {
        const ult = r.exportacions.filter((x) => x.estat === "COMPLETAT" && x.tipus === "FINAL").sort((a, b) => (b.completatAt ?? "").localeCompare(a.completatAt ?? ""))[0];
        if (!ult) return viu && setInf("cap");
        const i = await altaveuFetch<InformeSonoritat>(`/api/altaveu/exportacions/${encodeURIComponent(ult.id)}/sonoritat`).catch(() => null);
        if (viu) setInf(i ? { format: ult.format, inf: i } : "cap");
      })
      .catch(() => viu && setInf("cap"));
    return () => {
      viu = false;
    };
  }, [dades, projecte.id]);
  if (!inf || inf === "cap") return <p className="text-[11px] text-studio-text-3 py-4">Sense mesura d&apos;exportació.</p>;
  const n = (v: number | null) => (v == null ? "−∞" : textLufs(v));
  const avisos = avisosInforme({ ...inf.inf, integrat: inf.inf.integrat ?? -Infinity, picReal: inf.inf.picReal ?? -Infinity });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-x-6 font-mono tabular-nums text-[12px] text-studio-text">
        <div title="Integrat (LUFS)">
          <div className="font-sans text-[10px] text-studio-text-3">Integrat</div>
          {n(inf.inf.integrat)}
        </div>
        <div title="Rang de sonoritat (LU)">
          <div className="font-sans text-[10px] text-studio-text-3">LRA</div>
          {n(inf.inf.lra)}
        </div>
        <div title="Pic real (dBTP)">
          <div className="font-sans text-[10px] text-studio-text-3">Pic real</div>
          {n(inf.inf.picReal)}
        </div>
        <div title="Màxim a curt termini (LUFS)">
          <div className="font-sans text-[10px] text-studio-text-3">Curt màx.</div>
          {n(inf.inf.curtMax)}
        </div>
      </div>
      <p className="font-mono text-[11px] text-studio-text-3">
        {inf.format}
        {inf.inf.objectiu != null ? ` · objectiu ${inf.inf.objectiu}` : ""}
      </p>
      {avisos.map((a) => (
        <p key={a} className="text-[11px] text-warn">
          {a}
        </p>
      ))}
    </div>
  );
}

export function PanellMesclaV3() {
  const { e, ed, editable, dialegs } = useEditor();
  const d = e.ducking;
  const { sonoritat } = useMesures(true);
  const principal = e.pistes.find((p) => p.tipus === "video" && p.principal);
  const fosP = principal ? fosCreuatDe(principal) : 0;
  const canviaD = (etiqueta: string, fn: (x: typeof e) => void, clau?: string) => ed.canvia(etiqueta, (x) => muta(x, fn), clau);
  return (
    <>
      <div className="px-10 py-6 border-b border-studio-line">
        <BotoText onClick={() => dialegs.obre("p4.mesclador")} title="Mesclador (Ctrl+Alt+M)">
          <SlidersHorizontal size={12} aria-hidden /> Obre el mesclador
        </BotoText>
      </div>
      <Seccio titol="Sonoritat">
        <LecturaLufs s={sonoritat} objectiu={e.audioMaster.normalitzar ? e.audioMaster.lufs : null} picMaxim={e.audioMaster.picMaxim} />
      </Seccio>
      <Seccio titol="Màster">
        <ControlsMaster />
      </Seccio>
      <Seccio titol="Ducking">
        <Fila etiqueta="Automàtic">
          <Interruptor label="Ducking automàtic" actiu={d.activat} disabled={!editable} onChange={(v) => canviaD("Ducking", (x) => (x.ducking.activat = v))} />
        </Fila>
        <Fila etiqueta="Reducció">
          <Lliscador label="Reducció" valor={d.reduccio} min={-30} max={0} pas={1} decimals={0} unitat="dB" onChange={(v) => canviaD("Ducking", (x) => (x.ducking.reduccio = v), "duck")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Atac">
          <CampNumeric label="Atac" valor={d.atac} min={0} max={2} pas={0.05} unitat="s" onChange={(v) => canviaD("Ducking", (x) => (x.ducking.atac = v), "atac")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        <Fila etiqueta="Alliberament">
          <CampNumeric label="Alliberament" valor={d.alliberament} min={0} max={3} pas={0.05} unitat="s" onChange={(v) => canviaD("Ducking", (x) => (x.ducking.alliberament = v), "alli")} onFinal={() => ed.tancaGrup()} />
        </Fila>
        {(d.ajustos?.length ?? 0) > 0 && (
          <Fila etiqueta="Ajustos">
            <span className="font-mono text-[11px] text-studio-text-2">{d.ajustos!.length}</span>
            <BotoText onClick={() => canviaD("Treu els ajustos de ducking", (x) => (x.ducking.ajustos = []))}>Treu-los</BotoText>
          </Fila>
        )}
      </Seccio>
      <Seccio titol="Fosos creuats">
        {principal && (
          <Fila etiqueta="Talls">
            <Interruptor label="Fos creuat d'àudio als talls de la pista principal" actiu={fosP > 0} disabled={!editable} onChange={(v) => ed.canvia("Fosos creuats", (x) => posaFosCreuat(x, principal.id, v ? 0.08 : 0))} />
            {fosP > 0 && <CampNumeric label="Durada del fos als talls" valor={fosP} min={0.01} max={2} pas={0.01} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => ed.canvia("Fosos creuats", (x) => posaFosCreuat(x, principal.id, v), "p4-fosP")} onFinal={() => ed.tancaGrup()} />}
          </Fila>
        )}
        {e.pistes.map((p) =>
          p.tipus === "audio" ? (
            <Fila key={p.id} etiqueta={p.nom}>
              <Interruptor label={`Fos creuat entre clips de ${p.nom}`} actiu={(p.fosCreuat ?? 0) > 0} disabled={!editable} onChange={(v) => ed.canvia("Fosos creuats", (x) => posaFosCreuat(x, p.id, v ? 0.5 : 0))} />
              {(p.fosCreuat ?? 0) > 0 && <CampNumeric label={`Durada del fos de ${p.nom}`} valor={p.fosCreuat!} min={0.01} max={10} pas={0.05} decimals={2} unitat="s" ample="w-[72px]" onChange={(v) => ed.canvia("Fosos creuats", (x) => posaFosCreuat(x, p.id, v), `p4-fos-${p.id}`)} onFinal={() => ed.tancaGrup()} />}
            </Fila>
          ) : null,
        )}
      </Seccio>
      <Seccio titol="Última exportació" obert={false}>
        <InformeExportacio />
      </Seccio>
    </>
  );
}
