"use client";

/**
 * App de camp del Dia D (interventors, apoderats i coordinadors externs). Fora del menú de
 * Clio: banda de connexió a dalt, contingut d'una columna i barra inferior de 5 pestanyes.
 * Tota la navegació és local (vegeu navegacio.tsx) per funcionar sense cobertura.
 */

import { useState } from "react";
import { Bell, BookOpen, Camera, ClipboardCheck, Cloud, HandHelping, Inbox, KeyRound, LayoutGrid, LogOut, Megaphone, MoreHorizontal, Scale, Siren, Vote, type LucideIcon } from "lucide-react";
import { DIAD_ETIQUETES } from "@/lib/diad-contracte";
import { ProveidorCamp, useCamp, useCua } from "./ContextCamp";
import { IndicadorConnexio } from "./IndicadorConnexio";
import { EnllacCamp, navega, useVista } from "./navegacio";
import { BotoCamp, DialegConfirmacio, EstatBuit, EstatError, FullInferior, ProveidorAvisos } from "./ui";
import { missatgeError } from "./api";
import { EsqueletInici, Inici } from "./pantalles/Inici";
import { Checklist } from "./pantalles/Checklist";
import { Checkin } from "./pantalles/Checkin";
import { IncidenciaNova } from "./pantalles/IncidenciaNova";
import { IncidenciaDetall } from "./pantalles/IncidenciaDetall";
import { Peticions } from "./pantalles/Peticions";
import { SollicitudNova } from "./pantalles/SollicitudNova";
import { SollicitudDetall } from "./pantalles/SollicitudDetall";
import { Participacio } from "./pantalles/Participacio";
import { Acta } from "./pantalles/Acta";
import { Recompte } from "./pantalles/Recompte";
import { Avisos } from "./pantalles/Avisos";
import { Guia } from "./pantalles/Guia";
import { Papereta } from "./pantalles/Papereta";
import { PlantillaPantalla } from "./pantalles/Plantilla";
import { Sortida } from "./pantalles/Sortida";
import { CuaCoord } from "./pantalles/coord/CuaCoord";
import { ElementCoord } from "./pantalles/coord/ElementCoord";
import { CoberturaCoord } from "./pantalles/coord/CoberturaCoord";
import { AvisCoord } from "./pantalles/coord/AvisCoord";

export function AppCamp() {
  return (
    <ProveidorAvisos>
      <ProveidorCamp>
        <Marc />
      </ProveidorCamp>
    </ProveidorAvisos>
  );
}

function Marc() {
  const { segments } = useVista();
  const { jo } = useCamp();
  // Sense mesa assignada, un coordinador sempre veu la barra de coordinació
  // La barra de coordinació només per a coordinadors (un interventor que obre /coord veu la seva barra)
  const modeCoord = !!jo && jo.esCoordinador && (segments[0] === "coord" || jo.meses.length === 0);
  return (
    <div className="min-h-dvh bg-background pb-[calc(72px+env(safe-area-inset-bottom))]">
      <div className="sticky top-0 z-40">
        <IndicadorConnexio />
        <BarraSuperior />
      </div>
      <main id="contingut" className="mx-auto w-full max-w-[640px] px-16 pb-24 pt-16 text-[15px]">
        <Pantalla />
      </main>
      {jo && <BarraInferior coord={modeCoord} />}
    </div>
  );
}

