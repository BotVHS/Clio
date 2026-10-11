"use client";

/**
 * G1 · Panell «Comentaris» de l'inspector (sense selecció): fils amb temps (i
 * rang) de la seqüència activa, respostes, resoldre/reobrir, mencions i els
 * comentaris dels revisors externs (G3). Fer clic al temps mou el capçal.
 */

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { SEQUENCIA_PRINCIPAL } from "@/lib/altaveu/edicio";
import type { ComentariResum } from "@/lib/altaveu/api-v3";
import { arbreComentaris } from "@/lib/altaveu/colaboracio/regles";
import { useEditor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import { FOCUS, Segmentat } from "../ui";
import { useComentaris, useComentarisMutacions } from "./api";
import { CampComentari } from "./CampComentari";
import { posaEstatColab, useEstatColab } from "./estat";

type Filtre = "oberts" | "tots";

/** Comentaris de la seqüència activa (els de l'exportació principal, sense seqüència, van a la principal) */
export function comentarisDeSequencia(llista: ComentariResum[], sequencia: string): ComentariResum[] {
  return llista.filter((c) => (c.sequenciaId ?? SEQUENCIA_PRINCIPAL) === sequencia);
}

export function PanellComentaris() {
  const c = useEditor();
  const api = c.dades.mode === "api";
  const q = useComentaris(c.projecte.id, api);
  const mut = useComentarisMutacions(c.projecte.id);
  const t = useTemps(c.rep, 10);
  const { actiu, rangInici } = useEstatColab();
  const [filtre, setFiltre] = useState<Filtre>("oberts");
  const fils = useMemo(() => {
    const arbre = arbreComentaris(comentarisDeSequencia(q.data ?? [], c.sequenciaActiva));
    return filtre === "oberts" ? arbre.filter((f) => !f.resolt) : arbre;
  }, [q.data, c.sequenciaActiva, filtre]);
  const oberts = useMemo(() => comentarisDeSequencia(q.data ?? [], c.sequenciaActiva).filter((x) => !x.pareId && !x.resolt).length, [q.data, c.sequenciaActiva]);

  if (!api) return <p className="p-12 text-[12px] text-studio-text-3">Els comentaris només funcionen amb el projecte desat al servidor.</p>;

  const crea = async (text: string, mencions: string[]) => {
    try {
      await mut.crea.mutateAsync({
        t: rangInici ?? t,
        tFi: rangInici != null ? t : null,
        text,
        mencions,
        sequenciaId: c.sequenciaActiva === SEQUENCIA_PRINCIPAL ? null : c.sequenciaActiva,
      });
      posaEstatColab({ rangInici: null });
      return true;
    } catch (e) {
      c.avisa(e instanceof Error ? e.message : "No s'ha pogut desar el comentari", "error");
      return false;
    }
  };

  return (
    <div className="flex flex-col min-h-0">
      <div className="px-10 py-8 space-y-6 border-b border-studio-line">
        <div className="flex items-center gap-6 text-[11px] text-studio-text-2">
          <span>{rangInici != null ? "Tram" : "Capçal"}</span>
          <span className="font-mono tabular-nums text-studio-text">{rangInici != null ? `${formatTC(Math.min(rangInici, t))}–${formatTC(Math.max(rangInici, t))}` : formatTC(t)}</span>
          <button
            type="button"
            onClick={() => posaEstatColab({ rangInici: rangInici == null ? t : null })}
            title="Marca l'inici d'un tram al capçal; el final és on sigui el capçal en enviar"
            className={`ml-auto h-24 px-6 rounded-[4px] hover:bg-studio-4 ${rangInici != null ? "text-accent" : "text-studio-text-2"} ${FOCUS}`}
          >
            {rangInici != null ? "Treu el tram" : "Tram"}
          </button>
        </div>
        <CampComentari projecteId={c.projecte.id} enabled={api} onEnvia={crea} enviant={mut.crea.isPending} placeholder="Comenta al capçal (@ per mencionar)" />
      </div>
      <div className="h-28 px-10 flex items-center gap-8 border-b border-studio-line">
        <Segmentat
          label="Filtre de comentaris"
          valor={filtre}
          onChange={setFiltre}
          opcions={[
            { id: "oberts", nom: `Oberts ${oberts}` },
            { id: "tots", nom: "Tots" },
          ]}
        />
      </div>
      {q.isLoading ? (
        <p className="p-12 text-[12px] text-studio-text-3">Carregant…</p>
      ) : q.isError ? (
        <p role="alert" className="p-12 text-[12px] text-danger">
          No s&apos;han pogut carregar els comentaris.
        </p>
      ) : !fils.length ? (
        <p className="p-12 text-[12px] text-studio-text-3">{filtre === "oberts" ? "Cap comentari obert." : "Encara no hi ha comentaris."}</p>
      ) : (
        <ol className="divide-y divide-studio-line">
          {fils.map((f) => (
            <Fil key={f.id} fil={f} actiu={actiu === f.id} />
          ))}
        </ol>
      )}
    </div>
  );
}

function Fil({ fil, actiu }: { fil: ComentariResum & { respostes: ComentariResum[] }; actiu: boolean }) {
  const c = useEditor();
  const mut = useComentarisMutacions(c.projecte.id);
  const [responent, setResponent] = useState(false);
  const salta = () => {
    c.rep.seek(fil.t);
    posaEstatColab({ actiu: fil.id });
  };
  const resol = async () => {
    try {
      await mut.actualitza.mutateAsync({ id: fil.id, resolt: !fil.resolt });
    } catch (e) {
      c.avisa(e instanceof Error ? e.message : "No s'ha pogut actualitzar", "error");
    }
  };
  const respon = async (text: string, mencions: string[]) => {
    try {
      await mut.crea.mutateAsync({ t: fil.t, tFi: fil.tFi, text, mencions, pareId: fil.id, sequenciaId: fil.sequenciaId, exportId: fil.exportId });
      setResponent(false);
      return true;
    } catch (e) {
      c.avisa(e instanceof Error ? e.message : "No s'ha pogut respondre", "error");
      return false;
    }
  };
  return (
    <li className={`px-10 py-8 space-y-6 ${actiu ? "bg-studio-2" : ""} ${fil.resolt ? "opacity-60" : ""}`}>
      <Comentari cm={fil} onSalta={salta} />
      {fil.respostes.map((r) => (
        <div key={r.id} className="pl-10 border-l border-studio-line">
          <Comentari cm={r} />
        </div>
      ))}
      {responent ? (
        <CampComentari projecteId={c.projecte.id} enabled autoFocus placeholder="Respon" etiquetaBoto="Respon" onEnvia={respon} enviant={mut.crea.isPending} onCancela={() => setResponent(false)} />
      ) : (
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setResponent(true)} className={`h-24 px-6 rounded-[4px] text-[11px] text-studio-text-2 hover:bg-studio-4 ${FOCUS}`}>
            Respon
          </button>
          <button type="button" onClick={() => void resol()} className={`h-24 px-6 rounded-[4px] text-[11px] text-studio-text-2 hover:bg-studio-4 ${FOCUS}`}>
            {fil.resolt ? "Reobre" : "Resol"}
          </button>
        </div>
      )}
    </li>
  );
}

