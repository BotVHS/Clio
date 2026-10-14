"use client";

/**
 * Check-in a la mesa: arribada, relleu o sortida. La ubicació és opcional i es comprova al
 * mòbil: només s'envia si eres dins del radi del col·legi, mai les coordenades (N-11).
 */

import { useState } from "react";
import { CheckCircle2, LogIn, LogOut, MapPin, Repeat } from "lucide-react";
import { DIAD_RUTES, type TipusCheckin } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { hora, nouClientId } from "../format";
import { navega } from "../navegacio";
import { Avis, BotoCamp, CapcaleraPantalla, Targeta } from "../ui";

const RADI_METRES = 300;

function distancia(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

type EstatUbicacio = { estat: "CAP" } | { estat: "CERCANT" } | { estat: "DINS"; m: number } | { estat: "FORA"; m: number } | { estat: "ERROR"; text: string };

export function Checkin() {
  const { assignacio, ara } = useCamp();
  const { encua, espera } = useCua();
  const [tipus, setTipus] = useState<TipusCheckin>("ARRIBADA");
  const [ubic, setUbic] = useState<EstatUbicacio>({ estat: "CAP" });
  const [fet, setFet] = useState<{ at: string; pendent: boolean; tipus: TipusCheckin } | null>(null);
  const [enviant, setEnviant] = useState(false);

  if (!assignacio) return null;
  const colegi = assignacio.colegi;
  const potComprovar = !!(colegi?.lat != null && colegi?.lng != null && typeof navigator !== "undefined" && "geolocation" in navigator);

  const comprova = () => {
    if (!colegi || colegi.lat == null || colegi.lng == null) return;
    setUbic({ estat: "CERCANT" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const m = Math.round(distancia({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { lat: colegi.lat!, lng: colegi.lng! }));
        setUbic(m <= RADI_METRES ? { estat: "DINS", m } : { estat: "FORA", m });
      },
      () => setUbic({ estat: "ERROR", text: "No hem pogut comprovar la ubicació. Pots fer el check-in igualment." }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  };

  const envia = async () => {
    setEnviant(true);
    const at = new Date(ara()).toISOString();
    const id = nouClientId("checkin");
    await encua({
      id,
      tipus: "checkin",
      etiqueta: tipus === "ARRIBADA" ? "Check-in d'arribada" : tipus === "RELLEU" ? "Check-in de relleu" : "Sortida de la mesa",
      metode: "POST",
      url: DIAD_RUTES.public.checkin,
      cos: { clientId: id, tipus, assignacioId: assignacio.assignacioId, clientAt: at, dinsRadi: ubic.estat === "DINS" ? true : ubic.estat === "FORA" ? false : null },
      ref: { assignacioId: assignacio.assignacioId },
    });
    const r = await espera(id, 6000);
    setFet({ at, pendent: r?.estat !== "ENVIAT", tipus });
    setEnviant(false);
    if ("vibrate" in navigator) navigator.vibrate?.(30);
  };

  if (fet) {
    return (
      <>
        <CapcaleraPantalla titol="Check-in" />
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-10 rounded-card border border-emerald-200 bg-emerald-50 px-20 py-28 text-center">
          <CheckCircle2 size={48} className="text-emerald-600" aria-hidden="true" />
          <p className="text-[20px] font-bold text-emerald-900">{fet.tipus === "SORTIDA" ? "Sortida registrada" : "Check-in fet"} a les {hora(fet.at)}</p>
          {fet.pendent && <p className="text-[14px] font-medium text-indigo-800">Desat al mòbil. S&apos;enviarà quan hi hagi connexió.</p>}
        </div>
        <BotoCamp ample className="mt-16" onClick={() => navega("/", { substitueix: true })}>
          Torna a la meva mesa
        </BotoCamp>
      </>
    );
  }

  const opcions: { v: TipusCheckin; text: string; ajuda: string; icona: typeof LogIn }[] = [
    { v: "ARRIBADA", text: "Arribo a la mesa", ajuda: "Inici del meu torn", icona: LogIn },
    { v: "RELLEU", text: "Faig un relleu", ajuda: "Substitueixo un company", icona: Repeat },
    { v: "SORTIDA", text: "Me'n vaig", ajuda: "Final del torn o pausa", icona: LogOut },
  ];

  return (
    <>
      <CapcaleraPantalla titol="Check-in" subtitol={[colegi?.nom, assignacio.mesa ? `Mesa ${assignacio.mesa.codi}` : null].filter(Boolean).join(" · ")} />
      <fieldset className="flex flex-col gap-10">
        <legend className="mb-8 text-[16px] font-semibold text-text-primary">Què vols registrar?</legend>
        {opcions.map((o) => (
          <label key={o.v} className={`flex min-h-[64px] cursor-pointer items-center gap-12 rounded-small border-2 px-14 ${tipus === o.v ? "border-brand bg-brand-light" : "border-border bg-surface"}`}>
            <input type="radio" name="tipus" value={o.v} checked={tipus === o.v} onChange={() => setTipus(o.v)} className="h-[22px] w-[22px] accent-[#0f4c81]" />
            <o.icona size={20} className="text-text-secondary" aria-hidden="true" />
            <span className="flex flex-col">
              <span className="text-[16px] font-semibold text-text-primary">{o.text}</span>
              <span className="text-[13px] text-text-secondary">{o.ajuda}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <Targeta className="mt-16">
        <p className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
          <MapPin size={18} aria-hidden="true" />
          Ubicació (opcional)
        </p>
        <p className="mt-4 text-[13px] text-text-secondary">Només es comprova si ets a prop del col·legi. No es desen les coordenades.</p>
        {potComprovar ? (
          <BotoCamp mida="lg" variant="secundari" className="mt-10" onClick={comprova} carregant={ubic.estat === "CERCANT"}>
            Comprova que soc al col·legi
          </BotoCamp>
        ) : (
          <p className="mt-8 text-[13px] text-text-secondary">El col·legi no té ubicació registrada: el check-in es farà sense comprovar-la.</p>
        )}
        <div aria-live="polite" className="mt-8 text-[14px]">
          {ubic.estat === "DINS" && <p className="font-medium text-emerald-800">Ets a uns {ubic.m} m del col·legi.</p>}
          {ubic.estat === "FORA" && <p className="font-medium text-amber-800">Sembla que ets a {ubic.m > 2000 ? `${Math.round(ubic.m / 1000)} km` : `${ubic.m} m`} del col·legi. Pots fer el check-in igualment.</p>}
          {ubic.estat === "ERROR" && <p className="font-medium text-amber-800">{ubic.text}</p>}
        </div>
      </Targeta>

      {tipus === "SORTIDA" && (
        <div className="mt-16">
          <Avis titol="Abans de marxar">A les 20:00 i durant l&apos;escrutini hi han de ser els interventors. Si la mesa es queda sense ningú, avisa el coordinador.</Avis>
        </div>
      )}

      <BotoCamp ample className="mt-16" onClick={() => void envia()} carregant={enviant}>
        {tipus === "SORTIDA" ? "Registra la sortida" : "Fes el check-in"} · {hora(ara())}
      </BotoCamp>
    </>
  );
}
