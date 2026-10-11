"use client";

/** E9: targetes de titulars i publicacions a partir de Premsa i Xarxes de Clio. */

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { propsTargetaDe } from "@/lib/altaveu/capes/targeta";
import { NOMS_PLANTILLES_TARGETA, PLANTILLES_TARGETA } from "@/lib/altaveu/cataleg/grafics";
import { dataLlarga, targetaDeElement, type CercaPremsaResponse } from "@/lib/altaveu/grafics/premsa";
import { useEditor } from "../EditorContext";
import { CampText, FOCUS, Segmentat } from "../ui";
import { BotoGaleria, MiniaturaCapa, altaveuFetch, insereixCapa } from "./comuns";

export function CercaPremsa() {
  const c = useEditor();
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  const [quin, setQuin] = useState<"tot" | "premsa" | "xarxes">("tot");
  useEffect(() => {
    const t = setTimeout(() => setDeb(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const r = useQuery({ queryKey: ["altaveu", "premsa", deb, quin], queryFn: () => altaveuFetch<CercaPremsaResponse>(`/api/altaveu/premsa?q=${encodeURIComponent(deb)}&quin=${quin}`), staleTime: 30_000 });
  const sensePermis = r.data && !r.data.premsa && !r.data.xarxes;
  return (
    <div className="pb-10">
      <div className="px-10 py-8 grid grid-cols-4 gap-4">
        {PLANTILLES_TARGETA.map((p) => (
          <BotoGaleria key={p} nom={NOMS_PLANTILLES_TARGETA[p]} disabled={!c.editable} onClick={() => insereixCapa(c, "targeta", propsTargetaDe(p) as unknown as Record<string, unknown>, { nom: NOMS_PLANTILLES_TARGETA[p] })}>
            <MiniaturaCapa capa="targeta" props={{ ...propsTargetaDe(p), entrada: 0 } as unknown as Record<string, unknown>} w={56} h={40} />
          </BotoGaleria>
        ))}
      </div>
      <div className="px-10 pb-6 space-y-6 border-t border-studio-line pt-8">
        <CampText label="Cerca a Premsa i Xarxes" placeholder="Cerca titulars i publicacions" valor={q} onChange={setQ} />
        <Segmentat label="Font" valor={quin} onChange={setQuin} opcions={[{ id: "tot", nom: "Tot" }, { id: "premsa", nom: "Premsa" }, { id: "xarxes", nom: "Xarxes" }]} />
      </div>
      {sensePermis && <p className="px-10 text-[12px] text-studio-text-3">Sense accés a Premsa ni a Xarxes.</p>}
      {r.isLoading && <p className="px-10 text-[12px] text-studio-text-3">Carregant…</p>}
      <ul className="px-10 space-y-1">
        {(r.data?.elements ?? []).map((el) => (
          <li key={`${el.tipus}:${el.id}`}>
            <button
              type="button"
              disabled={!c.editable}
              onClick={() => insereixCapa(c, "targeta", targetaDeElement(el) as unknown as Record<string, unknown>, { nom: el.tipus === "post" ? "Publicació" : "Titular" })}
              className={`w-full py-4 px-6 flex flex-col items-start gap-1 rounded-[4px] hover:bg-studio-4 text-left disabled:opacity-35 ${FOCUS}`}
            >
              <span className="text-[12px] text-studio-text line-clamp-2">{el.titol}</span>
              <span className="text-[11px] text-studio-text-3 truncate max-w-full">{[el.mitja, el.autor, dataLlarga(el.data)].filter(Boolean).join(" · ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
