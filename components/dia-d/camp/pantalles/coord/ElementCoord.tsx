"use client";

/**
 * Detall d'un element de la safata per al coordinador: dades, temps fins a l'escalada, fil
 * amb l'interventor (resposta o nota interna), «Marca com en camí» amb hora d'arribada i
 * totes les accions de triatge.
 */

import { useCallback, useEffect, useState } from "react";
import { Hand, MoreHorizontal, Navigation } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type ElementCua, type ElementDetallResposta, type KindElement } from "@/lib/diad-contracte";
import { estatObert } from "@/lib/diad-core";
import { tipusIncidencia, ACCIONS } from "@/lib/diad-incidencies";
import { api, ErrorApi, missatgeError } from "../../api";
import { useCua } from "../../ContextCamp";
import { PillEstatElement, PillGravetat, useRellotge } from "../../comuns";
import { FilMissatges } from "../../FilMissatges";
import { fa, hora, nouClientId } from "../../format";
import { BotoCamp, CapcaleraPantalla, Esquelet, EstatError, Etiqueta, Targeta, useAvisos } from "../../ui";
import { FullAccions, useAccioCoord } from "./accions";
import { TempsSla, titolElement } from "./comuns";

const ETA = [5, 10, 15, 30];

export function ElementCoord({ kind, id }: { kind: KindElement; id: string }) {
  const ara = useRellotge(30_000);
  const { encua } = useCua();
  const { avisa } = useAvisos();
  const [dades, setDades] = useState<ElementDetallResposta | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [accions, setAccions] = useState(false);
  const [eta, setEta] = useState<number | null>(null);

  const carrega = useCallback(async () => {
    try {
      setDades(await api<ElementDetallResposta>(kind === "INCIDENCIA" ? DIAD_RUTES.public.incidencia(id) : DIAD_RUTES.public.sollicitud(id)));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e : new ErrorApi("Error", 0, "XARXA"));
    }
  }, [kind, id]);

  useEffect(() => {
    void carrega();
    const t = setInterval(() => document.visibilityState === "visible" && void carrega(), 10_000);
    return () => clearInterval(t);
  }, [carrega]);

  const actualitza = useCallback((el: ElementCua) => setDades((d) => (d ? { ...d, element: el } : d)), []);
  const { executa, enCurs } = useAccioCoord(actualitza);

  if (!dades) {
    if (error) return (
      <>
        <CapcaleraPantalla titol="Element" enrere="/coord" />
        <EstatError text={missatgeError(error)} onReintenta={() => void carrega()} />
      </>
    );
    return <Esquelet className="h-[300px]" />;
  }

  const el = dades.element;
  const obert = estatObert(el.estat);
  const tipusInc = el.kind === "INCIDENCIA" ? tipusIncidencia(el.codi) : null;
  const tipus = el.kind === "INCIDENCIA" ? "incidencia" : "sollicitud";

  const enCami = async () => {
    const ok = el.estat === "EN_CURS" ? true : await executa(el, { accio: "estat", estat: "EN_CURS" });
    if (!ok) return;
    const text = eta ? `En camí. Arribo en uns ${eta} minuts.` : "En camí.";
    void encua({ id: nouClientId("msg"), tipus: "missatge", etiqueta: "Missatge", metode: "POST", url: DIAD_RUTES.public.fil(tipus, el.id), cos: { text, clientId: nouClientId("m") }, ref: { filId: el.id, text, intern: "" } });
    avisa("L'interventor sabrà que vas cap allà", { to: "ok" });
  };

  return (
    <>
      <CapcaleraPantalla
        titol={titolElement(el)}
        subtitol={[el.colegiNom, el.mesaCodi].filter(Boolean).join(" · ")}
        enrere="/coord"
        accions={
          <button type="button" onClick={() => setAccions(true)} aria-label="Accions" className="flex h-[44px] w-[44px] items-center justify-center rounded-small border-2 border-border">
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        }
      />
      <div className="flex flex-col gap-16">
        <Targeta>
          <div className="flex flex-wrap items-center gap-6">
            {el.kind === "INCIDENCIA" ? <PillGravetat g={el.gravetat} /> : <span className="text-[13px] font-semibold text-text-secondary">Prioritat {DIAD_ETIQUETES.prioritat[el.prioritat].toLowerCase()}</span>}
            <PillEstatElement el={el} />
          </div>
          <p className="mt-8 text-[14px] text-text-primary">
            {el.kind === "INCIDENCIA" ? "Registrada" : "Demanada"} per <strong>{el.creadaPer?.nom ?? "coordinació"}</strong> a les {hora(el.ocorregudaAt ?? el.createdAt)} ({fa(el.createdAt, ara)})
          </p>
          <p className="mt-2 text-[14px] text-text-secondary">
            Nivell: {DIAD_ETIQUETES.nivell[el.nivellActual]}
            {el.assignadaA ? ` · Porta-ho ${el.assignadaA.nom}` : " · Sense assignar"}
          </p>
          <div className="mt-6">
            <TempsSla el={el} ara={ara} />
          </div>
          {el.descripcio && <p className="mt-10 whitespace-pre-line rounded-small bg-background p-10 text-[15px] text-text-primary">{el.descripcio}</p>}
          {el.kind === "INCIDENCIA" && (
            <p className="mt-8 text-[13px] text-text-secondary">
              {[el.protestaFormulada && "Protesta formulada", el.consignadaActa && "Consta a l'acta", el.reclamacioJE && "Reclamació a la JE", el.fitxers ? `${el.fitxers} ${el.fitxers === 1 ? "foto" : "fotos"}` : null].filter(Boolean).join(" · ") || "Sense marques ni fotos"}
            </p>
          )}
          {el.resolucio && <p className="mt-8 rounded-small bg-emerald-50 p-10 text-[14px] text-emerald-900">{el.resolucio}</p>}
          {dades.escalades.length > 0 && (
            <ul className="mt-10 border-t border-border pt-8 text-[13px] text-text-secondary">
              {dades.escalades.map((e) => (
                <li key={e.at}>
                  {hora(e.at)} · {DIAD_ETIQUETES.nivell[e.deNivell]} → {DIAD_ETIQUETES.nivell[e.aNivell]} ({MOTIUS_ESCALAT[e.motiu] ?? e.motiu.toLowerCase().replace(/_/g, " ")})
                </li>
              ))}
            </ul>
          )}
        </Targeta>

        {obert && el.permisos.actuar && (
          <Targeta>
            {!el.assignadaA ? (
              <BotoCamp ample icona={Hand} carregant={enCurs} onClick={() => void executa(el, { accio: "prendre" }, "Te l'has assignat")}>
                Assigna&apos;m
              </BotoCamp>
            ) : (
              <>
                <p className="mb-8 text-[14px] font-semibold text-text-primary">Hi vas? Arribada aproximada</p>
                <div className="mb-10 grid grid-cols-4 gap-6" role="group" aria-label="Minuts per arribar">
                  {ETA.map((m) => (
                    <button key={m} type="button" aria-pressed={eta === m} onClick={() => setEta(eta === m ? null : m)} className={`min-h-[44px] rounded-small border-2 text-[14px] font-semibold ${eta === m ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                      {m} min
                    </button>
                  ))}
                </div>
                <BotoCamp ample icona={Navigation} carregant={enCurs} onClick={() => void enCami()}>
                  Marca com en camí
                </BotoCamp>
              </>
            )}
          </Targeta>
        )}

        {tipusInc && (
          <Targeta>
            <Etiqueta as="h2">Protocol</Etiqueta>
            <ul className="mt-6 list-disc pl-18 text-[14px] text-text-primary">
              {tipusInc.accions.map((a) => (
                <li key={a}>{ACCIONS[a]}</li>
              ))}
            </ul>
            {tipusInc.base !== "—" && <p className="mt-6 text-[13px] text-text-secondary">LOREG, art. {tipusInc.base}</p>}
          </Targeta>
        )}

        <Targeta>
          <Etiqueta as="h2" className="mb-10">
            Fil
          </Etiqueta>
          <FilMissatges tipus={tipus} id={el.id} potRespondre={el.permisos.respondre} coordinador rapides={["Entesos, vaig cap allà", "Truco ara", "Envio relleu en 10 min", "Resolt, gràcies"]} onMissatge={() => setTimeout(() => void carrega(), 3000)} />
        </Targeta>
      </div>
      <FullAccions el={el} obert={accions} onTanca={() => setAccions(false)} onActualitzat={actualitza} />
    </>
  );
}

const MOTIUS_ESCALAT: Record<string, string> = {
  TIMEOUT: "sense resposta a temps",
  SENSE_COORDINADOR: "no hi ha coordinació en aquest nivell",
  MANUAL: "escalada manualment",
  RETORN: "retornada",
};
