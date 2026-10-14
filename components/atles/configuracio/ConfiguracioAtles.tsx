"use client";

/**
 * Configuració de l'Atles: catàlegs editables (estats d'implantació, tipus d'òrgan i de
 * càrrec, quadres mínims, estats de candidatura), regles d'alerta, paràmetres, àmbits
 * d'usuari i conciliació de noms. Tot ve sembrat amb els Estatuts del 2024: és
 * personalitzable, no personalitzat. Secció a la URL (?seccio=).
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, BellRing, BookOpenCheck, CalendarDays, Gauge, LayoutList, Link2, ListChecks, MapPinned, Network, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { AtlesConfiguracio, AtlesEstatCandidatura, AtlesEstatImplantacio, AtlesTipusCarrec, AtlesTipusOrgan } from "@/lib/atles-contracte";
import { useConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { Avis, CapcaleraPagina, Carregant, EstatError } from "@/components/atles/fitxa/base/ui";
import { CATEGORIA_CARREC, NIVELL } from "@/components/atles/fitxa/base/format";
import { EditorCataleg, type DefCamp } from "./EditorCataleg";
import { ReglesAlerta } from "./ReglesAlerta";
import { Parametres } from "./Parametres";
import { QuadresMinims } from "./QuadresMinims";
import { AbastUsuaris } from "./AbastUsuaris";
import { Conciliacio } from "./Conciliacio";

type Seccio = "estats" | "organs" | "carrecs" | "quadres" | "candidatura" | "alertes" | "parametres" | "abast" | "conciliacio";
const SECCIONS: Array<{ id: Seccio; label: string; icona: LucideIcon }> = [
  { id: "estats", label: "Estats d'implantació", icona: Gauge },
  { id: "organs", label: "Tipus d'òrgan", icona: Network },
  { id: "carrecs", label: "Tipus de càrrec", icona: BadgeCheck },
  { id: "quadres", label: "Quadres mínims", icona: LayoutList },
  { id: "candidatura", label: "Estats de candidatura", icona: ListChecks },
  { id: "alertes", label: "Regles d'alerta", icona: BellRing },
  { id: "parametres", label: "Paràmetres", icona: SlidersHorizontal },
  { id: "abast", label: "Àmbits d'usuari", icona: MapPinned },
  { id: "conciliacio", label: "Conciliació de noms", icona: Link2 },
];

const opNivells = (Object.keys(NIVELL) as Array<keyof typeof NIVELL>).map((n) => ({ valor: n, text: NIVELL[n] }));
const opCategories = (Object.keys(CATEGORIA_CARREC) as Array<keyof typeof CATEGORIA_CARREC>).map((n) => ({ valor: n, text: CATEGORIA_CARREC[n] }));
const FASES = [
  { valor: "PREVIA", text: "Prèvia" },
  { valor: "PREPARACIO", text: "Preparació" },
  { valor: "APROVACIO", text: "Aprovació" },
  { valor: "PRESENTADA", text: "Presentada" },
  { valor: "FINAL", text: "Final" },
  { valor: "DESCARTADA", text: "Descartada" },
];
const nomFase = (f: string) => FASES.find((x) => x.valor === f)?.text ?? f;

const campClau: DefCamp = { clau: "clau", etiqueta: "Clau", tipus: "text", nomesCrear: true, obligatori: true, ajuda: "MAJÚSCULES i guions baixos; no es pot canviar" };
const campNom: DefCamp = { clau: "nom", etiqueta: "Nom", tipus: "text", obligatori: true };
const campRef: DefCamp = { clau: "refEstatuts", etiqueta: "Referència als estatuts", tipus: "text", nullable: true, ajuda: "Informativa, p. ex. «art. 23.2»" };
const campOrdre: DefCamp = { clau: "ordre", etiqueta: "Ordre", tipus: "number" };
const campDesc: DefCamp = { clau: "descripcio", etiqueta: "Descripció", tipus: "textarea", nullable: true };

export function ConfiguracioAtles({ potEditar }: { potEditar: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { dades, error, carregant, recarrega } = useConfiguracio();
  const [config, setConfig] = useState<AtlesConfiguracio | null>(null);
  useEffect(() => {
    if (dades) setConfig(dades);
  }, [dades]);
  const seccio: Seccio = SECCIONS.some((s) => s.id === sp.get("seccio")) ? (sp.get("seccio") as Seccio) : "estats";
  const vesA = (s: Seccio) => router.replace(`${pathname}?seccio=${s}`, { scroll: false });

  const opEstatsCand = useMemo(() => (config?.estatsCandidatura ?? []).map((e) => ({ valor: e.clau, text: e.nom })), [config]);

  return (
    <div className="max-w-[1200px] w-full mx-auto space-y-16 pb-40">
      <CapcaleraPagina
        titol="Configuració de l'Atles"
        descripcio="Els catàlegs venen sembrats amb els Estatuts del 2024 i la LOREG, però són vostres: podeu reanomenar, afegir, desactivar o ajustar qualsevol element. Els canvis es conserven encara que s'actualitzi Clio."
        accions={
          <Link href="/atles/eleccions" className="inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary shadow-card hover:bg-background">
            <CalendarDays size={13} aria-hidden="true" />
            Eleccions
          </Link>
        }
      />
      {config?.versioSeed !== undefined && config?.versioSeed !== null && (
        <Avis to="curs" icona={BookOpenCheck}>
          Sembrat amb la versió {config.versioSeed} dels valors per defecte (Estatuts d&apos;Aliança Catalana, 2024). Els elements marcats «Estatuts» es poden editar i desactivar, però no esborrar.
        </Avis>
      )}
      {!potEditar && <Avis to="neutre">Només tens permís de lectura: cal «Atles: configuració» per fer canvis.</Avis>}

      <div className="flex flex-col lg:flex-row gap-16">
        <nav aria-label="Seccions de la configuració" className="lg:w-[220px] shrink-0">
          <ul className="flex lg:flex-col gap-2 overflow-x-auto hide-scrollbar -mx-16 px-16 lg:mx-0 lg:px-0">
            {SECCIONS.map(({ id, label, icona: Icona }) => {
              const on = id === seccio;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => vesA(id)}
                    className={`w-full inline-flex items-center gap-8 min-h-[36px] px-10 rounded-small text-[13px] whitespace-nowrap text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "bg-surface text-brand font-semibold shadow-card" : "text-text-secondary hover:text-text-primary hover:bg-surface/70"
                    }`}
                  >
                    <Icona size={14} aria-hidden="true" className={on ? "text-brand" : "text-text-tertiary"} />
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex-1 min-w-0">
          {seccio === "abast" ? (
            <AbastUsuaris potEditar={potEditar} />
          ) : seccio === "conciliacio" ? (
            <Conciliacio potEditar={potEditar} />
          ) : !config && carregant ? (
            <Carregant text="Carregant la configuració…" files={8} />
          ) : !config ? (
            <EstatError error={error} onReintenta={recarrega} titol="No s'ha pogut carregar la configuració" />
          ) : seccio === "estats" ? (
            <EditorCataleg<AtlesEstatImplantacio>
              cataleg="estats-implantacio"
              titol="Estats d'implantació"
              descripcio="Escala ordinal: l'estat calculat és el d'ordre més alt que compleix tots els seus criteris. Els colors es fan servir al mapa i a les fitxes."
              elements={config.estatsImplantacio}
              potEditar={potEditar}
              onConfig={setConfig}
              color={(e) => e.color}
              criterisDisponibles={config.criterisDisponibles}
              resum={(e) => (
                <>
                  <span className="tabular-nums">Ordre {e.ordre}</span>
                  {e.presencia ? " · compta com a presència" : ""}
                  {e.criteris.length > 0 && <> · {e.criteris.map((c) => c.descripcio).join(" i ")}</>}
                </>
              )}
              inicial={{ clau: "", nom: "", ordre: (config.estatsImplantacio.at(-1)?.ordre ?? 0) + 1, color: "#7FA9D6", presencia: true, criteris: [] }}
              camps={[campClau, campNom, campOrdre, { clau: "color", etiqueta: "Color", tipus: "color" }, { clau: "presencia", etiqueta: "Compta com a presència", tipus: "bool" }, campDesc, { clau: "criteris", etiqueta: "Criteris", tipus: "criteris" }, campRef]}
            />
          ) : seccio === "organs" ? (
            <EditorCataleg<AtlesTipusOrgan>
              cataleg="tipus-organ"
              titol="Tipus d'òrgan"
              descripcio="Comitès, juntes, presidències i comissions: composició, mandat, reunions mínimes i regles de nombre de membres."
              elements={config.tipusOrgan}
              potEditar={potEditar}
              onConfig={setConfig}
              agrupa={(e) => NIVELL[e.nivell]}
              resum={(e) =>
                [
                  e.composicio,
                  e.minMembres ? `mínim ${e.minMembres}` : null,
                  e.membresImparell ? "imparell" : null,
                  e.mandatMesos ? `mandat ${e.mandatMesos % 12 === 0 ? `${e.mandatMesos / 12} anys` : `${e.mandatMesos} mesos`}` : null,
                  e.reunioCadaDies ? `reunió cada ${e.reunioCadaDies} dies` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              }
              inicial={{ clau: "", nom: "", nivell: "LOCAL", membresImparell: false, constitueixAgrupacio: false }}
              camps={[
                campClau,
                campNom,
                { clau: "nivell", etiqueta: "Nivell", tipus: "select", opcions: opNivells },
                campOrdre,
                { clau: "composicio", etiqueta: "Composició", tipus: "textarea", nullable: true },
                { clau: "minMembres", etiqueta: "Mínim de membres", tipus: "number", nullable: true },
                { clau: "maxMembres", etiqueta: "Màxim de membres", tipus: "number", nullable: true },
                { clau: "membresImparell", etiqueta: "Nombre imparell de membres", tipus: "bool" },
                { clau: "mandatMesos", etiqueta: "Durada del mandat (mesos)", tipus: "number", nullable: true },
                { clau: "maxMandats", etiqueta: "Màxim de mandats", tipus: "number", nullable: true },
                { clau: "reunioCadaDies", etiqueta: "Reunió com a mínim cada (dies)", tipus: "number", nullable: true },
                { clau: "constitueixAgrupacio", etiqueta: "Constitueix agrupació", tipus: "bool" },
                { clau: "minAfiliats", etiqueta: "Mínim d'afiliats per constituir-lo", tipus: "number", nullable: true },
                campDesc,
                campRef,
              ]}
            />
          ) : seccio === "carrecs" ? (
            <EditorCataleg<AtlesTipusCarrec>
              cataleg="tipus-carrec"
              titol="Tipus de càrrec"
              descripcio="Càrrecs orgànics, electorals, institucionals i territorials (p. ex. Coordinador/a de districte a Barcelona)."
              elements={config.tipusCarrec}
              potEditar={potEditar}
              onConfig={setConfig}
              agrupa={(e) => CATEGORIA_CARREC[e.categoria]}
              resum={(e) => [e.nivells.length ? e.nivells.map((n) => NIVELL[n]).join(", ") : "Tots els nivells", e.multiple ? "múltiple" : null, e.electe ? "electe" : null, e.public ? "públic" : null].filter(Boolean).join(" · ")}
              inicial={{ clau: "", nom: "", categoria: "ORGANIC", nivells: [], electe: false, public: false, multiple: false }}
              camps={[
                campClau,
                campNom,
                { clau: "categoria", etiqueta: "Categoria", tipus: "select", opcions: opCategories },
                campOrdre,
                { clau: "nivells", etiqueta: "Nivells on s'aplica", tipus: "multiselect", opcions: opNivells, ajuda: "Cap seleccionat = tots" },
                { clau: "multiple", etiqueta: "Pot haver-n'hi més d'un (p. ex. Vocal)", tipus: "bool" },
                { clau: "electe", etiqueta: "És electe", tipus: "bool" },
                { clau: "public", etiqueta: "És un càrrec públic (nom visible)", tipus: "bool" },
                campDesc,
                campRef,
              ]}
            />
          ) : seccio === "quadres" ? (
            <QuadresMinims config={config} potEditar={potEditar} onConfig={setConfig} />
          ) : seccio === "candidatura" ? (
            <EditorCataleg<AtlesEstatCandidatura>
              cataleg="estats-candidatura"
              titol="Estats de candidatura"
              descripcio="Flux de designació (Estatuts art. 92 i 103): junta local → Comitè de Govern → impugnació (3 dies) → Junta Electoral de Zona → proclamació. Les transicions defineixen quins botons apareixen a cada estat."
              elements={config.estatsCandidatura}
              potEditar={potEditar}
              onConfig={setConfig}
              color={(e) => e.color}
              resum={(e) => (
                <>
                  {nomFase(e.fase)} · ordre {e.ordre}
                  {e.terminiDies ? ` · termini de ${e.terminiDies} dies` : ""}
                  {e.transicions.length > 0 && <> · passa a: {e.transicions.map((t) => config.estatsCandidatura.find((x) => x.clau === t)?.nom ?? t).join(", ")}</>}
                </>
              )}
              inicial={{ clau: "", nom: "", ordre: (config.estatsCandidatura.at(-1)?.ordre ?? 0) + 1, color: "#A3C2E6", fase: "PREPARACIO", transicions: [] }}
              camps={[
                campClau,
                campNom,
                campOrdre,
                { clau: "fase", etiqueta: "Fase", tipus: "select", opcions: FASES },
                { clau: "color", etiqueta: "Color", tipus: "color" },
                { clau: "terminiDies", etiqueta: "Termini de l'estat (dies)", tipus: "number", nullable: true, ajuda: "P. ex. 3 dies d'impugnació" },
                { clau: "transicions", etiqueta: "Transicions permeses", tipus: "multiselect", opcions: opEstatsCand },
                campDesc,
                campRef,
              ]}
            />
          ) : seccio === "alertes" ? (
            <ReglesAlerta config={config} potEditar={potEditar} onConfig={setConfig} />
          ) : (
            <Parametres config={config} potEditar={potEditar} onConfig={setConfig} />
          )}
        </div>
      </div>
    </div>
  );
}