function Comentari({ cm, onSalta }: { cm: ComentariResum; onSalta?: () => void }) {
  const c = useEditor();
  const mut = useComentarisMutacions(c.projecte.id);
  const [editant, setEditant] = useState(false);
  const meu = useSession().data?.user?.id;
  const nom = cm.autor?.name || (cm.nomExtern ? `${cm.nomExtern} (extern)` : "Algú");
  const esAutor = !!cm.autor && cm.autor.id === meu;
  return (
    <div className="space-y-2">
      <p className="flex items-baseline gap-6 text-[11px] whitespace-nowrap">
        <span className="min-w-0 font-medium text-studio-text truncate" title={nom}>{nom}</span>
        {onSalta && (
          <button type="button" onClick={onSalta} title="Ves a aquest moment" className={`shrink-0 font-mono tabular-nums text-studio-text-3 hover:text-accent ${FOCUS}`}>
            {cm.tFi != null ? `${formatTC(cm.t)}–${formatTC(cm.tFi)}` : formatTC(cm.t)}
          </button>
        )}
        {cm.exportId && <span className="shrink-0 text-studio-text-3">· exportació</span>}
        <span className="ml-auto shrink-0 text-studio-text-3">{new Date(cm.createdAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })}</span>
      </p>
      {editant ? (
        <CampComentari
          projecteId={c.projecte.id}
          enabled
          autoFocus
          etiquetaBoto="Desa"
          placeholder="Edita el comentari"
          onCancela={() => setEditant(false)}
          onEnvia={async (text) => {
            try {
              await mut.actualitza.mutateAsync({ id: cm.id, text });
              setEditant(false);
              return true;
            } catch (e) {
              c.avisa(e instanceof Error ? e.message : "No s'ha pogut desar", "error");
              return false;
            }
          }}
        />
      ) : (
        <p className="text-[12px] text-studio-text-2 whitespace-pre-wrap break-words">{cm.text}</p>
      )}
      {cm.editable && !editant && (
        <div className="flex gap-4">
          {esAutor && (
            <button type="button" onClick={() => setEditant(true)} className={`text-[11px] text-studio-text-3 hover:text-studio-text ${FOCUS}`}>
              Edita
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Vols eliminar aquest comentari i les respostes?")) mut.elimina.mutate(cm.id);
            }}
            className={`text-[11px] text-studio-text-3 hover:text-danger ${FOCUS}`}
          >
            Elimina
          </button>
        </div>
      )}
    </div>
  );
}
