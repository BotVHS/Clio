"use client";

/** E12: «Desa com a plantilla» — amb els camps (E4) i les ranures (mitjans buits). */

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { convertiARanures } from "@/lib/altaveu/accions/grafics";
import type { Clip } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { BotoIcona, BotoPrimari, BotoText, CampText, Fila, Interruptor } from "../ui";
import { altaveuFetch, missatge } from "./comuns";

export function DialegDesaPlantilla({ onTanca }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const c = useEditor();
  const qc = useQueryClient();
  const [nom, setNom] = useState(c.ed.titol || "Plantilla");
  const [descripcio, setDescripcio] = useState("");
  const [ranures, setRanures] = useState(true);
  const [desant, setDesant] = useState(false);
  const mitjans = useMemo(() => c.edicioCompleta.pistes.flatMap((p) => p.clips as Clip[]).filter((x) => (x.tipus === "video" || x.tipus === "imatge") && x.recursId), [c.edicioCompleta]);

  async function desa() {
    setDesant(true);
    try {
      const e = ranures ? convertiARanures(c.edicioCompleta, mitjans.map((m) => m.id)) : c.edicioCompleta;
      await altaveuFetch("/api/altaveu/plantilles", {
        method: "POST",
        body: JSON.stringify({ nom: nom.trim(), descripcio: descripcio.trim() || null, formatPrincipal: e.formatPrincipal, edicio: e, ...(c.projecte.ambit ? { espaiSlug: c.projecte.ambit.slug } : {}) }),
      });
      await qc.invalidateQueries({ queryKey: ["altaveu", "plantilles"] });
      c.avisa("Plantilla desada");
      onTanca();
    } catch (err) {
      c.avisa(missatge(err), "error");
    } finally {
      setDesant(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="p5-desa-plantilla" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onTanca}>
      <div className="w-[400px] max-w-[calc(100vw-32px)] bg-studio-2 border border-studio-line-strong rounded-[6px] shadow-[0_6px_20px_rgba(0,0,0,0.45)]" onClick={(ev) => ev.stopPropagation()}>
        <div className="h-32 px-10 flex items-center border-b border-studio-line">
          <h2 id="p5-desa-plantilla" className="flex-1 text-[12px] font-semibold text-studio-text">
            Desa com a plantilla
          </h2>
          <BotoIcona icona={X} label="Tanca" onClick={onTanca} />
        </div>
        <div className="p-10 space-y-4">
          <Fila etiqueta="Nom">
            <CampText label="Nom" valor={nom} onChange={setNom} />
          </Fila>
          <Fila etiqueta="Descripció">
            <CampText label="Descripció" placeholder="Opcional" valor={descripcio} onChange={setDescripcio} />
          </Fila>
          <Fila etiqueta="Ranures">
            <Interruptor label={`Converteix els ${mitjans.length} mitjans en ranures`} actiu={ranures} onChange={setRanures} />
            <span className="font-mono text-[11px] text-studio-text-3">{mitjans.length}</span>
          </Fila>
          <Fila etiqueta="Camps">
            <span className="font-mono text-[11px] text-studio-text-2">{c.edicioCompleta.camps?.length ?? 0}</span>
          </Fila>
        </div>
        <div className="h-40 px-10 flex items-center justify-end gap-6 border-t border-studio-line">
          <BotoText onClick={onTanca}>Cancel·la</BotoText>
          <BotoPrimari onClick={desa} disabled={desant || !nom.trim()}>
            {desant ? "Desant…" : "Desa"}
          </BotoPrimari>
        </div>
      </div>
    </div>
  );
}
