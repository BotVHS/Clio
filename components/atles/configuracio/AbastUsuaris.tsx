"use client";

/**
 * Àmbits d'usuari: abast territorial de cada persona usuària a l'Atles (sense cap
 * assignació = tot Catalunya). Lectura o edició per àmbit (i el seu subarbre).
 */

import { useEffect, useMemo, useState } from "react";
import { MapPinned, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesAbastFila, type AtlesAbastResposta, type AtlesAbastRetirat, type AtlesAmbitResum } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { SelectorAmbit } from "@/components/atles/fitxa/base/SelectorAmbit";
import { Avis, Camp, Carregant, Confirmacio, Dialeg, EstatBuit, EstatError, Interruptor, Panell, Pill } from "@/components/atles/fitxa/base/ui";
import { TIPUS_AMBIT, data } from "@/components/atles/fitxa/base/format";

interface Usuari {
  id: string;
  name: string | null;
  email: string | null;
  active?: boolean;
}

export function AbastUsuaris({ potEditar }: { potEditar: boolean }) {
  const toast = useToast();
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesAbastResposta>(ATLES_API.abast);
  const [nou, setNou] = useState(false);
  const [retira, setRetira] = useState<AtlesAbastFila | null>(null);

  const perUsuari = useMemo(() => {
    const m = new Map<string, { usuari: AtlesAbastFila["usuari"]; userId: string; files: AtlesAbastFila[] }>();
    for (const f of dades?.assignacions ?? []) {
      const e = m.get(f.userId) ?? { usuari: f.usuari, userId: f.userId, files: [] };
      e.files.push(f);
      m.set(f.userId, e);
    }
    return [...m.values()].sort((a, b) => (a.usuari?.nom ?? a.userId).localeCompare(b.usuari?.nom ?? b.userId, "ca"));
  }, [dades]);

  return (
    <Panell
      titol="Àmbits d'usuari"
      icona={MapPinned}
      sub="Qui veu i edita quins territoris. Sense cap assignació, una persona amb permís de l'Atles veu tot Catalunya."
      padding="p-0"
      accions={
        potEditar && (
          <Button size="sm" onClick={() => setNou(true)} className="min-h-[32px]">
            <Plus size={12} aria-hidden="true" />
            Assigna un àmbit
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
      ) : perUsuari.length === 0 ? (
        <div className="p-16">
          <EstatBuit compacte icona={MapPinned} titol="Ningú no té l'abast restringit" text="Totes les persones amb accés a l'Atles hi veuen tot Catalunya. Assigna àmbits per limitar-ho (p. ex. un coordinador comarcal)." />
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {perUsuari.map((u) => (
            <li key={u.userId} className="px-14 py-10">
              <p className="text-[13px] font-semibold text-text-primary">
                {u.usuari?.nom ?? "Usuari"}
                {u.usuari?.email && <span className="ml-6 text-[12px] font-normal text-text-tertiary">{u.usuari.email}</span>}
              </p>
              <ul className="mt-6 flex flex-wrap gap-6">
                {u.files.map((f) => (
                  <li key={f.id} className="inline-flex items-center gap-6 rounded-pill border border-border bg-surface pl-10 pr-4 min-h-[32px] text-[12px]">
                    <span className="font-medium text-text-primary">{f.ambit.nom}</span>
                    <span className="text-text-tertiary">{TIPUS_AMBIT[f.ambit.tipus]}</span>
                    <Pill to={f.edicio ? "marca" : "neutre"}>{f.edicio ? "Edició" : "Lectura"}</Pill>
                    {potEditar && (
                      <button type="button" onClick={() => setRetira(f)} aria-label={`Retira ${f.ambit.nom} a ${u.usuari?.nom ?? "l'usuari"}`} title={`Assignat el ${data(f.createdAt)}`} className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-text-tertiary hover:text-red-700 hover:bg-red-50">
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <NouAbast obert={nou} onTanca={() => setNou(false)} onDesat={recarrega} />
      <Confirmacio
        obert={!!retira}
        onTanca={() => setRetira(null)}
        titol="Retira l'àmbit"
        text={`${retira?.usuari?.nom ?? "Aquesta persona"} deixarà de tenir assignat ${retira?.ambit.nom ?? ""}.`}
        textBoto="Retira"
        perillos
        onConfirma={async () => {
          if (!retira) return;
          const r = await atlesFetch<AtlesAbastRetirat>(`${ATLES_API.abast}?id=${encodeURIComponent(retira.id)}`, { method: "DELETE" });
          toast.success(r.avis ?? "Àmbit retirat");
          recarrega();
        }}
      />
    </Panell>
  );
}

function NouAbast({ obert, onTanca, onDesat }: { obert: boolean; onTanca: () => void; onDesat: () => void }) {
  const toast = useToast();
  const [usuaris, setUsuaris] = useState<Usuari[] | null>(null);
  const [errUsuaris, setErrUsuaris] = useState(false);
  const [userId, setUserId] = useState("");
  const [ambit, setAmbit] = useState<AtlesAmbitResum | null>(null);
  const [edicio, setEdicio] = useState(true);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!obert) return;
    setUserId("");
    setAmbit(null);
    setEdicio(true);
    setError(null);
    if (usuaris) return;
    atlesFetch<Usuari[]>("/api/users")
      .then((u) => setUsuaris(u.filter((x) => x.active !== false)))
      .catch(() => setErrUsuaris(true));
  }, [obert, usuaris]);

  const desa = async () => {
    if (!userId.trim() || !ambit) return setError("Tria la persona i l'àmbit.");
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch(ATLES_API.abast, { method: "POST", json: { userId: userId.trim(), ambitId: ambit.id, edicio } });
      toast.success("Àmbit assignat");
      onDesat();
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut assignar"));
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Assigna un àmbit"
      descripcio="La persona veurà (i, si ho marques, editarà) l'àmbit triat i tot el que conté."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Assigna
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        {errUsuaris ? (
          <>
            <Avis to="neutre">No tens accés a la llista d&apos;usuaris: escriu l&apos;identificador de l&apos;usuari.</Avis>
            <Camp etiqueta="Identificador de l'usuari" obligatori>
              {(p) => <input {...p} value={userId} onChange={(e) => setUserId(e.target.value)} />}
            </Camp>
          </>
        ) : (
          <Camp etiqueta="Persona usuària" obligatori>
            {(p) => (
              <select {...p} value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="">{usuaris ? "Tria una persona…" : "Carregant…"}</option>
                {(usuaris ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name ?? u.email} {u.name && u.email ? `(${u.email})` : ""}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        )}
        <SelectorAmbit valor={ambit ? { id: ambit.id, nom: ambit.nom } : null} onTria={setAmbit} etiqueta="Àmbit" />
        <Interruptor actiu={edicio} onChange={setEdicio} etiqueta="Pot editar" descripcio="Si no, només hi té accés de lectura." />
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
