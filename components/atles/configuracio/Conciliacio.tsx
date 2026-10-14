"use client";

/**
 * Conciliació de noms: textos de municipi de Jovent i dels espais municipals que no s'han
 * pogut vincular a un codi INE. Proposta automàtica (segura o per revisar) i assignació manual.
 */

import { useState } from "react";
import { Link2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesConciliacioPendent, type AtlesConciliacioResposta, type AtlesConciliacioResultat } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { CLASSE_CAMP, Carregant, EstatBuit, EstatError, Panell, Pill } from "@/components/atles/fitxa/base/ui";
import { nombre } from "@/components/atles/fitxa/base/format";

export function Conciliacio({ potEditar }: { potEditar: boolean }) {
  const toast = useToast();
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesConciliacioResposta>(ATLES_API.conciliacio);
  const [auto, setAuto] = useState(false);
  const segurs = (dades?.pendents ?? []).filter((p) => p.proposta?.segur).length;

  const aplicaAuto = async () => {
    setAuto(true);
    try {
      const r = await atlesFetch<AtlesConciliacioResultat>(ATLES_API.conciliacio, { method: "POST", json: { auto: true } });
      toast.success(`Vinculats: ${r.militantsJoves} militants joves i ${r.espais} espais`);
      recarrega();
    } catch (e) {
      toast.error(missatgeError(e));
    } finally {
      setAuto(false);
    }
  };

  return (
    <Panell
      titol="Conciliació de noms de municipi"
      icona={Link2}
      sub={dades ? `Ja vinculats: ${nombre(dades.resolts.militantsJoves)} militants joves i ${nombre(dades.resolts.espais)} espais municipals.` : undefined}
      padding="p-0"
      accions={
        potEditar &&
        segurs > 0 && (
          <Button size="sm" onClick={aplicaAuto} loading={auto} className="min-h-[32px]">
            {!auto && <Wand2 size={12} aria-hidden="true" />}
            Aplica les {segurs} propostes segures
          </Button>
        )
      }
    >
      {carregant && !dades ? (
        <div className="p-12">
          <Carregant files={4} />
        </div>
      ) : error && !dades ? (
        <div className="p-12">
          <EstatError error={error} onReintenta={recarrega} />
        </div>
      ) : !dades?.pendents.length ? (
        <div className="p-16">
          <EstatBuit compacte icona={Link2} titol="Tot vinculat" text="No hi ha cap text de municipi pendent de conciliar." />
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {dades.pendents.map((p) => (
            <Pendent key={`${p.origen}:${p.text}`} p={p} potEditar={potEditar} onFet={recarrega} />
          ))}
        </ul>
      )}
    </Panell>
  );
}

function Pendent({ p, potEditar, onFet }: { p: AtlesConciliacioPendent; potEditar: boolean; onFet: () => void }) {
  const toast = useToast();
  const opcions = [...(p.proposta ? [{ ine: p.proposta.ine, nom: p.proposta.nom }] : []), ...p.candidats.filter((c) => c.ine !== p.proposta?.ine)];
  const [ine, setIne] = useState(opcions[0]?.ine ?? "");
  const [manual, setManual] = useState("");
  const [desant, setDesant] = useState(false);
  const desa = async () => {
    const codi = (manual.trim() || ine).trim();
    if (!/^\d{5}$/.test(codi)) return toast.error("Indica un codi INE de 5 xifres");
    setDesant(true);
    try {
      await atlesFetch(ATLES_API.conciliacio, { method: "POST", json: { assignacions: [{ origen: p.origen, text: p.text, ine: codi, desaSinonim: true }] } });
      toast.success(`«${p.text}» vinculat`);
      onFet();
    } catch (e) {
      toast.error(missatgeError(e));
    } finally {
      setDesant(false);
    }
  };
  return (
    <li className="flex flex-col md:flex-row md:items-center gap-10 px-14 py-10">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-text-primary">«{p.text}»</p>
        <p className="mt-2 text-[12px] text-text-secondary">
          {p.origen === "MILITANT_JOVE" ? "Jovent" : "Espai municipal"} · {nombre(p.registres)} {p.registres === 1 ? "registre" : "registres"}
          {p.comarca && ` · comarca indicada: ${p.comarca}`}
        </p>
        {p.proposta && (
          <div className="mt-4">
            <Pill to={p.proposta.segur ? "ok" : "avis"}>
              Proposta: {p.proposta.nom} ({p.proposta.ine}) · {p.proposta.metode.toLowerCase()}
              {p.proposta.segur ? "" : " · cal revisar"}
            </Pill>
          </div>
        )}
      </div>
      {potEditar && (
        <div className="flex flex-wrap items-center gap-6 shrink-0">
          {opcions.length > 0 && (
            <select aria-label={`Municipi per a «${p.text}»`} value={ine} onChange={(e) => setIne(e.target.value)} className={`${CLASSE_CAMP} w-[200px]`}>
              {opcions.map((o) => (
                <option key={o.ine} value={o.ine}>
                  {o.nom} ({o.ine})
                </option>
              ))}
            </select>
          )}
          <input aria-label={`Codi INE manual per a «${p.text}»`} placeholder="INE manual" inputMode="numeric" maxLength={5} value={manual} onChange={(e) => setManual(e.target.value.replace(/\D/g, ""))} className={`${CLASSE_CAMP} w-[110px]`} />
          <Button size="sm" onClick={desa} loading={desant} className="min-h-[36px]">
            Vincula
          </Button>
        </div>
      )}
    </li>
  );
}
