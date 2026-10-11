"use client";

/**
 * A6 · Pestanya «Cerca»: cerca per paraula dita a tots els mitjans
 * accessibles amb transcripció (del mateix àmbit que el projecte) i insereix
 * la frase trobada al capçal de la pista principal.
 */

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { clipDeRecurs, insereixClip } from "@/lib/altaveu/accions";
import type { CercaParaulaResponse, CercaParaulaResultat, RecursDetall } from "@/lib/altaveu/api";
import { pistaPrincipal } from "@/lib/altaveu/edicio";
import { cercaEnSegments } from "@/lib/altaveu/text/cerca";
import { useEditor } from "../EditorContext";
import { formatOrigen } from "../format";
import { BotoText, FOCUS } from "../ui";
import { registraTranscripcio, useTranscripcions } from "./transcripcions";
import { CLASSE_CAMP } from "./ui-text";

const MARGE = 0.2;

export function CercaParaula() {
  const c = useEditor();
  const { projecte, dades, recursos, editable, ed, rep, selecciona, afegeixRecurs, avisa } = c;
  const trans = useTranscripcions();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<CercaParaulaResponse | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const transRef = useRef(trans);
  transRef.current = trans;

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const consulta = q.trim();
    if (consulta.length < 2) {
      setRes(null);
      return;
    }
    timer.current = window.setTimeout(async () => {
      setCarregant(true);
      setError(null);
      try {
        if (dades.mode === "mock") {
          // Sense API: només als mitjans del projecte
          const resultats: CercaParaulaResultat[] = [];
          for (const [id, t] of Object.entries(transRef.current)) for (const x of cercaEnSegments(t.segments, consulta)) resultats.push({ recursId: id, recursTitol: recursos.get(id)?.nom ?? id, inici: x.inici, fi: x.fi, context: x.context, parlant: x.parlant });
          setRes({ resultats, total: resultats.length });
        } else {
          const r = await fetch(`/api/altaveu/cerca-paraula?q=${encodeURIComponent(consulta)}&projecte=${encodeURIComponent(projecte.id)}`);
          const d = (await r.json().catch(() => null)) as (CercaParaulaResponse & { error?: string }) | null;
          if (!r.ok || !d) throw new Error(d?.error ?? `Error ${r.status}`);
          setRes(d);
        }
      } catch (err) {
        setError((err as Error).message || "Error de cerca");
      } finally {
        setCarregant(false);
      }
    }, 350);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [q, dades.mode, projecte.id, recursos]);

  const insereix = async (x: CercaParaulaResultat) => {
    try {
      let r: RecursDetall | undefined = recursos.get(x.recursId);
      if (!r) {
        r = await dades.recurs(x.recursId, projecte.id);
        afegeixRecurs(r);
        if (r.urls.transcripcio) {
          const t = await fetch(r.urls.transcripcio).then((y) => (y.ok ? (y.json() as Promise<{ segments: never[] }>) : null)).catch(() => null);
          if (t?.segments) registraTranscripcio(r.id, t.segments);
        }
      }
      const rr = r;
      const nou = clipDeRecurs({ id: rr.id, tipus: rr.tipus, durada: rr.durada, origenInici: rr.origenInici, origenFi: rr.origenFi, fitxerOffset: rr.fitxerOffset, nom: rr.nom }, { principal: true, entrada: x.inici - MARGE, sortida: x.fi + MARGE, nom: x.context.replace(/\*\*/g, "").slice(0, 60) });
      ed.canvia("Insereix la frase", (e) => insereixClip(e, nou, { pistaId: nou.tipus === "audio" ? null : pistaPrincipal(e)?.id ?? null, t: rep.t }));
      selecciona([nou.id]);
    } catch (err) {
      avisa((err as Error).message || "No s'ha pogut inserir", "error");
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="h-28 px-10 flex items-center gap-6 border-b border-studio-line shrink-0">
        <label className="relative flex-1">
          <Search size={12} className="absolute left-6 top-6 text-studio-text-3" aria-hidden />
          <input value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Paraula o expressió" aria-label="Cerca per paraula dita" className={`w-full pl-20 ${CLASSE_CAMP} ${FOCUS}`} />
        </label>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {carregant && <p className="px-10 py-8 text-[12px] text-studio-text-3">Cercant…</p>}
        {error && <p className="px-10 py-8 text-[12px] text-danger">{error}</p>}
        {res && !carregant && (
          <>
            <p className="px-10 pt-8 font-mono text-[11px] text-studio-text-3">{res.total === res.resultats.length ? res.total : `${res.resultats.length} de ${res.total}`}</p>
            <ul className="py-4">
              {res.resultats.map((x, i) => (
                <li key={`${x.recursId}-${x.inici}-${i}`} className="group px-10 py-6 hover:bg-studio-3">
                  <div className="flex items-center gap-6">
                    <span className="flex-1 min-w-0 text-[11px] text-studio-text-2 truncate" title={x.recursTitol}>
                      {x.recursTitol}
                    </span>
                    <span className="font-mono text-[10px] text-studio-text-3">{formatOrigen(x.inici)}</span>
                    {editable && (
                      <BotoText onClick={() => void insereix(x)} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
                        Insereix
                      </BotoText>
                    )}
                  </div>
                  <p className="text-[12px] leading-[1.5] text-studio-text">{ressalta(x.context)}</p>
                </li>
              ))}
            </ul>
            {!res.resultats.length && <p className="px-10 py-4 text-[12px] text-studio-text-3">Cap resultat.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function ressalta(t: string): React.ReactNode {
  return t.split(/(\*\*[^*]+\*\*)/).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? (
      <mark key={i} className="bg-transparent text-accent font-medium">
        {p.slice(2, -2)}
      </mark>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}
