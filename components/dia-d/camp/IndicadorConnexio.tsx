"use client";

/**
 * Banda d'estat de connexió i de la cua d'enviament (sempre visible a dalt de l'app de camp).
 * Tocar-la obre la cua. Color + icona + text: mai només color.
 */

import { AlertOctagon, CloudOff, KeyRound, Loader2, Wifi, WifiOff, type LucideIcon } from "lucide-react";
import { useCamp, useCua } from "./ContextCamp";
import { fa } from "./format";
import { EnllacCamp } from "./navegacio";

export function IndicadorConnexio() {
  const { online, senseResposta, resum, items, sessioCaducada } = useCua();
  const { actualitzatAt, desDeCopia, sessio } = useCamp();
  const enviant = items.find((e) => e.estat === "ENVIANT");
  const pendents = resum.pendents + resum.enviant;

  let to = "bg-emerald-50 text-emerald-800 border-emerald-200";
  let Icona: LucideIcon = Wifi;
  let text = "En línia · Tot enviat";
  let girant = false;

  if (sessio === "SENSE" || sessioCaducada) {
    to = "bg-red-50 text-red-700 border-red-200";
    Icona = KeyRound;
    text = pendents ? `La sessió ha caducat · ${pendents} pendents es guarden al mòbil` : "La sessió ha caducat · Torna a obrir l'enllaç";
  } else if (resum.requereixenAccio) {
    to = "bg-red-50 text-red-700 border-red-200";
    Icona = AlertOctagon;
    text = resum.requereixenAccio === 1 ? "No s'ha pogut enviar 1 element · Toca per revisar-lo" : `No s'han pogut enviar ${resum.requereixenAccio} elements · Toca per revisar-los`;
  } else if (!online) {
    to = "bg-amber-50 text-amber-800 border-amber-200";
    Icona = WifiOff;
    text = pendents ? `Sense connexió · ${pendents} ${pendents === 1 ? "element pendent" : "elements pendents"} d'enviar` : "Sense connexió · Pots continuar treballant";
  } else if (senseResposta) {
    to = "bg-amber-50 text-amber-800 border-amber-200";
    Icona = WifiOff;
    text = pendents ? `Connexió feble · ${pendents} ${pendents === 1 ? "element pendent" : "elements pendents"} · Es reintentarà sol` : "Connexió feble · El servidor no respon, es reintentarà sol";
  } else if (enviant) {
    to = "bg-sky-50 text-sky-800 border-sky-200";
    Icona = Loader2;
    girant = true;
    const pct = enviant.progres != null && enviant.multipart?.fitxers.length ? ` · ${Math.round(enviant.progres * 100)} %` : "";
    text = `S'està enviant… ${pendents > 1 ? `${pendents} pendents` : enviant.etiqueta}${pct}`;
  } else if (pendents) {
    to = "bg-indigo-50 text-indigo-800 border-indigo-200";
    Icona = CloudOff;
    text = `${pendents} ${pendents === 1 ? "element pendent" : "elements pendents"} d'enviar · Es reintentarà sol`;
  } else if (desDeCopia && actualitzatAt) {
    to = "bg-amber-50 text-amber-800 border-amber-200";
    Icona = WifiOff;
    text = `Dades de ${fa(actualitzatAt)} · No s'han pogut actualitzar`;
  }

  return (
    <EnllacCamp
      a="/sortida"
      className={`flex min-h-[36px] items-center gap-8 border-b px-16 py-6 text-[13px] font-medium ${to}`}
    >
      <Icona size={15} className={`shrink-0 ${girant ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
      <span role="status" aria-live="polite" className="min-w-0 flex-1 leading-snug line-clamp-2">{text}</span>
    </EnllacCamp>
  );
}
