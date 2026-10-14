"use client";

/**
 * «Demana ajuda» en 2 tocs: urgència (per defecte normal) i tipus → s'envia al moment.
 * Si ja n'hi ha una d'oberta del mateix tipus, es pregunta si s'hi vol afegir un missatge.
 */

import { useState } from "react";
import { Bus, Gavel, HandHelping, IdCard, MoreHorizontal, Package, Repeat, UserPlus, UtensilsCrossed, Inbox } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type SollicitudJaObertaError, type TipusSollicitud } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { fa, nouClientId } from "../format";
import { navega } from "../navegacio";
import { BotoCamp, BotoTargeta, CapcaleraPantalla, FullInferior, useAvisos } from "../ui";

const TIPUS: { t: TipusSollicitud; icona: typeof Bus }[] = [
  { t: "RELLEU_MENJAR", icona: UtensilsCrossed },
  { t: "SUBSTITUCIO", icona: Repeat },
  { t: "APODERAT_NECESSARI", icona: UserPlus },
  { t: "MATERIAL", icona: Package },
  { t: "CONSULTA_LEGAL", icona: Gavel },
  { t: "TRANSPORT", icona: Bus },
  { t: "ACREDITACIO", icona: IdCard },
  { t: "ALTRES", icona: MoreHorizontal },
];

export function SollicitudNova() {
  const { assignacio, mesaTreball, jo } = useCamp();
  const { items, encua, espera, elimina, modifica } = useCua();
  const { avisa } = useAvisos();
  const [urgent, setUrgent] = useState(false);
  const [enviant, setEnviant] = useState<TipusSollicitud | null>(null);
  const [legal, setLegal] = useState(false);
  const [jaOberta, setJaOberta] = useState<{ localId: string; err: SollicitudJaObertaError } | null>(null);

  if (!assignacio && !jo?.esCoordinador) return null;

  const envia = async (t: TipusSollicitud) => {
    setEnviant(t);
    const id = nouClientId("sol");
    await encua({
      id,
      tipus: "sollicitud",
      etiqueta: `Sol·licitud · ${DIAD_ETIQUETES.tipusSollicitud[t]}`,
      metode: "POST",
      url: DIAD_RUTES.public.sollicituds,
      cos: { clientId: id, tipus: t, urgent, ...(mesaTreball ? { mesaId: mesaTreball.id } : assignacio?.colegi ? { colegiId: assignacio.colegi.id } : {}) },
      ref: { tipus: t },
    });
    const r = await espera(id, 6000);
    setEnviant(null);
    if (r?.estat === "CONFLICTE" && r.error?.code === "JA_OBERTA") {
      setJaOberta({ localId: id, err: r.error.cos as SollicitudJaObertaError });
      return;
    }
    const coord = assignacio?.coordinadors[0]?.nom;
    if (r?.estat === "ENVIAT") avisa(coord ? `Sol·licitud enviada a ${coord}` : "Sol·licitud enviada", { to: "ok" });
    else avisa(urgent ? "Sol·licitud desada. S'enviarà quan hi hagi connexió. Si és urgent, truca." : "Sol·licitud desada. S'enviarà quan hi hagi connexió.", { to: "local", durada: 8000 });
    navega(`/sollicitud/${id}`, { substitueix: true });
  };

  return (
    <>
      <CapcaleraPantalla
        titol="Què necessites?"
        subtitol="Toca una opció i s'envia a la coordinació."
        accions={
          <BotoCamp mida="md" variant="fantasma" icona={Inbox} onClick={() => navega("/sollicituds")}>
            Les meves
          </BotoCamp>
        }
      />
      <fieldset className="mb-16">
        <legend className="mb-8 text-[14px] font-semibold text-text-primary">Urgència</legend>
        <div className="grid grid-cols-2 gap-12">
          <button type="button" aria-pressed={!urgent} onClick={() => setUrgent(false)} className={`min-h-[48px] rounded-small border-2 text-[15px] font-semibold ${!urgent ? "border-brand bg-brand-light text-brand" : "border-border bg-surface text-text-primary"}`}>
            Normal
          </button>
          <button type="button" aria-pressed={urgent} onClick={() => setUrgent(true)} className={`min-h-[48px] rounded-small border-2 text-[15px] font-semibold ${urgent ? "border-red-600 bg-red-50 text-red-700" : "border-red-300 bg-surface text-red-700"}`}>
            Urgent
          </button>
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-12">
        {TIPUS.map(({ t, icona }) => (
          <BotoTargeta key={t} icona={enviant === t ? HandHelping : icona} disabled={!!enviant} aria-busy={enviant === t} onClick={() => (t === "CONSULTA_LEGAL" ? setLegal(true) : void envia(t))} to={urgent ? "perill" : "normal"}>
            {DIAD_ETIQUETES.tipusSollicitud[t]}
          </BotoTargeta>
        ))}
      </div>
      <p className="mt-16 text-[13px] text-text-secondary">
        Si alguna cosa va malament a la mesa (una irregularitat), fes servir el botó vermell <strong>Incidència</strong>: queda registrada com a prova.
      </p>

      <FullInferior obert={legal} onTanca={() => setLegal(false)} titol="Consulta legal">
        <p className="text-[15px] text-text-primary">La guia «Què puc fer si…» respon els dubtes més habituals en un moment, fins i tot sense connexió.</p>
        <div className="mt-16 flex flex-col gap-12">
          <BotoCamp ample variant="secundari" onClick={() => navega("/guia")}>
            Obre la guia
          </BotoCamp>
          <BotoCamp
            ample
            onClick={() => {
              setLegal(false);
              void envia("CONSULTA_LEGAL");
            }}
          >
            Ho he mirat i encara necessito ajuda
          </BotoCamp>
        </div>
      </FullInferior>

      <FullInferior obert={!!jaOberta} onTanca={() => setJaOberta(null)} titol="Ja en tens una d'oberta">
        <p className="text-[15px] text-text-primary">
          Ja tens una sol·licitud d&apos;aquest tipus oberta{jaOberta ? ` (${fa(jaOberta.err.createdAt)})` : ""}. Vols afegir-hi un missatge en lloc de crear-ne una de nova?
        </p>
        <div className="mt-16 flex flex-col gap-12">
          <BotoCamp
            ample
            onClick={() => {
              if (!jaOberta) return;
              void elimina(jaOberta.localId);
              navega(`/sollicitud/${jaOberta.err.sollicitudId}`, { substitueix: true });
            }}
          >
            Afegeix-hi un missatge
          </BotoCamp>
          <BotoCamp
            ample
            variant="secundari"
            onClick={() => {
              if (!jaOberta) return;
              const id = jaOberta.localId;
              const actual = items.find((e) => e.id === id);
              setJaOberta(null);
              void modifica(id, { cos: { ...(actual?.cos as object), novaIgualment: true } });
              navega(`/sollicitud/${id}`, { substitueix: true });
            }}
          >
            Crea&apos;n una de nova
          </BotoCamp>
        </div>
      </FullInferior>
    </>
  );
}
