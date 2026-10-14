"use client";

/**
 * Pestanya "Candidatura" de la fitxa d'un municipi: cap de llista, flux de designació
 * (junta local → Comitè de Govern → impugnació → Junta Electoral de Zona), simulador i
 * editor de la llista (titulars i suplents) i historial. Si no n'hi ha, permet crear-la
 * per a l'elecció activa.
 */

import { useMemo, useState } from "react";
import { BadgeCheck, CalendarDays, Crown, History, ListOrdered, UserPlus, Vote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { reglaParitat } from "@/lib/atles-candidatura";
import { ATLES_API, type AtlesCandidaturaDetall, type AtlesCandidaturaPatch, type AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { atlesFetch, esConflicte, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { eleccioActiva, useConfiguracio, useEleccions } from "@/components/atles/fitxa/base/configuracio";
import { CercadorPersona } from "@/components/atles/fitxa/base/CercadorPersona";
import { Avis, Carregant, Dialeg, EstatBadge, EstatBuit, EstatError, Interruptor, Panell, Pill, SensePermis } from "@/components/atles/fitxa/base/ui";
import { data, dataHora, dies, nombre, relatiu } from "@/components/atles/fitxa/base/format";
import { FluxDesignacio } from "./FluxDesignacio";
import { SimuladorLlista } from "./SimuladorLlista";

export function CandidaturaAmbit({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  if (fitxa.permisos.candidatures === "NONE") return <SensePermis text="Cal el permís «Atles: candidatures» per veure la llista." />;
  if (!fitxa.candidatura) return <SenseCandidatura fitxa={fitxa} recarrega={recarrega} />;
  return <Detall fitxa={fitxa} candidaturaId={fitxa.candidatura.id} recarregaFitxa={recarrega} />;
}

function SenseCandidatura({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  const toast = useToast();
  const { dades: eleccions, error, recarrega: recEl } = useEleccions();
  const activa = eleccions ? eleccioActiva(eleccions) : null;
  const [creant, setCreant] = useState(false);
  const potEditar = fitxa.permisos.candidatures === "EDIT" && fitxa.potEditar;
  const crea = async () => {
    if (!activa) return;
    setCreant(true);
    try {
      await atlesFetch(ATLES_API.candidatures, { method: "POST", json: { eleccioId: activa.id, ambitId: fitxa.ambit.id } });
      toast.success("Candidatura creada");
      recarrega();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut crear la candidatura"));
    } finally {
      setCreant(false);
    }
  };
  if (error) return <EstatError error={error} onReintenta={recEl} />;
  return (
    <EstatBuit
      icona={ListOrdered}
      titol={activa ? `${fitxa.ambit.nom} encara no té candidatura per a les ${activa.nom}` : "No hi ha cap elecció activa"}
      text={
        activa ? (
          <>
            {fitxa.marcLegal && (
              <>
                El ple té {fitxa.marcLegal.ple} regidors: calen {fitxa.marcLegal.titularsMinimLegal} {fitxa.marcLegal.titularsMinimLegal === 1 ? "titular" : "titulars"}
                {fitxa.marcLegal.suplentsRecomanats ? ` i es recomanen ${fitxa.marcLegal.suplentsRecomanats} suplents` : ""}.{" "}
              </>
            )}
            Crea-la per començar a preparar la llista i seguir-ne la designació.
          </>
        ) : (
          "Crea o activa una elecció a «Eleccions» per poder preparar candidatures."
        )
      }
      accio={
        activa && potEditar ? (
          <Button onClick={crea} loading={creant}>
            Crea la candidatura
          </Button>
        ) : !activa ? (
          <a href="/atles/eleccions" className="text-[13px] font-semibold text-brand hover:underline">
            Ves a Eleccions
          </a>
        ) : undefined
      }
    />
  );
}

function Detall({ fitxa, candidaturaId, recarregaFitxa }: { fitxa: AtlesFitxaAmbit; candidaturaId: string; recarregaFitxa: () => void }) {
  const toast = useToast();
  const { dades: c, error, carregant, recarrega, posa } = useAtlesDades<AtlesCandidaturaDetall>(ATLES_API.candidatura(candidaturaId));
  const { dades: config } = useConfiguracio();
  const { dades: eleccions } = useEleccions();
  const [capObert, setCapObert] = useState(false);
  const potEditar = fitxa.permisos.candidatures === "EDIT" && fitxa.potEditar;

  const regla = useMemo(() => {
    const e = eleccions?.find((x) => x.id === c?.eleccio.id);
    if (e?.reglaParitat) return reglaParitat(e.reglaParitat);
    const p = config?.parametres.find((x) => x.clau === "paritat.regla");
    return p ? reglaParitat(p.valor) : null;
  }, [eleccions, config, c?.eleccio.id]);
  const taulaSuplents = useMemo(() => {
    const p = config?.parametres.find((x) => x.clau === "llista.suplentsRecomanats");
    return p && p.valor && typeof p.valor === "object" ? (p.valor as Record<string, number>) : undefined;
  }, [config]);

  if (!c && carregant) return <Carregant text="Carregant la candidatura…" files={6} />;
  if (!c) return <EstatError error={error} onReintenta={recarrega} titol="No s'ha pogut carregar la candidatura" />;

  const patch = async (cos: Omit<AtlesCandidaturaPatch, "revisio">, ok: string) => {
    try {
      const r = await atlesFetch<AtlesCandidaturaDetall>(ATLES_API.candidatura(c.id), { method: "PATCH", json: { revisio: c.revisio, ...cos } });
      posa(r);
      toast.success(ok);
      recarregaFitxa();
    } catch (e) {
      if (esConflicte(e)) {
        toast.error(missatgeError(e), { action: { label: "Torna a carregar", onClick: recarrega } });
      } else toast.error(missatgeError(e, "No s'ha pogut desar"));
      throw e;
    }
  };

  const diesEleccio = Math.ceil((new Date(c.eleccio.data).getTime() - Date.now()) / 86400000);
  const pobl = fitxa.ambit.poblacio;

  return (
    <div className="space-y-16">
      {error != null && <EstatError compacte error={error} onReintenta={recarrega} titol="No s'han pogut actualitzar les dades" />}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
        <Panell titol="Candidatura" icona={Vote} className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-8">
            <EstatBadge nom={c.estat.nom} color={c.estat.color} />
            <span className="inline-flex items-center gap-4 text-[12px] text-text-secondary">
              <CalendarDays size={12} aria-hidden="true" />
              {c.eleccio.nom} · {data(c.eleccio.data)} ({dies(diesEleccio)})
            </span>
            {c.marca && <Pill to="marca">{c.marca}</Pill>}
          </div>
          <div className="mt-14">
            <FluxDesignacio
              candidatura={c}
              estats={config?.estatsCandidatura ?? []}
              potEditar={potEditar}
              onTransicio={(estat, motiu) => patch({ estat, motiu: motiu || undefined }, "Estat de la candidatura actualitzat")}
            />
          </div>
          {pobl !== null && pobl > 30000 && (
            <div className="mt-14 rounded-small border border-border px-12 py-10">
              <Interruptor
                actiu={!!c.primaries}
                disabled={!potEditar}
                onChange={(v) => patch({ primaries: v }, v ? "Cap de llista per primàries" : "Sense primàries").catch(() => undefined)}
                etiqueta="Cap de llista escollit per primàries"
                descripcio={`Municipi de més de 30.000 habitants (${nombre(pobl)}): els estatuts permeten triar el cap de llista per primàries (art. 91).`}
              />
            </div>
          )}
        </Panell>

        <Panell titol="Cap de llista" icona={Crown}>
          {c.capDeLlista ? (
            <div>
              <p className="text-[15px] font-semibold text-text-primary">{c.capDeLlista.nom ?? "Persona (nom no visible)"}</p>
              <div className="mt-6 flex flex-wrap items-center gap-6">
                {c.capConfirmat ? <Pill to="ok" icona={BadgeCheck}>Confirmat</Pill> : <Pill to="avis">Provisional</Pill>}
                {c.dataDesignacio && <span className="text-[12px] text-text-secondary">Designat el {data(c.dataDesignacio)}</span>}
              </div>
              {potEditar && (
                <div className="mt-12 flex flex-wrap gap-8">
                  <Button size="sm" variant={c.capConfirmat ? "secondary" : "primary"} onClick={() => patch({ capConfirmat: !c.capConfirmat }, c.capConfirmat ? "Cap de llista marcat com a provisional" : "Cap de llista confirmat").catch(() => undefined)} className="min-h-[32px]">
                    {c.capConfirmat ? "Marca com a provisional" : "Confirma"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setCapObert(true)} className="min-h-[32px]">
                    Canvia
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <EstatBuit
              compacte
              icona={Crown}
              titol="Aquest municipi encara no té cap de llista"
              accio={
                potEditar ? (
                  <Button size="sm" onClick={() => setCapObert(true)}>
                    <UserPlus size={12} aria-hidden="true" />
                    Assigna&apos;n un
                  </Button>
                ) : undefined
              }
            />
          )}
        </Panell>
      </div>

      {c.candidatsOcults > 0 && <Avis to="neutre">Hi ha {c.candidatsOcults} candidats que no pots veure amb els teus permisos.</Avis>}

      <section aria-labelledby="titol-llista">
        <h2 id="titol-llista" className="mb-10 flex items-center gap-6 text-[15px] font-semibold text-text-primary">
          <ListOrdered size={16} className="text-brand" aria-hidden="true" />
          Llista i simulador
        </h2>
        <SimuladorLlista
          candidatura={c}
          poblacio={pobl}
          ambitId={fitxa.ambit.id}
          regla={regla}
          taulaSuplents={taulaSuplents}
          potEditar={potEditar}
          onDesat={(r) => {
            posa(r);
            recarregaFitxa();
          }}
          onConflicte={recarrega}
        />
      </section>

      <Panell titol="Historial de la candidatura" icona={History}>
        {c.historial.length === 0 ? (
          <p className="text-[12px] text-text-secondary">Encara no hi ha canvis d&apos;estat.</p>
        ) : (
          <ol className="space-y-8">
            {c.historial.map((h, i) => (
              <li key={i} className="text-[12px]">
                <span className="font-medium text-text-primary">
                  {h.estatAbans ? `${nomEstat(config?.estatsCandidatura, h.estatAbans)} → ` : ""}
                  {nomEstat(config?.estatsCandidatura, h.estatNou)}
                </span>
                <span className="text-text-secondary">
                  {" "}
                  · <time dateTime={h.data} title={dataHora(h.data)}>{relatiu(h.data)}</time>
                  {h.autor && ` · ${h.autor}`}
                </span>
                {h.motiu && <span className="block text-text-tertiary">{h.motiu}</span>}
              </li>
            ))}
          </ol>
        )}
      </Panell>

      <Dialeg obert={capObert} onTanca={() => setCapObert(false)} titol="Cap de llista" descripcio="El cap de llista passa a ocupar el número 1 quan deses la llista.">
        <CercadorPersona
          ambitId={fitxa.ambit.id}
          onTria={(p) => {
            setCapObert(false);
            patch({ capDeLlistaId: p.id, dataDesignacio: c.dataDesignacio ?? new Date().toISOString().slice(0, 10) }, `${p.nom} és el cap de llista`).catch(() => undefined);
          }}
        />
      </Dialeg>
    </div>
  );
}

function nomEstat(estats: Array<{ clau: string; nom: string }> | undefined, clau: string): string {
  return estats?.find((e) => e.clau === clau)?.nom ?? clau;
}
