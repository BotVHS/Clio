"use client";

/**
 * D2 — cadena d'efectes d'àudio d'un clip, d'una pista o d'un bus: afegeix,
 * activa/desactiva, treu i edita (l'EQ paramètric amb l'editor gràfic).
 */

import { useState } from "react";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { actualitzaEfecteAudio, afegeixEfecteAudio, efectesCanal, eliminaEfecteAudio, type CanalAudio } from "@/lib/altaveu/accions";
import { EFECTE_IDS, EFECTES, defEfecte } from "@/lib/altaveu/cataleg";
import type { EfecteAplicat, ValorParam } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { BotoIcona, Fila, ItemMenu, Lliscador, Menu, Seleccio } from "../ui";
import { EqGrafic } from "./EqGrafic";

/** Efectes d'àudio que es poden afegir (fase mvp) */
export const EFECTES_AUDIO_DISPONIBLES = EFECTE_IDS.filter((id) => EFECTES[id].fase === "mvp" && EFECTES[id].categoria === "audio");

export function MenuAfegeixEfecteAudio({ canal, inicial }: { canal: CanalAudio; inicial?: string[] }) {
  const { ed, avisa, editable } = useEditor();
  const [obert, setObert] = useState(false);
  if (!editable) return null;
  const llista = inicial ?? EFECTES_AUDIO_DISPONIBLES;
  return (
    <div className="relative">
      <BotoIcona icona={Plus} label="Afegeix un efecte d'àudio" aria-haspopup="menu" aria-expanded={obert} onClick={() => setObert((o) => !o)} />
      {obert && (
        <Menu onTanca={() => setObert(false)} className="right-0 top-[26px] max-h-[320px] overflow-y-auto" label="Efectes d'àudio">
          {llista.map((id) => (
            <ItemMenu
              key={id}
              onClick={() => {
                let ok = false;
                ed.canvia("Afegeix un efecte d'àudio", (x) => {
                  const r = afegeixEfecteAudio(x, canal, id);
                  ok = !!r.id;
                  return r.e;
                });
                if (!ok) avisa("No s'hi pot afegir l'efecte", "error");
                setObert(false);
              }}
            >
              {EFECTES[id as keyof typeof EFECTES].nom}
            </ItemMenu>
          ))}
        </Menu>
      )}
    </div>
  );
}

function ParamsEfecte({ canal, ef }: { canal: CanalAudio; ef: EfecteAplicat }) {
  const { ed, editable } = useEditor();
  const def = defEfecte(ef.efecte);
  if (!def) return null;
  const canvia = (p: Record<string, ValorParam>, clau?: string) => ed.canvia(def.nom, (x) => actualitzaEfecteAudio(x, canal, ef.id, { params: p }), clau ? `${canal.id}:${ef.id}:${clau}` : undefined);
  if (ef.efecte === "eq-parametric") return <EqGrafic params={{ ...Object.fromEntries(def.params.map((p) => [p.id, p.defecte])), ...ef.params }} disabled={!editable} onChange={(p) => canvia(p, "eq")} onFinal={() => ed.tancaGrup()} />;
  return (
    <>
      {def.params.map((p) => {
        const v = ef.params[p.id] ?? p.defecte;
        if (p.tipus === "numero")
          return (
            <Fila key={p.id} etiqueta={p.nom} modificat={v !== p.defecte} onRestableix={() => canvia({ [p.id]: p.defecte })}>
              <Lliscador label={p.nom} valor={Number(v)} min={p.min!} max={p.max!} pas={p.pas ?? 0.01} decimals={(p.pas ?? 0.01) >= 1 ? 0 : 2} unitat={p.unitat} onChange={(nv) => canvia({ [p.id]: nv }, p.id)} onFinal={() => ed.tancaGrup()} />
            </Fila>
          );
        if (p.tipus === "opcio")
          return (
            <Fila key={p.id} etiqueta={p.nom}>
              <Seleccio label={p.nom} valor={String(v)} opcions={p.opcions ?? []} onChange={(nv) => canvia({ [p.id]: nv })} />
            </Fila>
          );
        return null;
      })}
    </>
  );
}

export function CadenaEfectes({ canal, buit = "Cap efecte." }: { canal: CanalAudio; buit?: string }) {
  const { e, ed, editable } = useEditor();
  const efs = efectesCanal(e, canal);
  if (!efs.length) return <p className="text-[11px] text-studio-text-3 py-4">{buit}</p>;
  return (
    <div className="-mx-10">
      {efs.map((ef) => {
        const def = defEfecte(ef.efecte);
        if (!def) return null;
        return (
          <div key={ef.id} className="border-b border-studio-line last:border-b-0">
            <div className="h-28 px-10 flex items-center gap-2">
              <span className={`flex-1 truncate text-[12px] ${ef.actiu ? "text-studio-text" : "text-studio-text-3 line-through"}`}>{def.nom}</span>
              {def.nomesRender && (
                <span className="text-[10px] text-studio-text-3" title="A la previsualització se'n sent una aproximació; s'aplica a l'exportació">
                  exportació
                </span>
              )}
              {editable && (
                <>
                  <BotoIcona icona={ef.actiu ? Eye : EyeOff} label={ef.actiu ? "Desactiva" : "Activa"} onClick={() => ed.canvia("Efecte d'àudio", (x) => actualitzaEfecteAudio(x, canal, ef.id, { actiu: !ef.actiu }))} />
                  <BotoIcona icona={Trash2} label="Treu l'efecte" onClick={() => ed.canvia("Treu l'efecte d'àudio", (x) => eliminaEfecteAudio(x, canal, ef.id))} />
                </>
              )}
            </div>
            {ef.actiu && (
              <div className="px-10 pb-6">
                <ParamsEfecte canal={canal} ef={ef} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
