"use client";

/**
 * Activitat d'un àmbit: notes, reunions, contactes, actes, incidències i tasques, en
 * cronologia. Pròxima acció amb venciment, marcar com a feta, notes privades.
 */

import { useEffect, useState } from "react";
import { Activity, CalendarCheck, CheckCircle2, Circle, Lock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { ATLES_API, type AtlesActivitat, type AtlesActivitatCrea, type AtlesActivitatTipus, type AtlesActivitatsLlista, type AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { ambParams, atlesFetch, missatgeError, useAtlesDades } from "./base/api";
import { Camp, Carregant, Confirmacio, Dialeg, EstatBuit, EstatError, Interruptor, Panell, Pill, Segmentat } from "./base/ui";
import { TIPUS_ACTIVITAT, data, dataHora, relatiu } from "./base/format";

type Filtre = "totes" | "NOTA" | "REUNIO" | "pendents";

export function ActivitatAmbit({ fitxa, recarrega: recarregaFitxa, organId, titol }: { fitxa: AtlesFitxaAmbit; recarrega?: () => void; organId?: string; titol?: string }) {
  const toast = useToast();
  const [filtre, setFiltre] = useState<Filtre>("totes");
  const url = ambParams(ATLES_API.activitats, {
    ambit: fitxa.ambit.id,
    organ: organId,
    tipus: filtre === "NOTA" || filtre === "REUNIO" ? filtre : null,
    pendents: filtre === "pendents",
    limit: 100,
  });
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesActivitatsLlista>(url);
  const [nova, setNova] = useState(false);
  const [esborra, setEsborra] = useState<AtlesActivitat | null>(null);
  const potEditar = fitxa.permisos.atles === "EDIT" && fitxa.potEditar;
  const refresca = () => {
    recarrega();
    recarregaFitxa?.();
  };

  const canviaFeta = async (a: AtlesActivitat) => {
    try {
      await atlesFetch(ATLES_API.activitat(a.id), { method: "PATCH", json: { feta: !a.feta } });
      refresca();
    } catch (e) {
      toast.error(missatgeError(e));
    }
  };

  const llista = dades?.activitats ?? [];

  return (
    <Panell
      titol={titol ?? "Activitat i notes"}
      icona={Activity}
      padding="p-0"
      accions={
        potEditar && (
          <Button size="sm" onClick={() => setNova(true)} className="min-h-[32px]">
            <Plus size={12} aria-hidden="true" />
            {organId ? "Registra una reunió" : "Nova entrada"}
          </Button>
        )
      }
    >
      {!organId && (
        <div className="px-12 pt-12">
          <Segmentat<Filtre>
            etiqueta="Filtra l'activitat"
            valor={filtre}
            onChange={setFiltre}
            opcions={[
              { id: "totes", label: "Totes" },
              { id: "NOTA", label: "Notes" },
              { id: "REUNIO", label: "Reunions" },
              { id: "pendents", label: "Pendents" },
            ]}
          />
        </div>
      )}
      <div className="p-12">
        {carregant && !dades ? (
          <Carregant files={4} />
        ) : error && !dades ? (
          <EstatError error={error} onReintenta={recarrega} />
        ) : llista.length === 0 ? (
          <EstatBuit
            compacte
            icona={CalendarCheck}
            titol={filtre === "pendents" ? "Cap acció pendent" : organId ? "Encara no hi ha reunions registrades" : "Encara no hi ha activitat registrada"}
            text={organId ? "Els estatuts demanen reunions periòdiques: registra-les per mantenir el seguiment." : "Registra reunions, contactes i notes per saber com evoluciona el territori."}
            accio={potEditar ? <Button size="sm" onClick={() => setNova(true)}>{organId ? "Registra la primera reunió" : "Afegeix la primera"}</Button> : undefined}
          />
        ) : (
          <ol className="space-y-10">
            {llista.map((a) => {
              const items: ItemMenu[] = [];
              if (potEditar && (a.properaAccio || a.venciment || a.tipus === "TASCA")) items.push({ id: "feta", label: a.feta ? "Marca com a pendent" : "Marca com a feta", icon: <CheckCircle2 size={14} />, onSelect: () => canviaFeta(a) });
              if (potEditar && a.propia) items.push({ id: "esborra", label: "Esborra…", icon: <Trash2 size={14} />, tone: "danger", separat: items.length > 0, onSelect: () => setEsborra(a) });
              const vencuda = a.venciment && !a.feta && a.venciment < new Date().toISOString().slice(0, 10);
              return (
                <li key={a.id} className="rounded-small border border-border px-12 py-10">
                  <div className="flex items-start gap-8">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-6">
                        <Pill to={a.tipus === "INCIDENCIA" ? "avis" : a.tipus === "REUNIO" ? "curs" : "neutre"}>{TIPUS_ACTIVITAT[a.tipus]}</Pill>
                        {a.privada && (
                          <Pill icona={Lock} title="Visible només amb el permís de persones">
                            Privada
                          </Pill>
                        )}
                        {a.titol && <p className="text-[13px] font-semibold text-text-primary">{a.titol}</p>}
                      </div>
                      {a.text ? (
                        <p className="mt-6 text-[13px] text-text-primary whitespace-pre-line leading-relaxed">{a.text}</p>
                      ) : (
                        <p className="mt-6 text-[12px] italic text-text-tertiary">Contingut privat: cal el permís de persones per llegir-lo.</p>
                      )}
                      {(a.properaAccio || a.venciment) && (
                        <button
                          type="button"
                          disabled={!potEditar}
                          onClick={() => canviaFeta(a)}
                          className={`mt-8 flex items-start gap-6 text-left text-[12px] rounded-small px-8 py-6 min-h-[32px] w-full ${a.feta ? "bg-emerald-50 text-emerald-800" : vencuda ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`}
                          aria-pressed={a.feta}
                        >
                          {a.feta ? <CheckCircle2 size={14} className="shrink-0 mt-[1px]" aria-hidden="true" /> : <Circle size={14} className="shrink-0 mt-[1px]" aria-hidden="true" />}
                          <span>
                            <span className="font-semibold">{a.feta ? "Feta: " : "Pròxima acció: "}</span>
                            {a.properaAccio ?? "Seguiment"}
                            {a.venciment && <> · {vencuda ? "vençuda el" : "abans del"} {data(a.venciment)}</>}
                          </span>
                        </button>
                      )}
                      <p className="mt-6 text-[11px] text-text-tertiary">
                        <time dateTime={a.data} title={dataHora(a.data)}>
                          {relatiu(a.data)}
                        </time>
                        {a.autorNom && <> · {a.autorNom}</>}
                        {a.ambit.id !== fitxa.ambit.id && <> · {a.ambit.nom}</>}
                      </p>
                    </div>
                    {items.length > 0 && <MenuAccions label="Accions de l'entrada" items={items} />}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <NovaActivitat obert={nova} onTanca={() => setNova(false)} ambitId={fitxa.ambit.id} organId={organId} onDesat={refresca} />
      <Confirmacio
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol="Esborra l'entrada"
        text="Vols esborrar aquesta entrada? No es pot desfer."
        textBoto="Esborra"
        perillos
        onConfirma={async () => {
          if (!esborra) return;
          await atlesFetch(ATLES_API.activitat(esborra.id), { method: "DELETE" });
          toast.success("Entrada esborrada");
          refresca();
        }}
      />
    </Panell>
  );
}

export function NovaActivitat({ obert, onTanca, ambitId, organId, onDesat }: { obert: boolean; onTanca: () => void; ambitId: string; organId?: string; onDesat: () => void }) {
  const toast = useToast();
  const inicial = (): AtlesActivitatCrea => ({ ambitId, organId: organId ?? null, tipus: organId ? "REUNIO" : "NOTA", titol: null, text: "", data: new Date().toISOString().slice(0, 10), properaAccio: null, venciment: null, privada: false });
  const [f, setF] = useState<AtlesActivitatCrea>(inicial);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (obert) {
      setF(inicial());
      setError(null);
    }
    // inicial depèn de props estables mentre el diàleg és obert
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obert]);
  const desa = async () => {
    if (!f.text.trim()) return setError(f.tipus === "REUNIO" ? "Resumeix els acords o els assistents." : "Cal el text.");
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch(ATLES_API.activitats, { method: "POST", json: { ...f, text: f.text.trim(), titol: f.titol?.trim() || null, properaAccio: f.properaAccio?.trim() || null } });
      toast.success(f.tipus === "REUNIO" ? "Reunió registrada" : "Entrada desada");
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
      titol={organId ? "Registra una reunió" : "Nova entrada d'activitat"}
      ample="max-w-[600px]"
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
        <Camp etiqueta="Tipus">
          {(p) => (
            <select {...p} value={f.tipus} onChange={(e) => setF({ ...f, tipus: e.target.value as AtlesActivitatTipus })}>
              {(Object.keys(TIPUS_ACTIVITAT) as AtlesActivitatTipus[]).map((t) => (
                <option key={t} value={t}>
                  {TIPUS_ACTIVITAT[t]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Data">
          {(p) => <input {...p} type="date" value={f.data ?? ""} onChange={(e) => setF({ ...f, data: e.target.value })} />}
        </Camp>
        <Camp etiqueta="Títol" className="sm:col-span-2">
          {(p) => <input {...p} value={f.titol ?? ""} onChange={(e) => setF({ ...f, titol: e.target.value })} maxLength={200} placeholder={f.tipus === "REUNIO" ? "Reunió ordinària del comitè" : ""} />}
        </Camp>
        <Camp etiqueta={f.tipus === "REUNIO" ? "Acords i assistents" : "Text"} obligatori className="sm:col-span-2">
          {(p) => <textarea {...p} rows={4} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={8000} />}
        </Camp>
        <Camp etiqueta="Pròxima acció">
          {(p) => <input {...p} value={f.properaAccio ?? ""} onChange={(e) => setF({ ...f, properaAccio: e.target.value })} maxLength={500} />}
        </Camp>
        <Camp etiqueta="Venciment">
          {(p) => <input {...p} type="date" value={f.venciment ?? ""} onChange={(e) => setF({ ...f, venciment: e.target.value || null })} />}
        </Camp>
        <div className="sm:col-span-2">
          <Interruptor actiu={!!f.privada} onChange={(v) => setF({ ...f, privada: v })} etiqueta="Privada" descripcio="Només la llegeix qui té el permís de persones (p. ex. dades d'una persona)." />
        </div>
        {error && <p role="alert" className="sm:col-span-2 text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
