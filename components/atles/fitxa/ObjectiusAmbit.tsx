"use client";

/** Objectius d'un àmbit amb progrés calculat, data límit, edició i marcatge d'assolit. */

import { useEffect, useState } from "react";
import { CheckCircle2, Pencil, Plus, Target, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions } from "@/components/ui/MenuAccions";
import { ATLES_API, type AtlesFitxaAmbit, type AtlesObjectiu, type AtlesObjectiuCrea, type AtlesObjectiuTipus } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "./base/api";
import { eleccioActiva, useConfiguracio, useEleccions } from "./base/configuracio";
import { BarraProgres, Camp, Confirmacio, Dialeg, EstatBuit, Panell, Pill } from "./base/ui";
import { TIPUS_OBJECTIU, data, dies } from "./base/format";

export function ObjectiusAmbit({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  const toast = useToast();
  const potEditar = fitxa.permisos.atles === "EDIT" && fitxa.potEditar;
  const [editant, setEditant] = useState<AtlesObjectiu | "nou" | null>(null);
  const [esborra, setEsborra] = useState<AtlesObjectiu | null>(null);
  const { dades: config } = useConfiguracio();
  const estatPerOrdre = new Map((config?.estatsImplantacio ?? []).map((e) => [e.ordre, e.nom]));
  const valor = (o: AtlesObjectiu, n: number) => (o.tipus === "ESTAT_IMPLANTACIO" ? estatPerOrdre.get(n) ?? `Nivell ${n}` : o.tipus === "PERCENTATGE_VOT" ? `${n} %` : String(n));

  const marcaAssolit = async (o: AtlesObjectiu) => {
    try {
      await atlesFetch(ATLES_API.objectiu(o.id), { method: "PATCH", json: { assolit: !o.assolitAt } });
      toast.success(o.assolitAt ? "Objectiu reobert" : "Objectiu marcat com a assolit");
      recarrega();
    } catch (e) {
      toast.error(missatgeError(e));
    }
  };

  const ordenats = [...fitxa.objectius].sort((a, b) => Number(a.progres.assolit) - Number(b.progres.assolit) || (a.dataLimit ?? "9").localeCompare(b.dataLimit ?? "9"));

  return (
    <Panell
      titol={`Objectius (${fitxa.objectius.length})`}
      icona={Target}
      padding="p-0"
      accions={
        potEditar && (
          <Button size="sm" onClick={() => setEditant("nou")} className="min-h-[32px]">
            <Plus size={12} aria-hidden="true" />
            Nou objectiu
          </Button>
        )
      }
    >
      {ordenats.length === 0 ? (
        <div className="p-16">
          <EstatBuit compacte icona={Target} titol="Encara no hi ha objectius" text="Fixa què vols aconseguir aquí abans de les municipals: cap de llista, llista completa, òrgan constituït…" accio={potEditar ? <Button size="sm" onClick={() => setEditant("nou")}>Fixa el primer objectiu</Button> : undefined} />
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {ordenats.map((o) => {
            const to = o.progres.assolit ? "ok" : o.progres.vencut ? "error" : "marca";
            return (
              <li key={o.id} className="flex items-start gap-10 px-14 py-12">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-6">
                    <p className="text-[13px] font-semibold text-text-primary">{TIPUS_OBJECTIU[o.tipus]}</p>
                    {o.progres.assolit ? <Pill to="ok" icona={CheckCircle2}>Assolit</Pill> : o.progres.vencut ? <Pill to="error">Vençut</Pill> : null}
                  </div>
                  <div className="mt-6 flex items-center gap-10">
                    <BarraProgres valor={o.progres.pct} to={to} etiqueta={`Progrés: ${TIPUS_OBJECTIU[o.tipus]}`} textValor={`${o.progres.pct} %`} />
                    <span className="shrink-0 text-[12px] tabular-nums text-text-secondary">{o.progres.pct} %</span>
                  </div>
                  <p className="mt-4 text-[12px] text-text-secondary">
                    Actual: <strong className="font-semibold text-text-primary">{valor(o, o.progres.actual)}</strong> · Objectiu: <strong className="font-semibold text-text-primary">{valor(o, o.valorObjectiu)}</strong>
                    {o.dataLimit && (
                      <>
                        {" "}
                        · Data límit {data(o.dataLimit)}
                        {o.progres.diesRestants !== null && !o.progres.assolit && ` (${dies(o.progres.diesRestants)})`}
                      </>
                    )}
                  </p>
                  {o.notes && <p className="mt-4 text-[12px] text-text-tertiary">{o.notes}</p>}
                </div>
                {potEditar && (
                  <MenuAccions
                    label={`Accions de l'objectiu ${TIPUS_OBJECTIU[o.tipus]}`}
                    items={[
                      { id: "assolit", label: o.assolitAt ? "Reobre" : "Marca com a assolit", icon: <CheckCircle2 size={14} />, onSelect: () => marcaAssolit(o) },
                      { id: "edita", label: "Edita", icon: <Pencil size={14} />, onSelect: () => setEditant(o) },
                      { id: "esborra", label: "Esborra…", icon: <Trash2 size={14} />, tone: "danger", separat: true, onSelect: () => setEsborra(o) },
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <EditorObjectiu obert={!!editant} objectiu={editant === "nou" ? null : editant} ambitId={fitxa.ambit.id} esMunicipi={fitxa.ambit.tipus === "MUNICIPI"} onTanca={() => setEditant(null)} onDesat={recarrega} />
      <Confirmacio
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol="Esborra l'objectiu"
        text={`Vols esborrar l'objectiu «${esborra ? TIPUS_OBJECTIU[esborra.tipus] : ""}»? No es pot desfer.`}
        textBoto="Esborra"
        perillos
        onConfirma={async () => {
          if (!esborra) return;
          await atlesFetch(ATLES_API.objectiu(esborra.id), { method: "DELETE" });
          toast.success("Objectiu esborrat");
          recarrega();
        }}
      />
    </Panell>
  );
}

function EditorObjectiu({ obert, objectiu, ambitId, esMunicipi, onTanca, onDesat }: { obert: boolean; objectiu: AtlesObjectiu | null; ambitId: string; esMunicipi: boolean; onTanca: () => void; onDesat: () => void }) {
  const toast = useToast();
  const { dades: config } = useConfiguracio(obert);
  const { dades: eleccions } = useEleccions(obert);
  const [f, setF] = useState<AtlesObjectiuCrea>({ ambitId, tipus: "CAP_DE_LLISTA", valorObjectiu: 1 });
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!obert) return;
    setError(null);
    if (objectiu) setF({ ambitId, tipus: objectiu.tipus, valorObjectiu: objectiu.valorObjectiu, dataLimit: objectiu.dataLimit, eleccioId: objectiu.eleccioId, notes: objectiu.notes });
    else setF({ ambitId, tipus: esMunicipi ? "CAP_DE_LLISTA" : "ESTAT_IMPLANTACIO", valorObjectiu: 1, dataLimit: null, eleccioId: eleccions ? eleccioActiva(eleccions)?.id ?? null : null, notes: null });
  }, [obert, objectiu, ambitId, esMunicipi, eleccions]);

  const estats = (config?.estatsImplantacio ?? []).filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre);
  const binari = f.tipus === "CAP_DE_LLISTA" || f.tipus === "LLISTA_COMPLETA" || f.tipus === "ORGAN_CONSTITUIT";

  const desa = async () => {
    setEnviant(true);
    setError(null);
    try {
      const { ambitId: _a, ...patch } = f;
      if (objectiu) await atlesFetch(ATLES_API.objectiu(objectiu.id), { method: "PATCH", json: patch });
      else await atlesFetch(ATLES_API.objectius, { method: "POST", json: f });
      toast.success("Objectiu desat");
      onDesat();
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={objectiu ? "Edita l'objectiu" : "Nou objectiu"}
      descripcio="El progrés es calcula sol a partir de les dades de l'Atles."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Desa
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <Camp etiqueta="Què vols aconseguir" className="sm:col-span-2">
          {(p) => (
            <select {...p} value={f.tipus} onChange={(e) => setF({ ...f, tipus: e.target.value as AtlesObjectiuTipus, valorObjectiu: 1 })}>
              {(Object.keys(TIPUS_OBJECTIU) as AtlesObjectiuTipus[]).map((t) => (
                <option key={t} value={t}>
                  {TIPUS_OBJECTIU[t]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        {f.tipus === "ESTAT_IMPLANTACIO" ? (
          <Camp etiqueta="Estat mínim">
            {(p) => (
              <select {...p} value={f.valorObjectiu} onChange={(e) => setF({ ...f, valorObjectiu: Number(e.target.value) })}>
                {estats.map((e) => (
                  <option key={e.clau} value={e.ordre}>
                    {e.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        ) : !binari ? (
          <Camp etiqueta={f.tipus === "PERCENTATGE_VOT" ? "Percentatge" : "Quantitat"}>
            {(p) => <input {...p} type="number" min={0} step={f.tipus === "PERCENTATGE_VOT" ? 0.1 : 1} value={f.valorObjectiu} onChange={(e) => setF({ ...f, valorObjectiu: Number(e.target.value) })} />}
          </Camp>
        ) : null}
        <Camp etiqueta="Data límit">
          {(p) => <input {...p} type="date" value={f.dataLimit ?? ""} onChange={(e) => setF({ ...f, dataLimit: e.target.value || null })} />}
        </Camp>
        <Camp etiqueta="Elecció">
          {(p) => (
            <select {...p} value={f.eleccioId ?? ""} onChange={(e) => setF({ ...f, eleccioId: e.target.value || null })}>
              <option value="">Cap</option>
              {(eleccions ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Notes" className="sm:col-span-2">
          {(p) => <textarea {...p} rows={2} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value || null })} maxLength={2000} />}
        </Camp>
        {error && <p role="alert" className="sm:col-span-2 text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
