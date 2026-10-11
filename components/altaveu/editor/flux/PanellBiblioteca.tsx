"use client";

/**
 * Altaveu v3 (P6) — panell de l'inspector «Biblioteca»: paràmetres de la
 * transició seleccionada si és de la biblioteca (`bib:*`; els de l'efecte ja
 * surten al panell d'efectes perquè són ParamDef), autoria, llicència,
 * fotosensibilitat i cost, i «Restableix».
 */

import { AlertTriangle } from "lucide-react";
import { defTransicio, type ParamDef } from "@/lib/altaveu/cataleg";
import { entradaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { valorParam } from "@/lib/altaveu/biblioteca/glsl";
import { creditEntrada } from "@/lib/altaveu/biblioteca/llicencies";
import type { Clip, Edicio, ValorParam } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import type { SeleccioInspector } from "../registre/tipus";
import { BotoText, CampColor, CampNumeric, Fila, Interruptor, Seccio } from "../ui";

function ControlParam({ p, valor, onChange, disabled }: { p: ParamDef; valor: ValorParam; onChange: (v: ValorParam) => void; disabled?: boolean }) {
  if (p.tipus === "numero")
    return <CampNumeric label={p.nom} valor={Number(valor)} min={p.min ?? 0} max={p.max ?? 1} pas={p.pas ?? 0.01} decimals={p.pas && p.pas >= 1 ? 0 : 2} unitat={p.unitat} disabled={disabled} onChange={(v) => onChange(v)} />;
  if (p.tipus === "booleà") return <Interruptor actiu={!!valor} onChange={(v) => onChange(v)} label={p.nom} disabled={disabled} />;
  if (p.tipus === "color") return <CampColor valor={String(valor)} onChange={(v) => onChange(v)} label={p.nom} />;
  return <span className="text-[11px] text-studio-text-3">{String(valor)}</span>;
}

function Credits({ refs }: { refs: string[] }) {
  const es = refs.map((r) => entradaBiblioteca(r)).filter((x): x is NonNullable<typeof x> => !!x);
  if (!es.length) return null;
  return (
    <Seccio titol="Autoria i llicència">
      <ul className="py-4 space-y-4 text-[11px] leading-[15px] text-studio-text-2">
        {es.map((e) => (
          <li key={e.id}>
            {creditEntrada(e)}
            {e.fotosensibilitat.risc !== "cap" && (
              <span className={`mt-2 flex items-center gap-4 ${e.fotosensibilitat.risc === "alt" ? "text-danger" : "text-warn"}`}>
                <AlertTriangle size={11} aria-hidden /> {e.fotosensibilitat.risc === "alt" ? "Risc alt de flaixos" : "Pot tenir algun flaix"}
                {e.fotosensibilitat.motiu ? `: ${e.fotosensibilitat.motiu}` : ""}
              </span>
            )}
            {(e.cost ?? 1) >= 3 && <span className="block mt-2 text-studio-text-3">Render més lent (renderitzador GL per CPU).</span>}
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

export function PanellBiblioteca({ sel }: { sel: SeleccioInspector }) {
  const { e, ed, editable } = useEditor();
  if (sel.transicio) {
    const tr = e.transicions.find((t) => t.id === sel.transicio);
    const def = tr ? defTransicio(tr.tipus) : undefined;
    if (!tr || !def) return null;
    const params = def.params ?? [];
    const canvia = (id: string, v: ValorParam) =>
      ed.canvia("Paràmetre de la transició", (x: Edicio) => ({ ...x, transicions: x.transicions.map((t) => (t.id === tr.id ? { ...t, params: { ...(t.params ?? {}), [id]: v } } : t)) }), `trp:${tr.id}:${id}`);
    return (
      <>
        {params.length > 0 && (
          <Seccio titol="Paràmetres" accio={editable ? <BotoText onClick={() => ed.canvia("Restableix la transició", (x: Edicio) => ({ ...x, transicions: x.transicions.map((t) => (t.id === tr.id ? { ...t, params: undefined } : t)) }))}>Restableix</BotoText> : undefined}>
            {params.map((p) => {
              const v = valorParam(p, tr.params?.[p.id]);
              return (
                <Fila key={p.id} etiqueta={p.nom} modificat={tr.params?.[p.id] !== undefined && tr.params[p.id] !== p.defecte} onRestableix={() => canvia(p.id, p.defecte)}>
                  <ControlParam p={p} valor={v} disabled={!editable} onChange={(nv) => canvia(p.id, nv)} />
                </Fila>
              );
            })}
          </Seccio>
        )}
        <Credits refs={[tr.tipus]} />
      </>
    );
  }
  const clip = sel.clip as Clip | null;
  if (clip && "efectes" in clip && Array.isArray(clip.efectes)) return <Credits refs={clip.efectes.map((x) => x.efecte)} />;
  return null;
}

/** El panell surt amb una transició de la biblioteca seleccionada o un clip amb efectes de la biblioteca */
export function panellBibliotecaDisponible(s: SeleccioInspector): boolean {
  if (s.transicio) return !!entradaBiblioteca(s.e.transicions.find((t) => t.id === s.transicio)?.tipus ?? "");
  const c = s.clip as Clip | null;
  return !!c && "efectes" in c && Array.isArray(c.efectes) && c.efectes.some((x) => !!entradaBiblioteca(x.efecte));
}
