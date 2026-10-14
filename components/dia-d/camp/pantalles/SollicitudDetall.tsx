"use client";

/**
 * Detall d'una sol·licitud d'ajuda: estat i passos, fil amb la coordinació, «Torna a avisar»
 * si no hi ha resposta, detalls opcionals i «Ja no ho necessito» (amb confirmació).
 */

import { useState } from "react";
import { BellRing, Phone, XCircle } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type SollicitudJaObertaError, type TipusSollicitud } from "@/lib/diad-contracte";
import { estatObert } from "@/lib/diad-core";
import { useCamp, useCua } from "../ContextCamp";
import { PassosSollicitud, PillEstatElement, PillSortida, useRellotge } from "../comuns";
import { FilMissatges } from "../FilMissatges";
import { useElement } from "../useElement";
import { durada, enllacosTelefon, fa, hora, nouClientId } from "../format";
import { navega } from "../navegacio";
import { Avis, BotoCamp, CapcaleraPantalla, DialegConfirmacio, Esquelet, EstatError, Etiqueta, Targeta, classeBoto, useAvisos } from "../ui";
import { missatgeError } from "../api";

export function SollicitudDetall({ id }: { id: string }) {
  const { assignacio } = useCamp();
  const { items, encua, elimina, modifica } = useCua();
  const { avisa } = useAvisos();
  const { local, serverId, element, escalades, error, carregant, recarrega } = useElement("SOLLICITUD", id, 15_000);
  const ara = useRellotge();
  const [cancel, setCancel] = useState(false);
  const [nota, setNota] = useState("");

  if (!local && !element) {
    if (carregant) return <Esquelet className="h-[200px]" />;
    return (
      <>
        <CapcaleraPantalla titol="Sol·licitud" enrere="/sollicituds" />
        <EstatError text={error ? missatgeError(error) : "No s'ha trobat aquesta sol·licitud."} onReintenta={() => void recarrega()} />
      </>
    );
  }

  const cosLocal = local?.cos as { tipus?: TipusSollicitud; urgent?: boolean } | undefined;
  const tipus = (element?.codi as TipusSollicitud | undefined) ?? cosLocal?.tipus;
  const titol = tipus ? DIAD_ETIQUETES.tipusSollicitud[tipus] : "Sol·licitud";
  const obert = element ? estatObert(element.estat) : true;
  const cancelLocal = items.some((e) => e.tipus === "sollicitud-cancel" && e.ref?.sollicitud === id);
  const sensResposta = element && obert && !element.primeraRespostaAt && element.sla.esperaMinuts >= 10;
  const coord = assignacio?.coordinadors[0];
  const tel = enllacosTelefon(coord?.telefon);
  const dep = serverId && !local ? undefined : local?.id;

  const tornaAvisar = () => {
    void encua({
      id: nouClientId("solurg"),
      tipus: "sollicitud-detalls",
      etiqueta: `Torna a avisar · ${titol}`,
      metode: "PATCH",
      url: serverId ? DIAD_RUTES.public.sollicitud(serverId) : DIAD_RUTES.public.sollicitud("{id}"),
      cos: { urgent: true },
      dependeixDe: dep,
      fusio: `soldet:${id}`,
      ref: { sollicitud: id },
    });
    avisa("Avís reenviat com a urgent", { to: "ok" });
  };

  const desaNota = () => {
    if (!nota.trim()) return;
    void encua({
      id: nouClientId("soldet"),
      tipus: "sollicitud-detalls",
      etiqueta: `Detalls · ${titol}`,
      metode: "PATCH",
      url: serverId ? DIAD_RUTES.public.sollicitud(serverId) : DIAD_RUTES.public.sollicitud("{id}"),
      cos: { descripcio: nota.trim() },
      dependeixDe: dep,
      fusio: `soldet:${id}`,
      ref: { sollicitud: id },
    });
    setNota("");
    avisa("Detalls desats", { to: "ok" });
  };

  const cancella = () => {
    setCancel(false);
    if (local && local.estat === "PENDENT" && !serverId) {
      void elimina(local.id).then(() => navega("/sollicituds", { substitueix: true }));
      return;
    }
    void encua({
      id: nouClientId("solcan"),
      tipus: "sollicitud-cancel",
      etiqueta: `Cancel·lació · ${titol}`,
      metode: "POST",
      url: serverId ? DIAD_RUTES.public.sollicitudCancel(serverId) : DIAD_RUTES.public.sollicitudCancel("{id}"),
      dependeixDe: dep,
      ref: { sollicitud: id },
    });
    avisa("Sol·licitud cancel·lada", { to: "ok" });
  };

  const conflicte = local?.estat === "CONFLICTE" && local.error?.code === "JA_OBERTA" ? (local.error.cos as SollicitudJaObertaError) : null;

  return (
    <>
      <CapcaleraPantalla titol={titol} subtitol={`Demanada ${fa(element?.createdAt ?? local?.creatAt ?? ara, ara)}`} enrere="/sollicituds" />
      <div className="flex flex-col gap-16">
        {conflicte && (
          <Avis
            titol="Ja en tenies una d'oberta del mateix tipus"
            accio={
              <div className="flex flex-col gap-8">
                <BotoCamp mida="lg" onClick={() => void elimina(local!.id).then(() => navega(`/sollicitud/${conflicte.sollicitudId}`, { substitueix: true }))}>
                  Ves a la que ja tens
                </BotoCamp>
                <BotoCamp mida="lg" variant="secundari" onClick={() => void modifica(local!.id, { cos: { ...(local!.cos as object), novaIgualment: true } })}>
                  Envia&apos;n una de nova igualment
                </BotoCamp>
              </div>
            }
          />
        )}

        <Targeta>
          <div className="flex flex-wrap items-center gap-6">
            {element ? <PillEstatElement el={element} /> : local ? <PillSortida e={local} /> : null}
            {(element?.prioritat === "URGENT" || cosLocal?.urgent) && <span className="text-[13px] font-bold text-red-700">Urgent</span>}
            {cancelLocal && element && obert && <span className="text-[13px] font-medium text-indigo-800">Cancel·lació pendent d&apos;enviar</span>}
          </div>
          {element && (
            <div className="mt-12">
              <PassosSollicitud el={element} />
            </div>
          )}
          {element?.assignadaA && <p className="mt-10 text-[15px] text-text-primary">Ho porta {element.assignadaA.nom}.</p>}
          {element?.descripcio && <p className="mt-8 whitespace-pre-line text-[14px] text-text-secondary">{element.descripcio}</p>}
          {element?.resolucio && (
            <p className="mt-8 rounded-small bg-emerald-50 p-10 text-[14px] text-emerald-900">
              <span className="font-semibold">Resposta final:</span> {element.resolucio}
            </p>
          )}
          {escalades.length > 0 && (
            <p className="mt-8 text-[13px] text-text-secondary">
              El teu cas ha pujat a {DIAD_ETIQUETES.nivell[escalades[escalades.length - 1].aNivell].toLowerCase()} a les {hora(escalades[escalades.length - 1].at)}.
            </p>
          )}
        </Targeta>

        {sensResposta && (
          <Avis
            titol={`Encara no t'han respost (${durada(element!.sla.esperaMinuts)})`}
            accio={
              <div className="grid grid-cols-2 gap-8">
                <BotoCamp mida="lg" icona={BellRing} onClick={tornaAvisar} disabled={element?.prioritat === "URGENT"}>
                  {element?.prioritat === "URGENT" ? "Ja és urgent" : "Torna a avisar"}
                </BotoCamp>
                {tel ? (
                  <a href={tel.tel} className={classeBoto("secundari", "lg")}>
                    <Phone size={18} aria-hidden="true" />
                    Truca
                  </a>
                ) : (
                  <span />
                )}
              </div>
            }
          >
            Si no respon ningú, s&apos;escalarà sola al nivell superior.
          </Avis>
        )}

        <Targeta>
          <Etiqueta as="h2" className="mb-10">
            Missatges
          </Etiqueta>
          <FilMissatges tipus="sollicitud" id={serverId} potRespondre={element ? element.permisos.respondre : !!serverId} rapides={["Entesos", "Encara ho necessito", "Ja està resolt"]} />
        </Targeta>

        {obert && (
          <Targeta>
            <label htmlFor="sol-nota" className="text-[14px] font-semibold text-text-primary">
              Afegeix detalls (on ets exactament, què cal…)
            </label>
            <textarea id="sol-nota" value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={2000} className="mt-6 w-full rounded-small border-2 border-text-secondary/40 p-10 text-[16px] focus:border-brand focus:outline-none" />
            <BotoCamp mida="lg" variant="secundari" className="mt-8" disabled={!nota.trim()} onClick={desaNota}>
              Desa els detalls
            </BotoCamp>
          </Targeta>
        )}

        {obert && !cancelLocal && (
          <BotoCamp ample mida="lg" variant="perillSuau" icona={XCircle} onClick={() => setCancel(true)}>
            Ja no ho necessito
          </BotoCamp>
        )}
      </div>

      <DialegConfirmacio obert={cancel} titol="Vols cancel·lar la sol·licitud?" confirma="Sí, cancel·la-la" cancella="No" perill onConfirma={cancella} onCancella={() => setCancel(false)}>
        La coordinació deixarà de gestionar-la. Si més endavant ho tornes a necessitar, en pots demanar una de nova.
      </DialegConfirmacio>
    </>
  );
}