function BarraSuperior() {
  const { jo, tancaSessio } = useCamp();
  const { resum, items } = useCua();
  const [menu, setMenu] = useState(false);
  const [surt, setSurt] = useState(false);
  const [sortint, setSortint] = useState(false);
  // Els avisos marcats com a llegits en aquest mòbil compten encara que no s'hagin enviat
  const llegitsLocal = new Set(items.filter((e) => e.tipus === "avis-llegit" && e.ref?.avisId).map((e) => e.ref!.avisId));
  const noLlegits = (jo?.avisos ?? []).filter((a) => !a.llegitAt && !llegitsLocal.has(a.id)).length;
  const pendents = resum.pendents + resum.enviant + resum.requereixenAccio;
  return (
    <div className="flex h-[52px] items-center gap-4 border-b border-border bg-surface px-8">
      <EnllacCamp a="/" className="flex min-h-[44px] min-w-0 flex-1 items-center gap-8 rounded-small px-8">
        <span className="shrink-0 whitespace-nowrap rounded-small bg-brand px-6 py-2 text-[11px] font-bold uppercase tracking-[1px] text-white">Dia D</span>
        <span className="truncate text-[14px] font-semibold text-text-primary">{jo?.eleccio.nom ?? "Clio"}</span>
      </EnllacCamp>
      {jo && (
        <EnllacCamp a="/avisos" aria-label={noLlegits ? `Avisos: ${noLlegits} sense llegir` : "Avisos"} className="relative flex h-[44px] w-[44px] items-center justify-center rounded-small text-text-primary hover:bg-background">
          <Bell size={20} aria-hidden="true" />
          {noLlegits > 0 && <span className="absolute right-4 top-4 min-w-[18px] rounded-pill bg-red-600 px-4 text-center text-[11px] font-bold leading-[18px] text-white">{noLlegits}</span>}
        </EnllacCamp>
      )}
      <button type="button" onClick={() => setMenu(true)} aria-label="Més opcions" className="flex h-[44px] w-[44px] items-center justify-center rounded-small text-text-primary hover:bg-background">
        <MoreHorizontal size={22} aria-hidden="true" />
      </button>
      <FullInferior obert={menu} onTanca={() => setMenu(false)} titol={jo?.persona ? jo.persona.nom : "Opcions"}>
        {jo?.persona && <p className="-mt-6 mb-12 text-[14px] text-text-secondary">{DIAD_ETIQUETES.rol[jo.persona.rolPrincipal]}</p>}
        <nav className="flex flex-col" aria-label="Opcions">
          {[
            { a: "/sortida", icona: Cloud, text: `Cua d'enviament i pla C${pendents ? ` (${pendents})` : ""}` },
            { a: "/avisos", icona: Bell, text: "Avisos de coordinació" },
            { a: "/guia", icona: Scale, text: "Què puc fer si…" },
            { a: "/papereta", icona: Vote, text: "És vàlida aquesta papereta?" },
            { a: "/plantilla", icona: BookOpen, text: "Plantilles de protesta" },
            ...(jo?.esCoordinador ? [{ a: "/coord", icona: Inbox, text: "Mode coordinació" }] : []),
            ...(jo?.meses.length ? [{ a: "/", icona: ClipboardCheck, text: "La meva mesa" }] : []),
          ].map((o) => (
            <EnllacCamp key={o.a + o.text} a={o.a} onClick={() => setMenu(false)} className="flex min-h-[52px] items-center gap-12 border-b border-border px-4 text-[16px] font-medium text-text-primary">
              <o.icona size={20} className="text-text-secondary" aria-hidden="true" />
              {o.text}
            </EnllacCamp>
          ))}
        </nav>
        <BotoCamp variant="perillSuau" mida="lg" ample icona={LogOut} className="mt-16" onClick={() => setSurt(true)}>
          Tanca la sessió
        </BotoCamp>
        <p className="mt-8 text-[13px] text-text-secondary">En tancar la sessió s&apos;esborren d&apos;aquest mòbil les dades de la mesa i la cua d&apos;enviament.</p>
      </FullInferior>
      <DialegConfirmacio
        obert={surt}
        titol="Vols tancar la sessió?"
        confirma="Tanca la sessió"
        perill
        carregant={sortint}
        onCancella={() => setSurt(false)}
        onConfirma={() => {
          setSortint(true);
          void tancaSessio();
        }}
      >
        {pendents > 0 ? (
          <p>
            <strong>Tens {pendents} elements que encara no s&apos;han enviat.</strong> Si tanques la sessió, es perdran. Espera a tenir connexió o envia les xifres per SMS des de la cua d&apos;enviament.
          </p>
        ) : (
          <p>Per tornar a entrar necessitaràs l&apos;enllaç i el PIN.</p>
        )}
      </DialegConfirmacio>
    </div>
  );
}

