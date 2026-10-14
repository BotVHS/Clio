"use client";

/**
 * Guia legal ràpida «Què puc fer si…» (lib/diad-guia.ts): cerca local (funciona sense
 * connexió), fitxes amb passos, base legal i accions directes (incidència, plantilla, trucada).
 */

import { useMemo, useState } from "react";
import { BookOpen, ChevronRight, FileText, Phone, Search, Siren, Vote } from "lucide-react";
import { AVIS_GUIA, DATA_REVISIO_GUIA, GUIA, PRINCIPIS, cercaGuia } from "@/lib/diad-guia";
import { plantilla } from "@/lib/diad-plantilles";
import { useCamp } from "../ContextCamp";
import { enllacosTelefon } from "../format";
import { EnllacCamp, navega } from "../navegacio";
import { BotoCamp, CapcaleraPantalla, EstatBuit, Etiqueta, Targeta, classeBoto } from "../ui";

export function Guia({ id }: { id: string | null }) {
  const [q, setQ] = useState("");
  const llista = useMemo(() => cercaGuia(q), [q]);
  const fitxa = id ? GUIA.find((f) => f.id === id) : null;
  if (id && fitxa) return <Fitxa id={id} />;
  if (id && !fitxa) return <EstatBuit icona={BookOpen} titol="No hem trobat aquesta fitxa" />;

  return (
    <>
      <CapcaleraPantalla titol="Què puc fer si…" subtitol="Guia ràpida per a interventors i apoderats" />
      <div className="relative mb-12">
        <Search size={18} className="pointer-events-none absolute left-12 top-1/2 -translate-y-1/2 text-text-secondary" aria-hidden="true" />
        <label htmlFor="cerca-guia" className="sr-only">
          Cerca a la guia
        </label>
        <input id="cerca-guia" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca: «paperetes», «acta», «expulsen»…" className="h-[48px] w-full rounded-small border-2 border-text-secondary/40 bg-surface pl-40 pr-12 text-[16px] focus:border-brand focus:outline-none" />
      </div>
      <nav aria-label="Fitxes de la guia">
        {llista.length === 0 ? (
          <p className="text-[14px] text-text-secondary">Cap fitxa coincideix. Prova amb una altra paraula o pregunta al coordinador.</p>
        ) : (
          <ul className="overflow-hidden rounded-card border border-border bg-surface">
            {llista.map((f) => (
              <li key={f.id} className="border-b border-border last:border-b-0">
                <EnllacCamp a={`/guia/${f.id}`} className="flex min-h-[56px] items-center gap-10 px-14 py-8 text-[15px] font-semibold text-text-primary hover:bg-background">
                  <span className="flex-1">{f.titol}</span>
                  <ChevronRight size={18} className="text-text-secondary" aria-hidden="true" />
                </EnllacCamp>
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="mt-16 grid grid-cols-2 gap-12">
        <EnllacCamp a="/papereta" className={classeBoto("secundari", "lg")}>
          <Vote size={18} aria-hidden="true" />
          És vàlida?
        </EnllacCamp>
        <EnllacCamp a="/plantilla" className={classeBoto("secundari", "lg")}>
          <FileText size={18} aria-hidden="true" />
          Plantilles
        </EnllacCamp>
      </div>

      <section className="mt-24" aria-labelledby="principis">
        <Etiqueta as="h2">
          <span id="principis">Principis bàsics</span>
        </Etiqueta>
        <div className="mt-8 flex flex-col gap-8">
          {PRINCIPIS.map((p) => (
            <details key={p.titol} className="rounded-card border border-border bg-surface">
              <summary className="flex min-h-[52px] cursor-pointer items-center px-14 text-[15px] font-semibold text-text-primary">{p.titol}</summary>
              <p className="border-t border-border px-14 py-10 text-[14px] leading-relaxed text-text-primary">{p.text}</p>
            </details>
          ))}
        </div>
      </section>
      <p className="mt-16 text-[12px] text-text-secondary">
        {AVIS_GUIA} Darrera revisió: {DATA_REVISIO_GUIA.split("-").reverse().join("/")}.
      </p>
    </>
  );
}

function Fitxa({ id }: { id: string }) {
  const { assignacio } = useCamp();
  const f = GUIA.find((x) => x.id === id)!;
  const coord = assignacio?.coordinadors.find((c) => c.telefon);
  const tel = enllacosTelefon(coord?.telefon);
  const pl = f.plantilla ? plantilla(f.plantilla) : null;
  return (
    <>
      <CapcaleraPantalla titol={f.titol} enrere="/guia" />
      <div className="flex flex-col gap-16">
        <Targeta className="border-brand/30 bg-brand-light">
          <p className="text-[16px] font-medium leading-relaxed text-text-primary">{f.dret}</p>
        </Targeta>
        <section aria-labelledby="passos">
          <Etiqueta as="h2">
            <span id="passos">Què has de fer</span>
          </Etiqueta>
          <ol className="mt-8 flex flex-col gap-10">
            {f.passos.map((p, i) => (
              <li key={p} className="flex gap-12">
                <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-pill bg-brand text-[14px] font-bold text-white" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="pt-2 text-[15px] leading-relaxed text-text-primary">{p}</span>
              </li>
            ))}
          </ol>
        </section>
        <p className="text-[13px] text-text-secondary">Base legal: {f.base}</p>
        <div className="flex flex-col gap-12">
          {f.incidencia && (
            <BotoCamp ample variant="perill" icona={Siren} onClick={() => navega(`/incidencia/nova?codi=${encodeURIComponent(f.incidencia!)}`)}>
              Registra la incidència
            </BotoCamp>
          )}
          {pl && (
            <BotoCamp ample variant="secundari" icona={FileText} onClick={() => navega(`/plantilla/${pl.id}`)}>
              {pl.titol.ca}
            </BotoCamp>
          )}
          {tel && (
            <a href={tel.tel} className={classeBoto("secundari", "xl", true)}>
              <Phone size={20} aria-hidden="true" />
              Truca {coord?.nom.split(" ")[0]}
            </a>
          )}
        </div>
        <p className="text-[12px] text-text-secondary">{AVIS_GUIA}</p>
      </div>
    </>
  );
}
