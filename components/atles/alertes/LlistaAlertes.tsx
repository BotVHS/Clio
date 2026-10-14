"use client";

/**
 * Llista d'alertes de l'Atles amb filtres (severitat, regla, text, gestionades) i accions
 * (assigna, ajorna, descarta, reobre). També permet enviar ara les notificacions.
 */

import { useEffect, useMemo, useState } from "react";
import { BellRing, Search, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { normalitza } from "@/lib/atles-noms";
import { ATLES_API, type AtlesAlerta, type AtlesAlertesResposta, type AtlesNotificacioResultat, type AtlesSeveritat } from "@/lib/atles-contracte";
import { ambParams, atlesFetch, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { useConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { Anunci, CLASSE_CAMP, Carregant, EstatBuit, EstatError, Interruptor, Panell, Segmentat } from "@/components/atles/fitxa/base/ui";
import { AlertaItem } from "./AlertaItem";

type FiltreSev = "TOTES" | AtlesSeveritat;
const PAGINA = 40;

export function LlistaAlertes({ ambitId, potGestionar }: { ambitId: string | null; potGestionar: boolean }) {
  const toast = useToast();
  const [ocultes, setOcultes] = useState(false);
  const [sev, setSev] = useState<FiltreSev>("TOTES");
  const [regla, setRegla] = useState("");
  const [q, setQ] = useState("");
  const [n, setN] = useState(PAGINA);
  const [notificant, setNotificant] = useState(false);
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesAlertesResposta>(ambParams(ATLES_API.alertes, { ambit: ambitId, ocultes }));
  const [llista, setLlista] = useState<AtlesAlerta[]>([]);
  const { dades: config } = useConfiguracio();
  const nomRegla = useMemo(() => new Map((config?.reglesAlerta ?? []).map((r) => [r.clau, r.nom])), [config]);

  useEffect(() => setLlista(dades?.alertes ?? []), [dades]);
  useEffect(() => setN(PAGINA), [sev, regla, q, ocultes, ambitId]);

  const filtrades = useMemo(() => {
    const nq = normalitza(q);
    const ordre = { CRITICA: 0, AVIS: 1, INFO: 2 };
    return llista
      .filter((a) => (sev === "TOTES" || a.severitat === sev) && (!regla || a.regla === regla) && (!nq || normalitza(`${a.titol} ${a.ambit?.nom ?? ""}`).includes(nq)))
      .sort((a, b) => Number(a.oculta) - Number(b.oculta) || ordre[a.severitat] - ordre[b.severitat] || (a.dataLimit ?? "9").localeCompare(b.dataLimit ?? "9"));
  }, [llista, sev, regla, q]);

  const perSev = dades?.perSeveritat ?? { CRITICA: 0, AVIS: 0, INFO: 0 };
  const regles = Object.entries(dades?.perRegla ?? {}).sort((a, b) => b[1] - a[1]);

  const notifica = async () => {
    setNotificant(true);
    try {
      const r = await atlesFetch<AtlesNotificacioResultat>(ATLES_API.alertesNotifica, { method: "POST", json: {} });
      toast.success(`${r.notificacions} notificacions enviades (${r.alertes} alertes)`);
    } catch (e) {
      toast.error(missatgeError(e, "No s'han pogut enviar les notificacions"));
    } finally {
      setNotificant(false);
    }
  };

  return (
    <Panell
      titol={`Alertes${dades ? ` (${perSev.CRITICA + perSev.AVIS + perSev.INFO})` : ""}`}
      icona={BellRing}
      padding="p-0"
      accions={
        potGestionar && (
          <Button size="sm" variant="secondary" onClick={notifica} loading={notificant} className="min-h-[32px]">
            {!notificant && <Send size={12} aria-hidden="true" />}
            Notifica ara
          </Button>
        )
      }
    >
      <div className="p-12 space-y-10 border-b border-border">
        <Segmentat<FiltreSev>
          etiqueta="Severitat"
          valor={sev}
          onChange={setSev}
          opcions={[
            { id: "TOTES", label: "Totes" },
            { id: "CRITICA", label: "Crítiques", compte: perSev.CRITICA },
            { id: "AVIS", label: "Avisos", compte: perSev.AVIS },
            { id: "INFO", label: "Informació", compte: perSev.INFO },
          ]}
        />
        <div className="flex flex-col md:flex-row gap-8 md:items-center">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per municipi o text…" aria-label="Cerca alertes" className={`${CLASSE_CAMP} pl-32`} />
          </div>
          <select value={regla} onChange={(e) => setRegla(e.target.value)} aria-label="Filtra per regla" className={`${CLASSE_CAMP} md:w-[300px]`}>
            <option value="">Totes les regles</option>
            {regles.map(([clau, c]) => (
              <option key={clau} value={clau}>
                {nomRegla.get(clau) ?? clau} ({c})
              </option>
            ))}
          </select>
          <Interruptor actiu={ocultes} onChange={setOcultes} etiqueta="Inclou ajornades i descartades" descripcio="" />
        </div>
      </div>
      <Anunci text={dades ? `${filtrades.length} alertes amb els filtres actuals` : ""} />
      {carregant && !dades ? (
        <div className="p-12">
          <Carregant text="Carregant les alertes…" files={6} />
        </div>
      ) : error && !dades ? (
        <div className="p-12">
          <EstatError error={error} onReintenta={recarrega} titol="No s'han pogut carregar les alertes" />
        </div>
      ) : filtrades.length === 0 ? (
        <div className="p-16">
          <EstatBuit
            compacte
            icona={BellRing}
            titol={llista.length ? "Cap alerta coincideix amb els filtres" : "No hi ha alertes obertes"}
            text={llista.length ? undefined : "Totes les regles actives es compleixen dins el teu abast. Les regles es configuren a Configuració."}
            accio={
              llista.length ? (
                <Button size="sm" variant="secondary" onClick={() => { setSev("TOTES"); setRegla(""); setQ(""); }}>
                  Neteja els filtres
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {filtrades.slice(0, n).map((a) => (
              <AlertaItem key={a.clau} alerta={a} potGestionar={potGestionar} onCanvi={(nova) => setLlista((l) => l.map((x) => (x.clau === nova.clau ? { ...nova, oculta: nova.gestio?.estat === "AJORNADA" || nova.gestio?.estat === "DESCARTADA" } : x)))} />
            ))}
          </ul>
          {filtrades.length > n && (
            <div className="p-12 border-t border-border text-center">
              <Button variant="secondary" size="sm" onClick={() => setN((x) => x + PAGINA)}>
                Mostra&apos;n més ({filtrades.length - n} restants)
              </Button>
            </div>
          )}
        </>
      )}
    </Panell>
  );
}
