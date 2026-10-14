"use client";

/**
 * Eleccions de l'Atles: llista, creació i edició (activa, regla de paritat, calendari amb
 * fites ajustables). Les candidatures i el calendari del tauler depenen de l'elecció activa.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarRange, Pencil, Plus, Star, Vote } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions } from "@/components/ui/MenuAccions";
import { REGLA_PARITAT_PER_DEFECTE } from "@/lib/atles-candidatura";
import { ATLES_API, type AtlesCalendariResposta, type AtlesEleccio, type AtlesEleccioCrea, type AtlesEleccioTipus, type AtlesEleccionsLlista, type AtlesReglaParitat } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { invalidaEleccions } from "@/components/atles/fitxa/base/configuracio";
import { Avis, CapcaleraPagina, Camp, Carregant, Dialeg, EstatBuit, EstatError, Interruptor, Pill } from "@/components/atles/fitxa/base/ui";
import { TIPUS_ELECCIO, data, dataLlarga, dies, nombre } from "@/components/atles/fitxa/base/format";

export function EleccionsAtles({ potEditar }: { potEditar: boolean }) {
  const toast = useToast();
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesEleccionsLlista>(ATLES_API.eleccions);
  const [editant, setEditant] = useState<AtlesEleccio | "nova" | null>(null);
  const [calendari, setCalendari] = useState<AtlesEleccio | null>(null);
  const eleccions = useMemo(() => [...(dades?.eleccions ?? [])].sort((a, b) => Number(b.activa) - Number(a.activa) || b.data.localeCompare(a.data)), [dades]);
  const refresca = () => {
    invalidaEleccions();
    recarrega();
  };

  const activa = async (e: AtlesEleccio, v: boolean) => {
    try {
      await atlesFetch(ATLES_API.eleccio(e.id), { method: "PATCH", json: { activa: v } });
      toast.success(v ? `${e.nom} és ara l'elecció activa` : `${e.nom} ja no és activa`);
      refresca();
    } catch (err) {
      toast.error(missatgeError(err));
    }
  };

  return (
    <div className="max-w-[1000px] w-full mx-auto space-y-16 pb-40">
      <CapcaleraPagina
        titol="Eleccions"
        icona={Vote}
        descripcio="L'elecció activa és la que fan servir les candidatures, el calendari i els indicadors. Les passades serveixen de referència per als resultats."
        accions={
          potEditar && (
            <Button onClick={() => setEditant("nova")}>
              <Plus size={14} aria-hidden="true" />
              Nova elecció
            </Button>
          )
        }
      />
      {carregant && !dades ? (
        <Carregant files={4} />
      ) : error && !dades ? (
        <EstatError error={error} onReintenta={recarrega} titol="No s'han pogut carregar les eleccions" />
      ) : eleccions.length === 0 ? (
        <EstatBuit icona={Vote} titol="Encara no hi ha eleccions" text="Crea les municipals del 2027 per començar a preparar candidatures." accio={potEditar ? <Button onClick={() => setEditant("nova")}>Crea la primera</Button> : undefined} />
      ) : (
        <ul className="space-y-10">
          {eleccions.map((e) => {
            const d = Math.ceil((new Date(e.data).getTime() - Date.now()) / 86400000);
            return (
              <li key={e.id} className={`rounded-card border bg-surface shadow-card px-16 py-14 ${e.activa ? "border-brand/40" : "border-border"}`}>
                <div className="flex flex-col sm:flex-row sm:items-start gap-10">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-6">
                      <h2 className="text-[15px] font-semibold text-text-primary">{e.nom}</h2>
                      {e.activa && <Pill to="marca" icona={Star}>Activa</Pill>}
                      <Pill>{TIPUS_ELECCIO[e.tipus]}</Pill>
                    </div>
                    <p className="mt-4 text-[13px] text-text-secondary">
                      {dataLlarga(e.data)} · {d >= 0 ? dies(d) : "feta"}
                      {e.dataConvocatoria && ` · convocatòria el ${data(e.dataConvocatoria)}`}
                    </p>
                    <p className="mt-4 text-[12px] text-text-tertiary">
                      {nombre(e.candidatures)} {e.candidatures === 1 ? "candidatura" : "candidatures"} · paritat: exempta fins a {nombre(e.reglaParitat.exempcioFinsA)} hab., banda fins a {nombre(e.reglaParitat.bandaFinsA)} hab.{e.reglaParitat.cremallera ? ", cremallera per sobre" : ""}
                    </p>
                    {e.notes && <p className="mt-6 text-[12px] text-text-secondary">{e.notes}</p>}
                  </div>
                  <div className="flex items-center gap-8 shrink-0">
                    {potEditar && <Interruptor actiu={e.activa} onChange={(v) => activa(e, v)} etiqueta="Activa" descripcio="" />}
                    {e.activa && (
                      <Link href="/atles/candidatures" className="text-[12px] font-semibold text-brand hover:underline min-h-[32px] inline-flex items-center">
                        Candidatures
                      </Link>
                    )}
                    {potEditar && (
                      <MenuAccions
                        label={`Accions de ${e.nom}`}
                        items={[
                          { id: "edita", label: "Edita", icon: <Pencil size={14} />, onSelect: () => setEditant(e) },
                          { id: "calendari", label: "Ajusta el calendari", icon: <CalendarRange size={14} />, onSelect: () => setCalendari(e) },
                        ]}
                      />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <EditorEleccio obert={!!editant} eleccio={editant === "nova" ? null : editant} onTanca={() => setEditant(null)} onDesat={refresca} />
      <EditorCalendari eleccio={calendari} onTanca={() => setCalendari(null)} onDesat={refresca} />
    </div>
  );
}

function EditorEleccio({ obert, eleccio, onTanca, onDesat }: { obert: boolean; eleccio: AtlesEleccio | null; onTanca: () => void; onDesat: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<AtlesEleccioCrea>({ tipus: "MUNICIPALS", nom: "", data: "" });
  const [regla, setRegla] = useState<AtlesReglaParitat>(REGLA_PARITAT_PER_DEFECTE);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!obert) return;
    setError(null);
    if (eleccio) {
      setF({ tipus: eleccio.tipus, nom: eleccio.nom, data: eleccio.data, dataConvocatoria: eleccio.dataConvocatoria, activa: eleccio.activa, notes: eleccio.notes });
      setRegla(eleccio.reglaParitat);
    } else {
      setF({ tipus: "MUNICIPALS", nom: "", data: "", dataConvocatoria: null, activa: false, notes: null });
      setRegla(REGLA_PARITAT_PER_DEFECTE);
    }
  }, [obert, eleccio]);
  const desa = async () => {
    if (!f.nom.trim() || !f.data) return setError("Cal el nom i la data.");
    setEnviant(true);
    setError(null);
    try {
      const cos = { ...f, nom: f.nom.trim(), reglaParitat: regla };
      if (eleccio) await atlesFetch(ATLES_API.eleccio(eleccio.id), { method: "PATCH", json: cos });
      else await atlesFetch(ATLES_API.eleccions, { method: "POST", json: cos });
      toast.success(eleccio ? "Elecció desada" : "Elecció creada");
      onDesat();
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setEnviant(false);
    }
  };
  const num = (k: keyof AtlesReglaParitat, t: string, ajuda?: string) => (
    <Camp etiqueta={t} ajuda={ajuda}>
      {(p) => <input {...p} type="number" min={0} value={regla[k] === null ? "" : String(regla[k])} onChange={(e) => setRegla({ ...regla, [k]: e.target.value === "" ? null : Number(e.target.value) })} />}
    </Camp>
  );
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={eleccio ? `Edita ${eleccio.nom}` : "Nova elecció"}
      ample="max-w-[640px]"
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
            <select {...p} value={f.tipus} onChange={(e) => setF({ ...f, tipus: e.target.value as AtlesEleccioTipus })}>
              {(Object.keys(TIPUS_ELECCIO) as AtlesEleccioTipus[]).map((t) => (
                <option key={t} value={t}>
                  {TIPUS_ELECCIO[t]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Nom" obligatori>
          {(p) => <input {...p} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} placeholder="Municipals 2027" maxLength={120} />}
        </Camp>
        <Camp etiqueta="Data de les eleccions" obligatori>
          {(p) => <input {...p} type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />}
        </Camp>
        <Camp etiqueta="Data de convocatòria" ajuda="Si es deixa en blanc, s'estima (54 dies abans)">
          {(p) => <input {...p} type="date" value={f.dataConvocatoria ?? ""} onChange={(e) => setF({ ...f, dataConvocatoria: e.target.value || null })} />}
        </Camp>
        <div className="sm:col-span-2">
          <Interruptor actiu={!!f.activa} onChange={(v) => setF({ ...f, activa: v })} etiqueta="Elecció activa" descripcio="Les candidatures i el tauler de progrés s'hi refereixen." />
        </div>
        <fieldset className="sm:col-span-2 rounded-small border border-border p-12">
          <legend className="px-4 text-[12px] font-semibold text-text-primary">Regla de paritat</legend>
          <p className="text-[11px] text-text-tertiary">Per defecte segons la LO 2/2024. Cal validar-la amb els serveis jurídics.</p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-10">
            {num("exempcioFinsA", "Exempta fins a (hab.)")}
            {num("bandaFinsA", "Banda fins a (hab.)")}
            {num("bandaMinPct", "Mínim de cada sexe (%)")}
          </div>
          <div className="mt-8 flex flex-wrap gap-16">
            <Interruptor actiu={regla.cremallera} onChange={(v) => setRegla({ ...regla, cremallera: v })} etiqueta="Cremallera per sobre de la banda" descripcio="" />
            <Interruptor actiu={regla.comptarSuplents} onChange={(v) => setRegla({ ...regla, comptarSuplents: v })} etiqueta="Compten els suplents" descripcio="" />
          </div>
        </fieldset>
        <Camp etiqueta="Notes" className="sm:col-span-2">
          {(p) => <textarea {...p} rows={2} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value || null })} maxLength={2000} />}
        </Camp>
        {error && <p role="alert" className="sm:col-span-2 text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}

interface AjustCalendari {
  diesConvocatoria?: number;
  fites?: Record<string, string>;
  desactivades?: string[];
}

function EditorCalendari({ eleccio, onTanca, onDesat }: { eleccio: AtlesEleccio | null; onTanca: () => void; onDesat: () => void }) {
  const toast = useToast();
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesCalendariResposta>(eleccio ? `${ATLES_API.calendari}?eleccio=${eleccio.id}` : null);
  const [aj, setAj] = useState<AjustCalendari>({});
  const [enviant, setEnviant] = useState(false);
  useEffect(() => {
    if (eleccio) setAj((eleccio.calendari as AjustCalendari | null) ?? {});
  }, [eleccio]);
  const desa = async () => {
    if (!eleccio) return;
    setEnviant(true);
    try {
      await atlesFetch(ATLES_API.eleccio(eleccio.id), { method: "PATCH", json: { calendari: aj } });
      toast.success("Calendari desat");
      onDesat();
      onTanca();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar el calendari"));
    } finally {
      setEnviant(false);
    }
  };
  const desactivades = new Set(aj.desactivades ?? []);
  return (
    <Dialeg
      obert={!!eleccio}
      onTanca={onTanca}
      titol={`Calendari · ${eleccio?.nom ?? ""}`}
      descripcio="Les fites es calculen a partir de la convocatòria. Pots fixar una data concreta o amagar una fita interna."
      ample="max-w-[680px]"
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Desa el calendari
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <div className="max-w-[260px]">
          <Camp etiqueta="Dies entre convocatòria i eleccions" ajuda="LOREG: 54 dies">
            {(p) => <input {...p} type="number" min={1} max={120} value={aj.diesConvocatoria ?? ""} placeholder="54" onChange={(e) => setAj({ ...aj, diesConvocatoria: e.target.value ? Number(e.target.value) : undefined })} />}
          </Camp>
        </div>
        {carregant && !dades ? (
          <Carregant files={5} />
        ) : error && !dades ? (
          <EstatError compacte error={error} onReintenta={recarrega} />
        ) : (
          <ul className="divide-y divide-border rounded-small border border-border">
            {(dades?.fites ?? []).map((f) => (
              <li key={f.clau} className="flex flex-col sm:flex-row sm:items-center gap-8 px-10 py-8">
                <div className="min-w-0 flex-1">
                  <p className={`text-[13px] font-medium ${desactivades.has(f.clau) ? "text-text-tertiary line-through" : "text-text-primary"}`}>{f.nom}</p>
                  <p className="text-[11px] text-text-tertiary">
                    Calculada: {data(f.data)}
                    {f.manual && " · fixada a mà"}
                  </p>
                </div>
                <input
                  type="date"
                  aria-label={`Data fixada per a ${f.nom}`}
                  value={aj.fites?.[f.clau] ?? ""}
                  onChange={(e) => {
                    const fites = { ...(aj.fites ?? {}) };
                    if (e.target.value) fites[f.clau] = e.target.value;
                    else delete fites[f.clau];
                    setAj({ ...aj, fites });
                  }}
                  className="min-h-[36px] rounded-small border border-border bg-surface px-8 text-[13px]"
                />
                <Interruptor
                  actiu={!desactivades.has(f.clau)}
                  onChange={(v) => {
                    const n = new Set(desactivades);
                    if (v) n.delete(f.clau);
                    else n.add(f.clau);
                    setAj({ ...aj, desactivades: Array.from(n) });
                  }}
                  etiqueta={`Mostra ${f.nom}`}
                />
              </li>
            ))}
          </ul>
        )}
        <Avis to="neutre" icona={CalendarDays}>
          Quan es publiqui el decret de convocatòria, posa&apos;n la data a l&apos;elecció: tots els terminis es recalculen.
        </Avis>
      </div>
    </Dialeg>
  );
}
