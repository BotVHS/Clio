"use client";

/**
 * Detall d'una incidència de l'interventor: què fer (accions del catàleg), protesta generada
 * per copiar o llegir en veu alta, detalls opcionals (gravetat, nota, marques), fotos i fil
 * amb la coordinació. Funciona igual si la incidència encara és a la cua local.
 */

import { useEffect, useMemo, useState } from "react";
import { Camera, ImagePlus, Phone, ShieldAlert, Trash2 } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_FOTOS, DIAD_RUTES, type Gravetat } from "@/lib/diad-contracte";
import { ACCIONS, tipusIncidencia } from "@/lib/diad-incidencies";
import { plantillaPerIncidencia } from "@/lib/diad-plantilles";
import { useCamp, useCua } from "../ContextCamp";
import { PillEstatElement, PillGravetat, PillSortida, useRellotge } from "../comuns";
import { comprimeixFoto } from "../comprimeixFoto";
import { FilMissatges } from "../FilMissatges";
import { TextPlantilla } from "../TextPlantilla";
import { useElement } from "../useElement";
import { enllacosTelefon, fa, hora, mida, nouClientId } from "../format";
import { navega, useVista } from "../navegacio";
import { Avis, BotoCamp, CapcaleraPantalla, DialegConfirmacio, Esquelet, EstatError, Etiqueta, Targeta, classeBoto, useAvisos } from "../ui";
import { missatgeError } from "../api";

const GRAVETATS: Gravetat[] = ["BAIXA", "MITJANA", "ALTA", "CRITICA"];

