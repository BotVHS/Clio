"use client";

/**
 * Pestanya «Idea i context»: el brief (objectiu, instruccions per a la IA,
 * tema, àmbits, etiquetes, signants, grups conjunts, urgència, ple vinculat)
 * i tot el context que rebrà la IA.
 */

import { Lightbulb, UserPlus } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { controlCls, labelCls } from "@/components/municipi/tauler/ui";
import { usePreparacions } from "@/components/municipi/preparacio/usePreparacio";
import { dataCurta } from "@/components/municipi/preparacio/ui";
import { normalitzaEtiquetes } from "@/lib/municipi-coneixement-api";
import { XipsInput } from "@/components/municipi/coneixement/editors";
import { nomGrup } from "@/components/municipi/coneixement/ui";
import { useMocioCtx } from "./context";
import { CampAutodesa } from "./camps";
import { ContextMocio } from "./ContextMocio";

export function TabIdea() {
  const { m, potEditar, desa } = useMocioCtx();
  const preps = usePreparacions();
  const altresGrups = m.grups.filter((g) => !g.propi).map((g) => `Grup Municipal ${g.nom}`);

  const afegeixSignant = (nom: string) => {
    const actuals = (m.signants ?? "").split(/,\s*|\s+i\s+/).map((s) => s.trim()).filter(Boolean);
    if (actuals.includes(nom)) return;
    const nous = [...actuals, nom];
    void desa({ signants: nous.length > 1 ? `${nous.slice(0, -1).join(", ")} i ${nous[nous.length - 1]}` : nous[0] });
  };

  return (
    <div className="grid gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
      <Seccio id="mocio-brief" titol="La idea" icon={<Lightbulb size={14} />} subtitol="El punt de partida de la IA. Es desa sol en sortir de cada camp.">
        <div className="space-y-14">
          <CampAutodesa
            label="Objectiu polític"
            valor={m.objectiu}
            onDesa={(objectiu) => desa({ objectiu })}
            multiline
            rows={5}
            maxLength={5000}
            disabled={!potEditar}
            placeholder="Què volem aconseguir, per què ara i a qui afecta."
          />
          <CampAutodesa
            label="Instruccions per a la IA"
            valor={m.instruccions}
            onDesa={(instruccions) => desa({ instruccions })}
            multiline
            rows={4}
            maxLength={5000}
            disabled={!potEditar}
            placeholder="To, extensió, dades que cal citar, línies vermelles, a qui instar…"
            hint="S'apliquen a totes les operacions d'IA d'aquesta moció."
          />
          {m.tipus === "URGENCIA" && (
            <CampAutodesa
              label="Justificació de la urgència"
              valor={m.justificacioUrgencia}
              onDesa={(justificacioUrgencia) => desa({ justificacioUrgencia })}
              multiline
              rows={3}
              maxLength={3000}
              disabled={!potEditar}
              hint="Cal majoria absoluta per admetre-la: explica per què no pot esperar al ple següent."
            />
          )}
          <div className="grid gap-12 sm:grid-cols-2">
            <CampAutodesa label="Tema" valor={m.tema} onDesa={(tema) => desa({ tema })} maxLength={80} disabled={!potEditar} placeholder="P. ex. Seguretat" />
            <label className="block min-w-0">
              <span className={labelCls}>Ple en preparació</span>
              <select
                value={m.preparacioId ?? ""}
                disabled={!potEditar || preps.isLoading}
                onChange={(e) => {
                  const id = e.target.value || null;
                  const p = id ? preps.data?.find((x) => x.id === id) : null;
                  void desa({ preparacioId: id, ...(p?.dataPle && !m.dataPle ? { dataPle: p.dataPle.slice(0, 10) } : {}) }, id ? "Vinculada al ple" : "Desvinculada del ple");
                }}
                className={controlCls}
              >
                <option value="">Cap</option>
                {(preps.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.titol}
                    {p.dataPle ? ` (${dataCurta(p.dataPle)})` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <XipsInput
            label="Àmbits"
            valor={m.ambits}
            onChange={(ambits) => void desa({ ambits })}
            disabled={!potEditar}
            placeholder="P. ex. civisme, comerç"
            suggeriments={["seguretat", "habitatge", "civisme", "comerç", "mobilitat", "llengua", "fiscalitat", "serveis socials", "urbanisme", "medi ambient", "cultura", "educació"]}
          />
          <XipsInput
            label="Etiquetes"
            valor={m.etiquetes}
            onChange={(etiquetes) => void desa({ etiquetes: normalitzaEtiquetes(etiquetes) })}
            normalitza={(s) => s.trim().toLowerCase()}
            disabled={!potEditar}
          />
          <div className="space-y-6">
            <CampAutodesa
              label="Signants"
              valor={m.signants}
              onDesa={(signants) => desa({ signants })}
              maxLength={300}
              disabled={!potEditar}
              placeholder="Regidor/a que la signa i la defensa"
            />
            {potEditar && m.regidorsPropis.length > 0 && (
              <div className="flex flex-wrap items-center gap-6">
                <span className="text-[11px] text-text-tertiary">Afegeix:</span>
                {m.regidorsPropis.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => afegeixSignant(r.nom)}
                    className="inline-flex items-center gap-4 min-h-[28px] px-8 rounded-pill border border-border bg-surface text-[11px] text-text-secondary hover:text-brand hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                  >
                    <UserPlus size={11} aria-hidden /> {r.nom}
                    {r.portaveu && <span className="text-[9px] font-bold uppercase text-brand">portaveu</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {(m.tipus === "CONJUNTA" || m.grupsConjunts.length > 0) && (
            <XipsInput
              label="Grups que la presenten conjuntament"
              valor={m.grupsConjunts}
              onChange={(grupsConjunts) => void desa({ grupsConjunts })}
              suggeriments={altresGrups}
              disabled={!potEditar}
              placeholder="P. ex. Grup Municipal de Junts"
              hint={m.grups.length ? `Grups del ple: ${m.grups.filter((g) => !g.propi).map(nomGrup).join(", ")}` : undefined}
            />
          )}
        </div>
      </Seccio>

      <ContextMocio />
    </div>
  );
}
