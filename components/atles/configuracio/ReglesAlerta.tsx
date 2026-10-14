"use client";

/**
 * Regles d'alerta: activar/desactivar, notificar, severitat i paràmetres (llindars, dies…).
 * Sembrades amb els Estatuts del 2024; totes personalitzables.
 */

import { useEffect, useMemo, useState } from "react";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesCatalegResposta, type AtlesConfiguracio, type AtlesReglaAlerta, type AtlesSeveritat } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "@/components/atles/fitxa/base/api";
import { invalidaConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { CLASSE_CAMP, Interruptor, Panell, Pill, SeveritatPill, Segmentat } from "@/components/atles/fitxa/base/ui";
import { SEVERITAT } from "@/components/atles/fitxa/base/format";

/** Etiquetes llegibles dels paràmetres coneguts. */
const ETIQUETA_PARAM: Record<string, string> = {
  diesAvis: "Dies d'avís previ",
  diesCritic: "Dies per passar a crític",
  minAfiliats: "Mínim d'afiliats",
  nomesAmbPresencia: "Només on hi ha presència",
  llindar: "Llindar d'habitants",
  mesosMin: "Mesos mínims de militància",
  maxim: "Màxim de càrrecs",
  mandatMax: "Mandat màxim",
  estats: "Estats de candidatura",
  prioritats: "Prioritats",
  dies: "Dies",
  ordreMin: "Estat mínim (ordre)",
  diaLimit: "Dia límit després de la convocatòria",
};

export function ReglesAlerta({ config, potEditar, onConfig }: { config: AtlesConfiguracio; potEditar: boolean; onConfig: (c: AtlesConfiguracio) => void }) {
  const [filtre, setFiltre] = useState<"TOTES" | "ACTIVES" | "INACTIVES">("TOTES");
  const regles = useMemo(
    () =>
      [...config.reglesAlerta]
        .filter((r) => filtre === "TOTES" || (filtre === "ACTIVES" ? r.activa : !r.activa))
        .sort((a, b) => a.ordre - b.ordre),
    [config.reglesAlerta, filtre]
  );
  return (
    <Panell
      titol={`Regles d'alerta (${config.reglesAlerta.filter((r) => r.activa).length} actives de ${config.reglesAlerta.length})`}
      icona={BellRing}
      sub="Cada regla genera alertes quan es compleix. Desactiva les que no apliquin a la vostra realitat (p. ex. la presidència de vegueria)."
      padding="p-0"
      accions={
        <Segmentat
          etiqueta="Filtra les regles"
          valor={filtre}
          onChange={setFiltre}
          opcions={[
            { id: "TOTES", label: "Totes" },
            { id: "ACTIVES", label: "Actives" },
            { id: "INACTIVES", label: "Inactives" },
          ]}
        />
      }
    >
      <ul className="divide-y divide-border">
        {regles.map((r) => (
          <Regla key={r.id} r={r} potEditar={potEditar} onConfig={onConfig} estatsCandidatura={config.estatsCandidatura.map((e) => ({ valor: e.clau, text: e.nom }))} />
        ))}
      </ul>
    </Panell>
  );
}

function Regla({ r, potEditar, onConfig, estatsCandidatura }: { r: AtlesReglaAlerta; potEditar: boolean; onConfig: (c: AtlesConfiguracio) => void; estatsCandidatura: Array<{ valor: string; text: string }> }) {
  const toast = useToast();
  const [params, setParams] = useState<Record<string, unknown>>(r.parametres);
  const [desant, setDesant] = useState(false);
  useEffect(() => setParams(r.parametres), [r.parametres]);
  const canviat = JSON.stringify(params) !== JSON.stringify(r.parametres);

  const patch = async (cos: Partial<Pick<AtlesReglaAlerta, "activa" | "notificar" | "severitat" | "parametres">>, ok: string) => {
    setDesant(true);
    try {
      const res = await atlesFetch<AtlesCatalegResposta>(ATLES_API.catalegElement("regles-alerta", r.id), { method: "PATCH", json: cos });
      invalidaConfiguracio(res.configuracio);
      onConfig(res.configuracio);
      toast.success(ok);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setDesant(false);
    }
  };

  const claus = Object.keys(params);
  return (
    <li className={`px-14 py-12 ${r.activa ? "" : "bg-background/70"}`}>
      <div className="flex flex-col md:flex-row md:items-start gap-10">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-6">
            <p className={`text-[13px] font-semibold ${r.activa ? "text-text-primary" : "text-text-secondary"}`}>{r.nom}</p>
            <SeveritatPill severitat={r.severitat} />
            {r.refEstatuts && <Pill to="marca">{r.refEstatuts}</Pill>}
            {!r.implementada && <Pill to="avis" title="Regla nova sense lògica al codi: no genera alertes">Sense implementació</Pill>}
          </div>
          {r.descripcio && <p className="mt-4 text-[12px] text-text-secondary leading-snug">{r.descripcio}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-12 shrink-0">
          <select aria-label={`Severitat de ${r.nom}`} disabled={!potEditar || desant} value={r.severitat} onChange={(e) => patch({ severitat: e.target.value as AtlesSeveritat }, "Severitat desada")} className="min-h-[32px] rounded-small border border-border bg-surface px-8 text-[12px]">
            {(Object.keys(SEVERITAT) as AtlesSeveritat[]).map((s) => (
              <option key={s} value={s}>
                {SEVERITAT[s]}
              </option>
            ))}
          </select>
          <Interruptor actiu={r.notificar} disabled={!potEditar || desant || !r.activa} onChange={(v) => patch({ notificar: v }, v ? "Notificarà les alertes noves" : "Sense notificacions")} etiqueta="Notifica" descripcio="" />
          <Interruptor actiu={r.activa} disabled={!potEditar || desant} onChange={(v) => patch({ activa: v }, v ? "Regla activada" : "Regla desactivada")} etiqueta="Activa" descripcio="" />
        </div>
      </div>
      {claus.length > 0 && (
        <div className="mt-10 flex flex-wrap items-end gap-10">
          {claus.map((k) => {
            const v = params[k];
            const label = ETIQUETA_PARAM[k] ?? k;
            if (typeof v === "boolean") return <Interruptor key={k} actiu={v} disabled={!potEditar} onChange={(x) => setParams({ ...params, [k]: x })} etiqueta={label} descripcio="" />;
            if (typeof v === "number")
              return (
                <label key={k} className="flex flex-col gap-4 text-[11px] text-text-secondary">
                  {label}
                  <input type="number" disabled={!potEditar} value={v} onChange={(e) => setParams({ ...params, [k]: Number(e.target.value) })} className={`${CLASSE_CAMP} w-[120px]`} />
                </label>
              );
            if (Array.isArray(v) && k === "estats")
              return (
                <fieldset key={k} className="text-[11px] text-text-secondary">
                  <legend>{label}</legend>
                  <div className="mt-4 flex flex-wrap gap-4">
                    {estatsCandidatura.map((o) => {
                      const on = (v as string[]).includes(o.valor);
                      return (
                        <button key={o.valor} type="button" disabled={!potEditar} aria-pressed={on} onClick={() => setParams({ ...params, [k]: on ? (v as string[]).filter((x) => x !== o.valor) : [...(v as string[]), o.valor] })} className={`min-h-[28px] rounded-pill border px-8 text-[11px] ${on ? "border-brand bg-brand-light text-brand font-semibold" : "border-border text-text-secondary"}`}>
                          {o.text}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            return (
              <label key={k} className="flex flex-col gap-4 text-[11px] text-text-secondary">
                {label}
                <input
                  disabled={!potEditar}
                  value={Array.isArray(v) ? (v as unknown[]).join(", ") : String(v ?? "")}
                  onChange={(e) => setParams({ ...params, [k]: Array.isArray(v) ? e.target.value.split(",").map((s) => s.trim()).filter(Boolean) : e.target.value })}
                  className={`${CLASSE_CAMP} w-[220px]`}
                />
              </label>
            );
          })}
          {potEditar && canviat && (
            <div className="flex gap-6">
              <Button size="sm" variant="secondary" onClick={() => setParams(r.parametres)} disabled={desant}>
                Desfés
              </Button>
              <Button size="sm" onClick={() => patch({ parametres: params }, "Paràmetres desats")} loading={desant}>
                Desa els paràmetres
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
