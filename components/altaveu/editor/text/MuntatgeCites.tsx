"use client";

/**
 * A7 · Muntatge de cites: tria frases de les transcripcions dels mitjans del
 * projecte (en l'ordre en què es marquen) i crea una seqüència nova amb els
 * talls i els subtítols.
 */

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { muntaCites, type Cita } from "@/lib/altaveu/accions";
import { frasesDe, normalitzaParaula, paraulesDeSegments } from "@/lib/altaveu/text/paraules";
import { useEditor } from "../EditorContext";
import { formatOrigen } from "../format";
import { BotoPrimari, BotoText, FOCUS } from "../ui";
import { useTranscripcions } from "./transcripcions";
import { CLASSE_CAMP, DialegP1, aLaPrincipal } from "./ui-text";

export function MuntatgeCites({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const { recursos, ed, setSequenciaActiva, avisa } = c;
  const trans = useTranscripcions();
  const [triades, setTriades] = useState<Array<Cita & { text: string }>>([]);
  const [filtre, setFiltre] = useState("");
  const [nom, setNom] = useState("Cites");

  const grups = useMemo(
    () =>
      Object.entries(trans)
        .filter(([id]) => recursos.has(id) && recursos.get(id)!.tipus !== "IMATGE")
        .map(([id, t]) => ({ id, nom: recursos.get(id)?.nom ?? id, frases: frasesDe(paraulesDeSegments(t.segments)) })),
    [trans, recursos],
  );
  const q = normalitzaParaula(filtre.trim());
  const clau = (rid: string, ini: number) => `${rid}:${ini.toFixed(3)}`;
  const ordre = new Map(triades.map((x, i) => [clau(x.recursId, x.inici), i + 1]));

  const alterna = (rid: string, f: { inici: number; fi: number; text: string }) => {
    const k = clau(rid, f.inici);
    setTriades((l) => (l.some((x) => clau(x.recursId, x.inici) === k) ? l.filter((x) => clau(x.recursId, x.inici) !== k) : [...l, { recursId: rid, inici: f.inici, fi: f.fi, text: f.text }]));
  };

  const crea = () => {
    const r = muntaCites(ed.edicio, triades, { nom: nom.trim() || "Cites", transcripcions: trans, tipusDe: (id) => recursos.get(id)?.tipus ?? null });
    if (!r.sequenciaId) {
      avisa("No s'ha pogut crear la seqüència", "error");
      return;
    }
    ed.canvia("Muntatge de cites", () => r.e);
    setSequenciaActiva(r.sequenciaId);
    onTanca();
  };

  return (
    <DialegP1
      titol="Muntatge de cites"
      ample="w-[640px]"
      onTanca={onTanca}
      peu={
        <>
          <input value={nom} onChange={(ev) => setNom(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} aria-label="Nom de la seqüència" className={`w-[180px] mr-auto ${CLASSE_CAMP} ${FOCUS}`} />
          <BotoText onClick={onTanca}>Cancel·la</BotoText>
          <BotoPrimari onClick={crea} disabled={!triades.length || !aLaPrincipal(c)}>
            {triades.length ? `Crea la seqüència (${triades.length})` : "Tria frases"}
          </BotoPrimari>
        </>
      }
    >
      <div className="h-36 px-12 flex items-center border-b border-studio-line">
        <label className="relative flex-1">
          <Search size={12} className="absolute left-6 top-6 text-studio-text-3" aria-hidden />
          <input value={filtre} onChange={(ev) => setFiltre(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Filtra" aria-label="Filtra les frases" className={`w-full pl-20 ${CLASSE_CAMP} ${FOCUS}`} />
        </label>
      </div>
      {!grups.length && <p className="px-12 py-12 text-[12px] text-studio-text-3">Cap mitjà del projecte té transcripció.</p>}
      {grups.map((g) => (
        <section key={g.id} className="px-12 py-8">
          <h3 className="text-[11px] font-medium text-studio-text-2 truncate mb-4">{g.nom}</h3>
          <ul>
            {g.frases
              .filter((f) => !q || normalitzaParaula(f.text).includes(q) || f.text.toLowerCase().includes(filtre.trim().toLowerCase()))
              .slice(0, 400)
              .map((f) => {
                const n = ordre.get(clau(g.id, f.inici));
                return (
                  <li key={f.inici}>
                    <button type="button" onClick={() => alterna(g.id, f)} aria-pressed={!!n} className={`w-full py-3 flex items-start gap-8 text-left rounded-[2px] hover:bg-studio-3 ${FOCUS}`}>
                      <span className={`w-18 shrink-0 pt-2 font-mono text-[10px] text-right ${n ? "text-accent" : "text-studio-mute"}`}>{n ?? "·"}</span>
                      <span className="w-52 shrink-0 pt-2 font-mono text-[10px] text-studio-text-3">{formatOrigen(f.inici)}</span>
                      <span className={`flex-1 text-[12px] leading-[1.5] ${n ? "text-studio-text" : "text-studio-text-2"}`}>{f.text}</span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </DialegP1>
  );
}
