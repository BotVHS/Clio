"use client";

/**
 * E3: adhesius animats Lottie: la col·lecció inclosa (CC0, obra pròpia) i els
 * actius LOTTIE pujats (reproductor lleuger compartit amb el render).
 */

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Upload } from "lucide-react";
import { COLECCIO_LOTTIE } from "@/lib/altaveu/capes/lottie/coleccio";
import { useEditor } from "../EditorContext";
import { BotoText } from "../ui";
import { BotoGaleria, MiniaturaCapa, insereixCapa, missatge, useActius } from "./comuns";

export function GaleriaAdhesius() {
  const c = useEditor();
  const actius = useActius("LOTTIE");
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [pujant, setPujant] = useState(false);
  const insereix = (origen: "coleccio" | "actiu", ref: string, bucle: boolean, nom: string) => insereixCapa(c, "lottie", { origen, ref, w: 360, h: 360, velocitat: 1, bucle, color: null }, { nom, durada: 3 });

  async function puja(f: File) {
    setPujant(true);
    try {
      const fd = new FormData();
      fd.set("fitxer", f);
      fd.set("tipus", "LOTTIE");
      fd.set("nom", f.name.replace(/\.json$/i, ""));
      if (c.projecte.ambit?.slug) fd.set("espaiSlug", c.projecte.ambit.slug);
      const r = await fetch("/api/altaveu/actius", { method: "POST", body: fd });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error?.message ?? j?.error ?? "No s'ha pogut pujar");
      await qc.invalidateQueries({ queryKey: ["altaveu", "actius", "LOTTIE"] });
      const noSup = (j?.actiu?.dades?.noSuportat as string[] | undefined) ?? [];
      if (noSup.length) c.avisa(`Algunes parts no es reproduiran: ${noSup.join(", ")}`);
    } catch (err) {
      c.avisa(missatge(err), "error");
    } finally {
      setPujant(false);
    }
  }

  return (
    <div className="px-10 py-8">
      <div className="grid grid-cols-3 gap-4">
        {COLECCIO_LOTTIE.map((x) => (
          <BotoGaleria key={x.id} nom={x.nom} title={`${x.nom} · ${x.llicencia} · ${x.autoria}`} disabled={!c.editable} onClick={() => insereix("coleccio", x.id, x.bucle, x.nom)}>
            <MiniaturaCapa capa="lottie" props={{ origen: "coleccio", ref: x.id, w: 360, h: 360, velocitat: 1, bucle: x.bucle, color: null }} t={1.4} w={64} h={64} />
          </BotoGaleria>
        ))}
        {(actius.data ?? []).map((a) => {
          const noSup = (a.dades?.noSuportat as string[] | undefined) ?? [];
          return (
            <BotoGaleria key={a.id} nom={a.nom} title={noSup.length ? `${a.nom} · no es reproduirà: ${noSup.join(", ")}` : [a.nom, a.llicencia, a.autor].filter(Boolean).join(" · ")} disabled={!c.editable} onClick={() => insereix("actiu", a.id, true, a.nom)}>
              <span className="relative">
                <MiniaturaCapa capa="lottie" props={{ origen: "actiu", ref: a.id, w: 360, h: 360, velocitat: 1, bucle: true, color: null }} t={1} w={64} h={64} />
                {noSup.length > 0 && <AlertTriangle size={12} className="absolute right-0 top-0 text-warn" aria-label="Amb parts no compatibles" />}
              </span>
            </BotoGaleria>
          );
        })}
      </div>
      {c.editable && (
        <div className="pt-8">
          <input ref={input} type="file" accept="application/json,.json" className="sr-only" onChange={(ev) => ev.target.files?.[0] && puja(ev.target.files[0])} />
          <BotoText onClick={() => input.current?.click()} disabled={pujant} title="Puja un Lottie (JSON de Bodymovin)">
            <Upload size={12} aria-hidden /> {pujant ? "Pujant…" : "Puja un Lottie"}
          </BotoText>
        </div>
      )}
    </div>
  );
}
