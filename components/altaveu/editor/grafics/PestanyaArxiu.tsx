"use client";

/**
 * E5: pestanya «Arxiu» del panell esquerre: vídeos i fotos de Pexels i Pixabay
 * (API gratuïtes amb clau). Sense clau configurada, la pestanya ho diu i deixa
 * de mostrar-se. En importar, el servidor crea un VideoRecurs ARXIU_EXTERN amb
 * la llicència i l'autoria (atribució) i el prepara com qualsevol mitjà.
 */

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ArxiuExternResponse, ArxiuExternResultat, RecursDetall } from "@/lib/altaveu/api";
import { esperaRecurs } from "../../mitjans/api";
import { useEditor } from "../EditorContext";
import { useOperacions } from "../operacions";
import { BotoText, CampText, FOCUS, Mono, Segmentat } from "../ui";
import { altaveuFetch, missatge } from "./comuns";

type Font = "pexels" | "pixabay";
type Resposta = ArxiuExternResponse & { fonts?: Font[] };

let disponibleArxiu: boolean | null = null;

/** La pestanya es mostra fins que se sap que no hi ha cap clau configurada */
export function arxiuDisponible(): boolean {
  return disponibleArxiu !== false;
}

function durada(s: number | null): string {
  if (!s) return "";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export function PestanyaArxiu() {
  const c = useEditor();
  const ops = useOperacions();
  const estat = useQuery({ queryKey: ["altaveu", "arxiu-extern", "estat"], queryFn: () => altaveuFetch<Resposta>("/api/altaveu/arxiu-extern"), staleTime: 300_000 });
  const fonts = estat.data?.fonts ?? [];
  const [font, setFont] = useState<Font | null>(null);
  const [tipus, setTipus] = useState<"VIDEO" | "IMATGE">("VIDEO");
  const [q, setQ] = useState("");
  const [deb, setDeb] = useState("");
  const [pagina, setPagina] = useState(1);
  const [important, setImportant] = useState<string | null>(null);
  useEffect(() => {
    if (estat.data) disponibleArxiu = estat.data.disponible;
  }, [estat.data]);
  useEffect(() => {
    const t = setTimeout(() => {
      setDeb(q);
      setPagina(1);
    }, 400);
    return () => clearTimeout(t);
  }, [q]);
  const actiu = font ?? fonts[0] ?? null;
  const cerca = useQuery({
    queryKey: ["altaveu", "arxiu-extern", actiu, tipus, deb, pagina],
    queryFn: () => altaveuFetch<Resposta>(`/api/altaveu/arxiu-extern?font=${actiu}&tipus=${tipus}&q=${encodeURIComponent(deb)}&pagina=${pagina}`),
    enabled: !!actiu && deb.trim().length > 1,
    staleTime: 300_000,
    retry: false,
  });

  async function importa(r: ArxiuExternResultat) {
    setImportant(r.idExtern);
    try {
      const { recurs } = await altaveuFetch<{ recurs: RecursDetall }>("/api/altaveu/arxiu-extern", { method: "POST", body: JSON.stringify({ font: r.font, idExtern: r.idExtern, tipus: r.tipus, projecteId: c.projecte.id }) });
      c.afegeixRecurs(recurs);
      c.avisa(`Important · ${r.tipus === "VIDEO" ? "Vídeo" : "Foto"} de ${r.autor}`);
      const llest = await esperaRecurs(recurs.id, { projecteId: c.projecte.id, onCanvi: (x) => c.afegeixRecurs(x) });
      if (llest.estat === "LLEST") ops.insereixRecurs({ recursId: llest.id, tipus: llest.tipus, durada: llest.durada, nom: llest.nom }, null, "musica", true);
      else c.avisa(llest.error ?? "No s'ha pogut preparar", "error");
    } catch (err) {
      c.avisa(missatge(err), "error");
    } finally {
      setImportant(null);
    }
  }

  if (estat.isLoading) return <p className="px-10 py-8 text-[12px] text-studio-text-3">Carregant…</p>;
  if (!estat.data?.disponible)
    return <p className="px-10 py-8 text-[12px] text-studio-text-2">L&apos;arxiu de Pexels i Pixabay no està configurat (PEXELS_API_KEY, PIXABAY_API_KEY).</p>;

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="px-10 py-8 space-y-6 border-b border-studio-line">
        <CampText label="Cerca a l'arxiu" placeholder="Cerca vídeos i fotos" valor={q} onChange={setQ} />
        <div className="flex items-center gap-6 flex-wrap">
          <Segmentat label="Tipus" valor={tipus} onChange={setTipus} opcions={[{ id: "VIDEO", nom: "Vídeos" }, { id: "IMATGE", nom: "Fotos" }]} />
          {fonts.length > 1 && <Segmentat label="Arxiu" valor={actiu ?? "pexels"} onChange={(f) => setFont(f)} opcions={fonts.map((f) => ({ id: f, nom: f === "pexels" ? "Pexels" : "Pixabay" }))} />}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {cerca.isError && <p className="px-10 py-8 text-[12px] text-danger">{missatge(cerca.error)}</p>}
        {cerca.isFetching && <p className="px-10 py-8 text-[12px] text-studio-text-3">Cercant…</p>}
        <ul className="p-10 grid grid-cols-2 gap-6">
          {(cerca.data?.resultats ?? []).map((r) => (
            <li key={`${r.font}:${r.idExtern}`}>
              <button
                type="button"
                disabled={!c.editable || important !== null}
                onClick={() => importa(r)}
                title={`${r.tipus === "VIDEO" ? "Vídeo" : "Foto"} de ${r.autor} · ${r.font === "pexels" ? "Pexels" : "Pixabay"}`}
                className={`group w-full text-left rounded-[4px] disabled:opacity-50 ${FOCUS}`}
              >
                <span className="relative block aspect-video bg-studio-0 rounded-[2px] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {r.miniatura && <img src={r.miniatura} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:opacity-90" />}
                  {r.durada ? <Mono className="absolute right-2 bottom-2 px-2 text-[10px] bg-black/70 text-white rounded-[2px]">{durada(r.durada)}</Mono> : null}
                  {important === r.idExtern && <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-[11px] text-white">Important…</span>}
                </span>
                <span className="block mt-2 text-[11px] text-studio-text-3 truncate">{r.autor}</span>
              </button>
            </li>
          ))}
        </ul>
        {cerca.data?.seguent && (
          <div className="px-10 pb-10">
            <BotoText onClick={() => setPagina((p) => p + 1)}>Més resultats</BotoText>
          </div>
        )}
        {cerca.data && (
          <p className="px-10 pb-10 text-[11px] text-studio-text-3">
            {actiu === "pixabay" ? (
              <a href="https://pixabay.com/" target="_blank" rel="noreferrer" className="hover:text-studio-text">
                Pixabay
              </a>
            ) : (
              <a href="https://www.pexels.com/" target="_blank" rel="noreferrer" className="hover:text-studio-text">
                Pexels
              </a>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