export function IncidenciaDetall({ id }: { id: string }) {
  const { params } = useVista();
  const { assignacio } = useCamp();
  const { items, encua, elimina } = useCua();
  const { avisa } = useAvisos();
  const { local, serverId, element, error, carregant, recarrega } = useElement("INCIDENCIA", id);
  const ara = useRellotge();
  const [avisCritic, setAvisCritic] = useState(params.get("nova") === "1");
  const [esborra, setEsborra] = useState(false);
  const [processant, setProcessant] = useState(false);

  const codi = element?.codi ?? (local?.cos as { codi?: string } | undefined)?.codi ?? "";
  const tipus = tipusIncidencia(codi);
  const cosLocal = local?.cos as { descripcio?: string; ocorregudaAt?: string } | undefined;

  // Detalls ja demanats (encuats) per mostrar-los encara que no s'hagin enviat
  const detallsLocals = useMemo(() => {
    const out: { descripcio?: string; gravetat?: Gravetat; protestaFormulada?: boolean; consignadaActa?: boolean; reclamacioJE?: boolean } = {};
    for (const e of items.filter((x) => x.tipus === "incidencia-detalls" && x.ref?.incidencia === id)) Object.assign(out, e.cos);
    return out;
  }, [items, id]);

  const [descripcio, setDescripcio] = useState<string | null>(null);
  useEffect(() => {
    if (descripcio === null && (element || local)) setDescripcio(detallsLocals.descripcio ?? element?.descripcio ?? cosLocal?.descripcio ?? "");
  }, [descripcio, element, local, detallsLocals.descripcio, cosLocal?.descripcio]);

  const fotos = items.filter((e) => e.tipus === "incidencia-fotos" && e.ref?.incidencia === id);
  const gravetat = detallsLocals.gravetat ?? element?.gravetat ?? tipus?.gravetat ?? null;
  const marques = {
    protestaFormulada: detallsLocals.protestaFormulada ?? element?.protestaFormulada ?? false,
    consignadaActa: detallsLocals.consignadaActa ?? element?.consignadaActa ?? false,
    reclamacioJE: detallsLocals.reclamacioJE ?? element?.reclamacioJE ?? false,
  };
  const coord = assignacio?.coordinadors[0];
  const tel = enllacosTelefon(coord?.telefon);
  const critica = gravetat === "CRITICA";

  if (!local && !element) {
    if (carregant) return <Esquelet className="h-[200px]" />;
    return (
      <>
        <CapcaleraPantalla titol="Incidència" enrere="/incidencies" />
        <EstatError text={error ? missatgeError(error) : "No s'ha trobat aquesta incidència."} onReintenta={() => void recarrega()} />
      </>
    );
  }

  const urlDetalls = serverId ? DIAD_RUTES.public.incidencia(serverId) : DIAD_RUTES.public.incidencia("{id}");
  const desaDetalls = (canvis: Record<string, unknown>, missatge = "Detalls desats") => {
    void encua({
      id: nouClientId("incdet"),
      tipus: "incidencia-detalls",
      etiqueta: `Detalls · ${tipus?.titol.slice(0, 40) ?? "incidència"}`,
      metode: "PATCH",
      url: urlDetalls,
      cos: canvis,
      dependeixDe: serverId && !local ? undefined : local?.id,
      fusio: `incdet:${id}`,
      ref: { incidencia: id },
    });
    avisa(missatge, { to: "ok" });
  };

  const afegeixFotos = async (llista: FileList | null) => {
    if (!llista?.length) return;
    setProcessant(true);
    try {
      for (const f of Array.from(llista).slice(0, DIAD_FOTOS.maxPerPeticio)) {
        const c = await comprimeixFoto(f);
        await encua({
          id: nouClientId("incfoto"),
          tipus: "incidencia-fotos",
          etiqueta: `Foto de la incidència (${mida(c.blob.size)})`,
          metode: "POST",
          url: serverId ? DIAD_RUTES.public.incidenciaFotos(serverId) : DIAD_RUTES.public.incidenciaFotos("{id}"),
          multipart: { camps: [["sha256", c.sha256], ["capturatAt", c.capturatAt]], fitxers: [{ camp: "fotos", blob: c.blob, nom: "foto.jpg" }] },
          dependeixDe: serverId && !local ? undefined : local?.id,
          ref: { incidencia: id },
        });
        URL.revokeObjectURL(c.url);
      }
      avisa("Foto afegida a la cua d'enviament", { to: "ok" });
    } catch {
      avisa("No s'ha pogut processar la foto. Torna-ho a provar.", { to: "error" });
    } finally {
      setProcessant(false);
    }
  };

  const pl = plantillaPerIncidencia(codi);
  const ocorreguda = element?.ocorregudaAt ?? cosLocal?.ocorregudaAt ?? element?.createdAt;

  return (
    <>
      <CapcaleraPantalla titol="Incidència" subtitol={ocorreguda ? `${hora(ocorreguda)} · ${fa(ocorreguda, ara)}` : undefined} enrere="/incidencies" />

      <div className="flex flex-col gap-16">
        <Targeta className={critica ? "border-2 border-red-300" : ""}>
          <div className="flex flex-wrap items-center gap-6">
            <PillGravetat g={gravetat} />
            {element ? <PillEstatElement el={element} /> : local ? <PillSortida e={local} /> : null}
            {element && element.escalats > 0 && <span className="text-[12px] font-medium text-text-secondary">Escalada a {DIAD_ETIQUETES.nivell[element.nivellActual].toLowerCase()}</span>}
          </div>
          <h2 className="mt-8 text-[18px] font-bold leading-snug text-text-primary">{element?.titol ?? tipus?.titol ?? codi}</h2>
          {tipus && tipus.base !== "—" && <p className="mt-4 text-[13px] text-text-secondary">LOREG, art. {tipus.base}</p>}
          {element?.assignadaA && <p className="mt-6 text-[14px] text-text-primary">L&apos;està gestionant {element.assignadaA.nom}.</p>}
          {element?.resolucio && (
            <p className="mt-6 rounded-small bg-emerald-50 p-10 text-[14px] text-emerald-900">
              <span className="font-semibold">Resolució:</span> {element.resolucio}
            </p>
          )}
          {local && local.estat === "PENDENT" && (
            <BotoCamp mida="md" variant="fantasma" icona={Trash2} className="mt-8" onClick={() => setEsborra(true)}>
              Elimina-la (encara no s&apos;ha enviat)
            </BotoCamp>
          )}
        </Targeta>

        {tipus && (
          <Targeta>
            <Etiqueta as="h2">Què has de fer</Etiqueta>
            <ol className="mt-8 flex list-decimal flex-col gap-6 pl-20 text-[15px] text-text-primary">
              {tipus.accions.map((a) => (
                <li key={a}>{ACCIONS[a]}</li>
              ))}
            </ol>
            {tipus.notaAccio && <p className="mt-8 text-[14px] text-text-secondary">{tipus.notaAccio}</p>}
            {tel && (
              <a href={tel.tel} className={`${classeBoto(critica ? "perill" : "secundari", "lg", true)} mt-12`}>
                <Phone size={18} aria-hidden="true" />
                Truca {coord?.nom.split(" ")[0] ?? "el coordinador"}
              </a>
            )}
          </Targeta>
        )}

        {pl.plantillaId && (
          <Targeta>
            <Etiqueta as="h2" className="mb-8">
              Protesta per llegir o dictar
            </Etiqueta>
            <TextPlantilla id={pl.plantillaId} extra={{ descripcio: (descripcio || "").replace(/^Checklist [A-Z0-9-]+:\s*/, "") || pl.fragment || element?.titol || tipus?.titol, article: pl.article, tipusEscrit: "protesta" }} />
          </Targeta>
        )}

        <Targeta>
          <Etiqueta as="h2">Afegeix detalls (opcional)</Etiqueta>
          <fieldset className="mt-10">
            <legend className="mb-6 text-[14px] font-semibold text-text-primary">Gravetat</legend>
            <div className="grid grid-cols-2 gap-6 min-[420px]:grid-cols-4">
              {GRAVETATS.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={gravetat === g}
                  onClick={() => gravetat !== g && desaDetalls({ gravetat: g }, `Gravetat: ${DIAD_ETIQUETES.gravetat[g]}`)}
                  className={`min-h-[44px] rounded-small border-2 px-4 text-[13px] font-semibold ${
                    gravetat === g ? (g === "CRITICA" ? "border-red-600 bg-red-600 text-white" : g === "ALTA" ? "border-red-600 bg-red-50 text-red-700" : g === "MITJANA" ? "border-amber-500 bg-amber-50 text-amber-800" : "border-sky-600 bg-sky-50 text-sky-800") : "border-border bg-surface text-text-primary"
                  }`}
                >
                  {DIAD_ETIQUETES.gravetat[g]}
                </button>
              ))}
            </div>
          </fieldset>
          <label htmlFor="desc-inc" className="mt-14 block text-[14px] font-semibold text-text-primary">
            Què ha passat?
          </label>
          <p className="text-[12px] text-text-secondary">Qui, què, quan i quantes vegades. Mai noms ni números de cens de votants.</p>
          <textarea
            id="desc-inc"
            value={descripcio ?? ""}
            onChange={(e) => setDescripcio(e.target.value)}
            rows={3}
            maxLength={4000}
            className="mt-6 w-full rounded-small border-2 border-text-secondary/40 bg-surface p-10 text-[16px] focus:border-brand focus:outline-none"
          />
          <BotoCamp mida="lg" variant="secundari" className="mt-8" disabled={(descripcio ?? "") === (detallsLocals.descripcio ?? element?.descripcio ?? cosLocal?.descripcio ?? "")} onClick={() => desaDetalls({ descripcio: (descripcio ?? "").trim() }, "Nota desada")}>
            Desa la nota
          </BotoCamp>

          <div className="mt-14 flex flex-col gap-8">
            {(
              [
                ["protestaFormulada", "He fet la protesta a la mesa"],
                ["consignadaActa", "Consta a l'acta de sessió"],
                ["reclamacioJE", "S'ha de reclamar a la Junta Electoral"],
              ] as const
            ).map(([k, t]) => (
              <label key={k} className="flex min-h-[52px] cursor-pointer items-center gap-12 rounded-small border-2 border-border px-12">
                <input type="checkbox" checked={marques[k]} onChange={(e) => desaDetalls({ [k]: e.target.checked }, "Desat")} className="h-[24px] w-[24px] accent-[#0f4c81]" />
                <span className="text-[15px] font-medium text-text-primary">{t}</span>
              </label>
            ))}
          </div>
        </Targeta>

        <Targeta>
          <Etiqueta as="h2">Fotos</Etiqueta>
          <Avis to="avis" titol="Mai fotografiïs votants">
            Ni persones votant, ni la cabina, ni paperetes en mans d&apos;electors. Sí cartells, material o documents de la mesa.
          </Avis>
          {(fotos.length > 0 || (element?.fitxers ?? 0) > 0) && (
            <ul className="mt-10 flex flex-col gap-6">
              {element && element.fitxers > 0 && <li className="text-[14px] text-text-primary">{element.fitxers === 1 ? "1 foto rebuda" : `${element.fitxers} fotos rebudes`}</li>}
              {fotos
                .filter((f) => f.estat !== "ENVIAT")
                .map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-8 text-[14px]">
                    <span>{f.etiqueta}</span>
                    <PillSortida e={f} />
                  </li>
                ))}
            </ul>
          )}
          <label className={`${classeBoto("secundari", "lg", true)} mt-12 cursor-pointer ${processant ? "opacity-60" : ""}`}>
            <Camera size={18} aria-hidden="true" />
            {processant ? "S'està preparant…" : "Fes una foto"}
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={processant} onChange={(e) => void afegeixFotos(e.target.files).then(() => (e.target.value = ""))} />
          </label>
          <label className={`${classeBoto("fantasma", "md", true)} mt-6 cursor-pointer`}>
            <ImagePlus size={18} aria-hidden="true" />
            Tria de la galeria
            <input type="file" accept="image/*" multiple className="sr-only" disabled={processant} onChange={(e) => void afegeixFotos(e.target.files).then(() => (e.target.value = ""))} />
          </label>
        </Targeta>

        <Targeta>
          <Etiqueta as="h2" className="mb-10">
            Missatges amb la coordinació
          </Etiqueta>
          <FilMissatges tipus="incidencia" id={serverId} potRespondre={element ? element.permisos.respondre : !!serverId} rapides={["Ja està resolt", "Continua passant", "Necessito que vingui algú"]} />
        </Targeta>
      </div>

      <DialegConfirmacio
        obert={avisCritic && (critica || gravetat === "ALTA")}
        titol="Avisar el coordinador ara?"
        confirma={tel ? `Truca ${coord?.nom.split(" ")[0] ?? "el coordinador"}` : "Entesos"}
        cancella="Ara no"
        perill
        onCancella={() => setAvisCritic(false)}
        onConfirma={() => {
          setAvisCritic(false);
          if (tel) window.location.href = tel.tel;
        }}
      >
        <p className="flex items-start gap-8">
          <ShieldAlert size={20} className="mt-1 shrink-0 text-red-700" aria-hidden="true" />
          És una incidència {gravetat === "CRITICA" ? "crítica" : "greu"}: la coordinació ja l&apos;ha rebut{local?.estat === "PENDENT" ? " (o la rebrà quan hi hagi connexió)" : ""}, però una trucada és més ràpida.
        </p>
      </DialegConfirmacio>

      <DialegConfirmacio
        obert={esborra}
        titol="Vols eliminar aquesta incidència?"
        confirma="Elimina"
        perill
        onCancella={() => setEsborra(false)}
        onConfirma={() => {
          setEsborra(false);
          if (local) void elimina(local.id).then((ok) => (ok ? navega("/", { substitueix: true }) : avisa("Ja s'està enviant: no es pot eliminar.", { to: "error" })));
        }}
      >
        Encara no s&apos;ha enviat. També s&apos;eliminaran les fotos i els detalls que hi hagis afegit.
      </DialegConfirmacio>
    </>
  );
}
