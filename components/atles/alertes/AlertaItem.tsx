"use client";

/**
 * Una alerta de l'Atles amb les seves accions: assigna-me-la, ajorna (amb motiu i
 * termini), descarta (amb motiu) i reobre. També enllaça a la fitxa i al mapa.
 * PATCH /api/atles/alertes/gestio. Es fa servir al tauler d'alertes i a les fitxes.
 */

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, FileText, Map as MapIcon, RotateCcw, UserCheck, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { ATLES_API, type AtlesAlerta, type AtlesAlertaGestio } from "@/lib/atles-contracte";
import { atlesFetch } from "@/components/atles/fitxa/base/api";
import { Camp, Confirmacio, ICONA_SEVERITAT, Pill, SeveritatPill } from "@/components/atles/fitxa/base/ui";
import { GESTIO_ALERTA, data, dies as textDies } from "@/components/atles/fitxa/base/format";

const COLOR_ICONA = { CRITICA: "text-red-700", AVIS: "text-amber-700", INFO: "text-sky-700" } as const;

export function AlertaItem({
  alerta,
  potGestionar,
  onCanvi,
  mostraAmbit = true,
}: {
  alerta: AtlesAlerta;
  potGestionar: boolean;
  onCanvi: (a: AtlesAlerta) => void;
  mostraAmbit?: boolean;
}) {
  const toast = useToast();
  const [dialeg, setDialeg] = useState<null | "AJORNA" | "DESCARTA">(null);
  const [diesAjorn, setDiesAjorn] = useState(7);
  const Icona = ICONA_SEVERITAT[alerta.severitat];
  const g = alerta.gestio;

  const gestiona = async (cos: AtlesAlertaGestio, missatge: string) => {
    const r = await atlesFetch<AtlesAlerta>(ATLES_API.alertesGestio, { method: "PATCH", json: cos });
    toast.success(missatge);
    onCanvi(r);
  };

  const executa = (cos: AtlesAlertaGestio, missatge: string) =>
    gestiona(cos, missatge).catch((e) => toast.error(e instanceof Error ? e.message : "No s'ha pogut desar"));

  const items: ItemMenu[] = [];
  if (alerta.ambit) {
    items.push({ id: "fitxa", label: "Obre la fitxa", icon: <FileText size={14} />, href: `/atles/ambit/${encodeURIComponent(alerta.ambit.id)}` });
    items.push({ id: "mapa", label: "Veure al mapa", icon: <MapIcon size={14} />, href: `/atles?sel=${encodeURIComponent(alerta.ambit.id)}` });
  }
  if (potGestionar) {
    if (!g || g.estat === "OBERTA") {
      items.push({ id: "assigna", label: "Assigna-me-la", icon: <UserCheck size={14} />, separat: items.length > 0, onSelect: () => executa({ clau: alerta.clau, accio: "ASSIGNA" }, "Alerta assignada a tu") });
    }
    if (!g || g.estat === "OBERTA" || g.estat === "ASSIGNADA") {
      items.push({ id: "ajorna", label: "Ajorna…", icon: <CalendarClock size={14} />, hint: "Amb motiu i termini", onSelect: () => setDialeg("AJORNA") });
      items.push({ id: "descarta", label: "Descarta…", icon: <XCircle size={14} />, hint: "Amb motiu; queda registrat", tone: "danger", onSelect: () => setDialeg("DESCARTA") });
    } else {
      items.push({ id: "reobre", label: "Reobre", icon: <RotateCcw size={14} />, separat: items.length > 0, onSelect: () => executa({ clau: alerta.clau, accio: "REOBRE" }, "Alerta reoberta") });
    }
  }

  return (
    <li className={`flex items-start gap-10 px-12 py-10 ${alerta.oculta ? "opacity-70" : ""}`}>
      <Icona size={16} className={`shrink-0 mt-2 ${COLOR_ICONA[alerta.severitat]}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-text-primary leading-snug">
          {alerta.ambit && mostraAmbit ? (
            <Link href={`/atles/ambit/${encodeURIComponent(alerta.ambit.id)}`} className="hover:underline">
              {alerta.titol}
            </Link>
          ) : (
            alerta.titol
          )}
        </p>
        {alerta.detall && <p className="mt-2 text-[12px] text-text-secondary leading-snug">{alerta.detall}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-6 text-[11px] text-text-tertiary">
          <span className="sr-only">Severitat: </span>
          <SeveritatPill severitat={alerta.severitat} />
          {g && g.estat !== "OBERTA" && (
            <Pill to={g.estat === "DESCARTADA" ? "neutre" : g.estat === "AJORNADA" ? "avis" : "curs"}>
              {GESTIO_ALERTA[g.estat]}
              {g.estat === "AJORNADA" && g.ajornadaFins ? ` fins al ${data(g.ajornadaFins)}` : ""}
            </Pill>
          )}
          {alerta.dataLimit && <span>Termini: {data(alerta.dataLimit)} ({textDies(Math.round((new Date(alerta.dataLimit).getTime() - Date.now()) / 86400000))})</span>}
          {alerta.ref && <span>Estatuts/llei: {alerta.ref}</span>}
          {g?.motiu && <span className="italic">«{g.motiu}»</span>}
        </div>
      </div>
      {items.length > 0 && <MenuAccions label={`Accions de l'alerta: ${alerta.titol}`} items={items} />}

      <Confirmacio
        obert={dialeg === "DESCARTA"}
        onTanca={() => setDialeg(null)}
        titol="Descarta l'alerta"
        text="L'alerta deixarà de comptar mentre la situació no canviï. El motiu queda a l'auditoria."
        textBoto="Descarta"
        perillos
        demanaMotiu
        motiuObligatori
        onConfirma={(motiu) => gestiona({ clau: alerta.clau, accio: "DESCARTA", motiu }, "Alerta descartada")}
      />
      <Confirmacio
        obert={dialeg === "AJORNA"}
        onTanca={() => setDialeg(null)}
        titol="Ajorna l'alerta"
        text="Tornarà a aparèixer passat el termini si la situació continua igual."
        textBoto="Ajorna"
        demanaMotiu
        motiuObligatori
        onConfirma={(motiu) => gestiona({ clau: alerta.clau, accio: "AJORNA", dies: diesAjorn, motiu }, `Alerta ajornada ${diesAjorn} dies`)}
      >
        <Camp etiqueta="Durant quant de temps">
          {(p) => (
            <select {...p} value={diesAjorn} onChange={(e) => setDiesAjorn(Number(e.target.value))}>
              {[3, 7, 14, 30, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} dies
                </option>
              ))}
            </select>
          )}
        </Camp>
      </Confirmacio>
    </li>
  );
}
