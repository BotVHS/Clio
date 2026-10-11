"use client";

/**
 * E4/E12: formulari dels CAMPS d'una plantilla (sense selecció): cada camp
 * omple els seus clips de destí a l'instant (expansor «camps») i «Aplica als
 * clips» ho escriu de manera permanent. També les ranures (mitjans per omplir).
 */

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { aplicaCampsAClips, desaCampPlantilla, eliminaCampPlantilla, ompleRanura, posaValorCamp } from "@/lib/altaveu/accions/grafics";
import type { CampPlantilla, Clip } from "@/lib/altaveu/edicio";
import { valorCamp } from "@/lib/altaveu/expansors/camps";
import { EXT_PLANTILLA, EXT_VALORS_CAMPS } from "@/lib/altaveu/extensions/p5";
import { useEditor } from "../EditorContext";
import { BotoIcona, BotoText, CampColor, CampNumeric, CampText, Fila, Seccio, Seleccio } from "../ui";

function CampFormulari({ camp }: { camp: CampPlantilla }) {
  const { e, ed, recursos } = useEditor();
  const v = valorCamp(e, camp);
  const modificat = (e.ext?.[EXT_VALORS_CAMPS] as Record<string, unknown> | undefined)?.[camp.id] !== undefined;
  const posa = (valor: string | number | null, clau?: string) => ed.canvia(`Camp «${camp.nom}»`, (x) => posaValorCamp(x, camp.id, valor), clau ? `camp:${camp.id}` : undefined);
  const [nom, setNom] = useState(camp.nom);
  const [editant, setEditant] = useState(false);
  const mitjans = Array.from(recursos.values()).filter((r) => (camp.tipus === "imatge" ? r.tipus === "IMATGE" : r.tipus === "VIDEO"));
  const etiqueta = editant ? (
    <input
      autoFocus
      value={nom}
      aria-label="Nom del camp"
      onChange={(ev) => setNom(ev.target.value)}
      onKeyDown={(ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
        if (ev.key === "Escape") {
          setNom(camp.nom);
          setEditant(false);
        }
      }}
      onBlur={() => {
        setEditant(false);
        if (nom.trim() && nom.trim() !== camp.nom) ed.canvia("Reanomena el camp", (x) => desaCampPlantilla(x, { ...camp, nom: nom.trim().slice(0, 60) }));
      }}
      className="w-full h-20 px-2 text-[11px] bg-studio-3 text-studio-text border border-studio-line-strong rounded-[2px]"
    />
  ) : (
    <span onDoubleClick={() => setEditant(true)} title="Doble clic per reanomenar">
      {camp.nom}
    </span>
  );
  return (
    <Fila etiqueta={etiqueta} modificat={modificat} onRestableix={() => posa(null)}>
      {camp.tipus === "numero" ? (
        <CampNumeric label={camp.nom} valor={typeof v === "number" ? v : Number(v) || 0} pas={1} decimals={2} onChange={(n) => posa(n, "n")} onFinal={() => ed.tancaGrup()} />
      ) : camp.tipus === "color" ? (
        <CampColor label={camp.nom} valor={typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#FFFFFF"} onChange={(c) => posa(c, "c")} />
      ) : camp.tipus === "imatge" || camp.tipus === "video" ? (
        <Seleccio label={camp.nom} valor={typeof v === "string" ? v : ""} opcions={[{ id: "", nom: "Cap" }, ...mitjans.map((r) => ({ id: r.id, nom: r.nom }))]} onChange={(id) => posa(id || null)} />
      ) : (
        <CampText label={camp.nom} valor={typeof v === "string" ? v : v == null ? "" : String(v)} onChange={(t) => posa(t, "t")} multilinia={String(v ?? "").length > 40} />
      )}
      <BotoIcona icona={Trash2} label={`Elimina el camp «${camp.nom}»`} onClick={() => ed.canvia("Elimina el camp", (x) => eliminaCampPlantilla(x, camp.id))} />
    </Fila>
  );
}

function Ranures() {
  const { e, ed, recursos } = useEditor();
  const ranures = useMemo(() => {
    const m = new Map<string, { nom: string; tipus: Clip["tipus"]; plena: boolean }>();
    for (const p of e.pistes)
      for (const c of p.clips as Clip[]) {
        if (!c.ranura) continue;
        const plena = "recursId" in c && !!c.recursId;
        const x = m.get(c.ranura);
        m.set(c.ranura, { nom: c.nom || c.ranura, tipus: c.tipus, plena: (x?.plena ?? true) && plena });
      }
    return Array.from(m.entries());
  }, [e]);
  if (!ranures.length) return null;
  return (
    <Seccio titol="Ranures">
      {ranures.map(([id, r]) => {
        const opcions = Array.from(recursos.values()).filter((x) => x.estat === "LLEST" && (r.tipus === "imatge" ? x.tipus === "IMATGE" : x.tipus === "VIDEO"));
        return (
          <Fila key={id} etiqueta={r.nom}>
            <Seleccio
              label={`Omple la ranura ${r.nom}`}
              valor=""
              opcions={[{ id: "", nom: r.plena ? "Plena" : "Buida" }, ...opcions.map((x) => ({ id: x.id, nom: x.nom }))]}
              onChange={(rid) => {
                const rec = recursos.get(rid);
                if (rec) ed.canvia(`Omple «${r.nom}»`, (x) => ompleRanura(x, id, { id: rec.id, durada: rec.durada, origenInici: rec.origenInici }));
              }}
            />
          </Fila>
        );
      })}
    </Seccio>
  );
}

export function PanellCamps() {
  const { e, ed, editable } = useEditor();
  const camps = e.camps ?? [];
  const plantilla = e.ext?.[EXT_PLANTILLA] as { nom?: string } | undefined;
  return (
    <>
      <Seccio titol={plantilla?.nom ? `Camps · ${plantilla.nom}` : "Camps"}>
        {camps.length ? camps.map((c) => <CampFormulari key={c.id} camp={c} />) : <p className="text-[12px] text-studio-text-3 py-4">Cap camp. Converteix un text o un gràfic en camp des del seu inspector.</p>}
        {camps.length > 0 && editable && (
          <div className="pt-4">
            <BotoText onClick={() => ed.canvia("Aplica els camps als clips", (x) => aplicaCampsAClips(x))} title="Escriu els valors als clips (es poden tornar a editar)">
              Aplica als clips
            </BotoText>
          </div>
        )}
      </Seccio>
      <Ranures />
    </>
  );
}
