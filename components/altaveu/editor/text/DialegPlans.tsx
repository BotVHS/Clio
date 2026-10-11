"use client";

/**
 * C12 · Canvis de pla: torna a detectar-los al servidor (ffmpeg, CPU) amb una
 * sensibilitat, i posa'n marcadors o talla-hi el clip.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { divideixPerPlans, marcadorsDePlans, treuMarcadorsPlans } from "@/lib/altaveu/accions";
import { pistaPrincipal, trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { BotoPrimari, BotoText, Fila, Lliscador } from "../ui";
import { DialegP1 } from "./ui-text";

type ClipVideo = Extract<Clip, { tipus: "video" }>;

export function DialegPlans({ onTanca, props }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const { e, ed, recursos, projecte, dades, avisa, editable } = useEditor();
  const clipId = typeof props?.clipId === "string" ? props.clipId : null;
  const clips = useMemo((): ClipVideo[] => {
    const un = clipId ? trobaClip(e, clipId)?.clip : null;
    const llista = un ? [un] : ((pistaPrincipal(e)?.clips ?? []) as Clip[]);
    return llista.filter((c): c is ClipVideo => c.tipus === "video" && !!c.recursId);
  }, [e, clipId]);
  const ids = useMemo(() => Array.from(new Set(clips.map((c) => c.recursId!))), [clips]);
  const [plans, setPlans] = useState<Record<string, number[]>>(() => Object.fromEntries(ids.map((id) => [id, recursos.get(id)?.plans ?? []])));
  const [sensibilitat, setSensibilitat] = useState(0.5);
  const [enCurs, setEnCurs] = useState(false);
  const viu = useRef(true);
  useEffect(() => () => void (viu.current = false), []);

  const dins = clips.reduce((s, c) => s + (plans[c.recursId!] ?? []).filter((t) => t > c.entrada + 0.2 && t < c.sortida - 0.2).length, 0);

  const detecta = async () => {
    setEnCurs(true);
    try {
      for (const id of ids) {
        const base = `/api/altaveu/recursos/${encodeURIComponent(id)}/plans?projecte=${encodeURIComponent(projecte.id)}`;
        const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sensibilitat }) });
        if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Error ${r.status}`);
        for (let i = 0; i < 900 && viu.current; i++) {
          await new Promise((res) => setTimeout(res, 2000));
          const d = (await fetch(base).then((x) => x.json()).catch(() => null)) as { plans?: number[]; enCurs?: boolean } | null;
          if (d && !d.enCurs) {
            setPlans((p) => ({ ...p, [id]: d.plans ?? [] }));
            break;
          }
        }
      }
    } catch (err) {
      avisa((err as Error).message || "No s'han pogut detectar", "error");
    } finally {
      if (viu.current) setEnCurs(false);
    }
  };

  const talla = () => {
    ed.canvia("Talla als canvis de pla", (x) => {
      let y = x;
      for (const c of clips) y = divideixPerPlans(y, c.id, plans[c.recursId!] ?? []).e;
      return y;
    });
    onTanca();
  };

  return (
    <DialegP1
      titol="Canvis de pla"
      onTanca={onTanca}
      peu={
        <>
          <BotoText onClick={() => ed.canvia("Treu els marcadors de pla", (x) => treuMarcadorsPlans(x))} disabled={!editable || !e.marcadors.some((m) => m.tipus === "pla")} className="mr-auto">
            Treu marcadors
          </BotoText>
          <BotoText onClick={() => ed.canvia("Marcadors de pla", (x) => marcadorsDePlans(x, plans, clips.map((c) => c.id)))} disabled={!editable || !dins}>
            Marcadors
          </BotoText>
          <BotoPrimari onClick={talla} disabled={!editable || !dins}>
            Talla ({dins})
          </BotoPrimari>
        </>
      }
    >
      <div className="px-12 py-8">
        <Fila etiqueta="Sensibilitat">
          <Lliscador label="Sensibilitat" valor={sensibilitat} min={0} max={1} pas={0.05} decimals={0} format={(v) => `${Math.round(v * 100)}`} unitat="%" onChange={setSensibilitat} />
        </Fila>
        <div className="flex items-center gap-8 pt-6">
          <span className="flex-1 font-mono text-[11px] text-studio-text-3">
            {clips.length} clips · {dins} canvis
          </span>
          <BotoText onClick={() => void detecta()} disabled={enCurs || !ids.length || dades.mode === "mock" || !editable}>
            {enCurs ? "Detectant…" : "Torna a detectar"}
          </BotoText>
        </div>
      </div>
    </DialegP1>
  );
}