interface ItemBarra {
  a: string;
  text: string;
  icona: LucideIcon;
  actiu: (s: string[]) => boolean;
  perill?: boolean;
  comptador?: number;
}

function BarraInferior({ coord }: { coord: boolean }) {
  const { segments } = useVista();
  const { jo } = useCamp();
  if (!jo) return null;
  const teMesa = jo.meses.length > 0;
  const items: ItemBarra[] = coord
    ? [
        { a: "/coord", text: "Safata", icona: Inbox, actiu: (s) => (s[0] === "coord" && (s.length === 1 || s[1] === "incidencia" || s[1] === "sollicitud")) || (s.length === 0 && !teMesa) },
        { a: "/coord/cobertura", text: "Cobertura", icona: LayoutGrid, actiu: (s) => s[1] === "cobertura" },
        { a: "/coord/avis", text: "Avís", icona: Megaphone, actiu: (s) => s[1] === "avis" },
        { a: "/guia", text: "Guia", icona: BookOpen, actiu: (s) => s[0] === "guia" || s[0] === "papereta" || s[0] === "plantilla" },
        ...(teMesa ? [{ a: "/", text: "Mesa", icona: ClipboardCheck, actiu: (s: string[]) => s.length === 0 }] : []),
      ]
    : [
        { a: "/", text: "Mesa", icona: ClipboardCheck, actiu: (s) => s.length === 0 || s[0] === "checklist" || s[0] === "checkin" || s[0] === "participacio" },
        { a: "/acta", text: "Acta", icona: Camera, actiu: (s) => s[0] === "acta" || s[0] === "recompte" },
        { a: "/incidencia/nova", text: "Incidència", icona: Siren, perill: true, actiu: (s) => s[0] === "incidencia" || s[0] === "incidencies" },
        { a: "/sollicitud/nova", text: "Ajuda", icona: HandHelping, actiu: (s) => s[0] === "sollicitud" || s[0] === "sollicituds", comptador: jo.elements.respostesNoLlegides },
        { a: "/guia", text: "Guia", icona: BookOpen, actiu: (s) => s[0] === "guia" || s[0] === "papereta" || s[0] === "plantilla" },
      ];
  return (
    <nav aria-label="Navegació principal" className="fixed inset-x-0 bottom-0 z-50 border-t-2 border-border bg-surface pb-[env(safe-area-inset-bottom)]">
      <ul className={`mx-auto grid h-[64px] max-w-[640px] ${items.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
        {items.map((it) => {
          const actiu = it.actiu(segments);
          return (
            <li key={it.a}>
              <EnllacCamp
                a={it.a}
                aria-current={actiu ? "page" : undefined}
                className={`relative flex h-full min-h-[48px] flex-col items-center justify-center gap-2 border-t-2 text-[11px] font-semibold ${
                  actiu ? "border-brand text-brand" : "border-transparent text-text-secondary"
                } ${it.perill ? "text-red-700" : ""}`}
              >
                {it.perill ? (
                  <span className="flex h-[34px] w-[34px] items-center justify-center rounded-pill bg-red-600 text-white">
                    <it.icona size={18} aria-hidden="true" />
                  </span>
                ) : (
                  <it.icona size={22} aria-hidden="true" />
                )}
                {it.text}
                {!!it.comptador && (
                  <span className="absolute right-[18%] top-6 min-w-[18px] rounded-pill bg-red-600 px-4 text-center text-[11px] font-bold leading-[18px] text-white" aria-label={`${it.comptador} noves`}>
                    {it.comptador}
                  </span>
                )}
              </EnllacCamp>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Pantalla() {
  const { segments: s } = useVista();
  const { jo, carregant, error, refresca, sessio } = useCamp();

  if (!jo) {
    if (carregant) return <EsqueletInici />;
    if (sessio === "SENSE") return <SenseSessio />;
    return <EstatError titol="No s'han pogut carregar les teves dades" text={missatgeError(error)} onReintenta={() => void refresca()} />;
  }

  const sessioCaducada = sessio === "SENSE" ? (
    <div className="mb-16">
      <SenseSessioAvis />
    </div>
  ) : null;

  let cos: React.ReactNode;
  const [a, b, c] = s;
  if (!a) cos = !jo.meses.length && jo.esCoordinador ? <CuaCoord /> : <Inici />;
  else if (a === "checklist") cos = <Checklist />;
  else if (a === "checkin") cos = <Checkin />;
  else if (a === "incidencia" && b === "nova") cos = <IncidenciaNova />;
  else if (a === "incidencia" && b) cos = <IncidenciaDetall id={b} />;
  else if (a === "incidencies" || a === "sollicituds") cos = <Peticions pestanya={a === "incidencies" ? "incidencies" : "sollicituds"} />;
  else if (a === "sollicitud" && b === "nova") cos = <SollicitudNova />;
  else if (a === "sollicitud" && b) cos = <SollicitudDetall id={b} />;
  else if (a === "participacio") cos = <Participacio />;
  else if (a === "acta") cos = <Acta />;
  else if (a === "recompte") cos = <Recompte />;
  else if (a === "avisos") cos = <Avisos />;
  else if (a === "guia") cos = <Guia id={b ?? null} />;
  else if (a === "papereta") cos = <Papereta />;
  else if (a === "plantilla") cos = <PlantillaPantalla id={b ?? null} />;
  else if (a === "sortida") cos = <Sortida />;
  else if (a === "coord" && !jo.esCoordinador)
    cos = (
      <EstatBuit icona={Inbox} titol="Aquesta pantalla és només per a coordinadors" text="Amb el teu accés pots registrar incidències, demanar ajuda i enviar l'acta de la teva mesa.">
        <BotoCamp ample onClick={() => navega("/", { substitueix: true })}>
          Torna a la meva mesa
        </BotoCamp>
      </EstatBuit>
    );
  else if (a === "coord" && !b) cos = <CuaCoord />;
  else if (a === "coord" && b === "cobertura") cos = <CoberturaCoord />;
  else if (a === "coord" && b === "avis") cos = <AvisCoord />;
  else if (a === "coord" && (b === "incidencia" || b === "sollicitud") && c) cos = <ElementCoord kind={b === "incidencia" ? "INCIDENCIA" : "SOLLICITUD"} id={c} />;
  else
    cos = (
      <EstatBuit icona={ClipboardCheck} titol="Aquesta pantalla no existeix">
        <BotoCamp ample onClick={() => navega("/", { substitueix: true })}>
          Torna a la meva mesa
        </BotoCamp>
      </EstatBuit>
    );
  return (
    <>
      {sessioCaducada}
      {cos}
    </>
  );
}

function SenseSessioAvis() {
  return (
    <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-14 text-[14px] text-red-800">
      <p className="flex items-center gap-8 font-semibold">
        <KeyRound size={18} aria-hidden="true" />
        La sessió ha caducat
      </p>
      <p className="mt-4">Pots continuar treballant: el que facis es guarda en aquest mòbil. Per enviar-ho, torna a obrir l&apos;enllaç que et van enviar i posa el PIN.</p>
    </div>
  );
}

function SenseSessio() {
  return (
    <EstatBuit icona={KeyRound} titol="Cal entrar amb el teu enllaç" text="Obre l'enllaç personal que t'ha enviat la coordinació (per WhatsApp o correu) i escriu el PIN de 6 xifres que t'han donat per un altre canal.">
      <p className="text-[13px] text-text-secondary">Si no el tens o ha caducat, demana&apos;n un de nou al teu coordinador.</p>
    </EstatBuit>
  );
}
