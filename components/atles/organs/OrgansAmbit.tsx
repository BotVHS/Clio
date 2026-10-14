"use client";

/**
 * Pestanya "Òrgans" de la fitxa: òrgans de l'àmbit (comitè executiu, junta…) amb el seu
 * organigrama i avisos estatutaris, càrrecs territorials (responsable local, coordinador/a
 * de districte…) i creació d'òrgans nous a partir del catàleg.
 */

import { useEffect, useMemo, useState } from "react";
import { Network, Plus, UserPlus, UserMinus, BadgeCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions } from "@/components/ui/MenuAccions";
import { ATLES_API, type AtlesCarrec, type AtlesFitxaAmbit, type AtlesNivell, type AtlesOrganCrea, type AtlesOrganDetall, type AtlesOrganEstat, type AtlesTipusOrgan } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "@/components/atles/fitxa/base/api";
import { useConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { CercadorPersona } from "@/components/atles/fitxa/base/CercadorPersona";
import { Camp, Confirmacio, Dialeg, EstatBuit, Interruptor, Panell, Pill, SensePermis } from "@/components/atles/fitxa/base/ui";
import { ESTAT_ORGAN, NIVELL, data } from "@/components/atles/fitxa/base/format";
import { OrganDetall } from "./OrganDetall";
import { BotoOrganigramaAtles } from "@/components/atles/integracio/BotoOrganigramaAtles";

/** Nivells orgànics que corresponen a cada tipus d'àmbit (per suggerir tipus d'òrgan). */
export const NIVELLS_PER_AMBIT: Record<string, AtlesNivell[]> = {
  CATALUNYA: ["NACIONAL", "SECTORIAL"],
  VEGUERIA: ["VEGUERIA"],
  DEMARCACIO: ["COMARCA"],
  MUNICIPI: ["LOCAL"],
  DISTRICTE: ["DISTRICTE", "LOCAL"],
  BARRI: ["BARRI", "LOCAL"],
  ALTRE: ["COMARCA", "LOCAL", "EXTERIOR", "SECTORIAL"],
};

export function OrgansAmbit({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  const [nou, setNou] = useState(false);
  const potEditar = fitxa.permisos.organs === "EDIT" && fitxa.potEditar;
  if (fitxa.permisos.organs === "NONE") return <SensePermis text="Cal el permís «Atles: òrgans» per veure els òrgans i els càrrecs." />;
  const vigents = fitxa.organs.filter((o) => o.estat !== "DISSOLT");

  return (
    <div className="space-y-16">
      <div className="flex flex-wrap items-center justify-between gap-8">
        <p className="text-[13px] text-text-secondary">
          {vigents.length ? `${vigents.length} ${vigents.length === 1 ? "òrgan vigent" : "òrgans vigents"}` : "Cap òrgan constituït"} a {fitxa.ambit.nom}
        </p>
        <div className="flex flex-wrap items-center gap-8">
          {/* Organigrama vinculat (estructura o òrgans de l'àmbit) */}
          {vigents.length > 0 && <BotoOrganigramaAtles ambit={fitxa.ambit} />}
          {potEditar && (
            <Button onClick={() => setNou(true)}>
              <Plus size={14} aria-hidden="true" />
              Constitueix un òrgan
            </Button>
          )}
        </div>
      </div>

      {vigents.length === 0 ? (
        <EstatBuit
          icona={Network}
          titol={fitxa.ambit.tipus === "MUNICIPI" ? "Encara no hi ha comitè local" : "Encara no hi ha cap òrgan"}
          text="Segons els estatuts, l'agrupació local es pot constituir amb un mínim de 5 afiliats i el comitè executiu ha de tenir un nombre imparell de membres (mínim 3), amb President/a i Secretari/ària."
          accio={potEditar ? <Button onClick={() => setNou(true)}>Inicia la constitució</Button> : undefined}
        />
      ) : (
        vigents.map((o) => <OrganDetall key={o.id} organId={o.id} ambitId={fitxa.ambit.id} potEditar={potEditar} fitxa={fitxa} onCanvi={recarrega} />)
      )}

      <CarrecsTerritorials fitxa={fitxa} potEditar={potEditar} recarrega={recarrega} />

      <NouOrgan obert={nou} onTanca={() => setNou(false)} fitxa={fitxa} onCreat={recarrega} />
    </div>
  );
}

function CarrecsTerritorials({ fitxa, potEditar, recarrega }: { fitxa: AtlesFitxaAmbit; potEditar: boolean; recarrega: () => void }) {
  const toast = useToast();
  const [assigna, setAssigna] = useState<{ tipusId: string; tipusNom: string; carrec: AtlesCarrec | null } | null>(null);
  const [cessa, setCessa] = useState<AtlesCarrec | null>(null);
  if (fitxa.carrecsTerritorials.length === 0) return null;

  const assignaPersona = async (personaId: string) => {
    if (!assigna) return;
    try {
      if (assigna.carrec) await atlesFetch(ATLES_API.carrec(assigna.carrec.id), { method: "PATCH", json: { personaId, estat: "OCUPAT", dataInici: new Date().toISOString().slice(0, 10) } });
      else await atlesFetch(ATLES_API.carrecs, { method: "POST", json: { tipusCarrecId: assigna.tipusId, ambitId: fitxa.ambit.id, personaId, estat: "OCUPAT", dataInici: new Date().toISOString().slice(0, 10) } });
      toast.success(`${assigna.tipusNom}: persona assignada`);
      setAssigna(null);
      recarrega();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut assignar"));
    }
  };

  return (
    <Panell titol="Càrrecs territorials" icona={BadgeCheck} sub="Responsables i coordinacions de l'àmbit que no pertanyen a cap òrgan." padding="p-0">
      <ul className="divide-y divide-border">
        {fitxa.carrecsTerritorials.map((t) => (
          <li key={t.tipus.id} className="px-14 py-10">
            <p className="text-[12px] font-semibold text-text-secondary">{t.tipus.nom}</p>
            {t.carrecs.filter((c) => c.persona).length === 0 ? (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-8 rounded-small border border-dashed border-amber-300 bg-amber-50/60 px-10 py-8">
                <span className="text-[13px] font-medium text-amber-800">Vacant</span>
                {potEditar && (
                  <Button size="sm" variant="secondary" onClick={() => setAssigna({ tipusId: t.tipus.id, tipusNom: t.tipus.nom, carrec: t.carrecs.find((c) => !c.persona) ?? null })} className="min-h-[32px]" aria-label={`Assigna una persona a ${t.tipus.nom}`}>
                    <UserPlus size={12} aria-hidden="true" />
                    Assigna una persona
                  </Button>
                )}
              </div>
            ) : (
              <ul className="mt-6 space-y-6">
                {t.carrecs
                  .filter((c) => c.persona)
                  .map((c) => (
                    <li key={c.id} className="flex items-center gap-8">
                      <span className="flex-1 text-[13px] font-medium text-text-primary">{c.persona?.nom ?? "Persona (nom no visible)"}</span>
                      {c.dataInici && <span className="text-[11px] text-text-tertiary">des del {data(c.dataInici)}</span>}
                      {potEditar && <MenuAccions label={`Accions del càrrec ${t.tipus.nom}`} items={[{ id: "cessa", label: "Cessa…", icon: <UserMinus size={14} />, tone: "danger", onSelect: () => setCessa(c) }]} />}
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <Dialeg obert={!!assigna} onTanca={() => setAssigna(null)} titol={`Assigna: ${assigna?.tipusNom ?? ""}`}>
        {assigna && <CercadorPersona ambitId={fitxa.ambit.id} onTria={(p) => assignaPersona(p.id)} />}
      </Dialeg>
      <Confirmacio
        obert={!!cessa}
        onTanca={() => setCessa(null)}
        titol={`Cessa ${cessa?.persona?.nom ?? ""}`}
        text={`El càrrec de ${cessa?.tipus.nom.toLowerCase() ?? ""} quedarà vacant. El cessament es conserva a l'historial.`}
        textBoto="Cessa"
        perillos
        demanaMotiu
        onConfirma={async (motiu) => {
          if (!cessa) return;
          await atlesFetch(ATLES_API.carrec(cessa.id), { method: "DELETE", json: { motiu: motiu || undefined, deixarVacant: true } });
          toast.success("Cessament registrat");
          recarrega();
        }}
      />
    </Panell>
  );
}

function NouOrgan({ obert, onTanca, fitxa, onCreat }: { obert: boolean; onTanca: () => void; fitxa: AtlesFitxaAmbit; onCreat: () => void }) {
  const toast = useToast();
  const { dades: config, error: errConfig } = useConfiguracio(obert);
  const [tots, setTots] = useState(false);
  const [f, setF] = useState<Omit<AtlesOrganCrea, "ambitId">>({ tipusId: "", estat: "PROVISIONAL", crearVacants: true });
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nivells = useMemo(() => NIVELLS_PER_AMBIT[fitxa.ambit.tipus] ?? [], [fitxa.ambit.tipus]);
  const tipus = useMemo(
    () => (config?.tipusOrgan ?? []).filter((t) => t.actiu && (tots || nivells.includes(t.nivell))).sort((a, b) => a.ordre - b.ordre),
    [config, tots, nivells]
  );
  const triat: AtlesTipusOrgan | undefined = tipus.find((t) => t.id === f.tipusId);
  const quadre = (config?.quadreMinim ?? []).filter((q) => q.actiu && q.tipusOrganId === f.tipusId).sort((a, b) => a.ordre - b.ordre);
  const nomCarrec = new Map((config?.tipusCarrec ?? []).map((t) => [t.id, t.nom]));

  useEffect(() => {
    if (!obert) return;
    setError(null);
    setTots(false);
    setF({ tipusId: "", estat: "PROVISIONAL", crearVacants: true, dataConstitucio: null, dataEleccio: null });
  }, [obert]);
  useEffect(() => {
    if (obert && !f.tipusId && tipus.length) {
      const preferit = tipus.find((t) => /COMITE_EXECUTIU/.test(t.clau)) ?? tipus[0];
      setF((x) => ({ ...x, tipusId: preferit.id }));
    }
  }, [obert, tipus, f.tipusId]);

  const desa = async () => {
    if (!f.tipusId) return setError("Tria el tipus d'òrgan.");
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch<AtlesOrganDetall>(ATLES_API.organs, { method: "POST", json: { ...f, ambitId: fitxa.ambit.id, nom: f.nom?.trim() || undefined } });
      toast.success("Òrgan creat");
      onCreat();
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut crear l'òrgan"));
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Constitueix un òrgan"
      descripcio={`Els tipus i els càrrecs obligatoris surten del catàleg (Configuració), sembrat amb els Estatuts del 2024.`}
      ample="max-w-[600px]"
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant} disabled={!config}>
            Crea l&apos;òrgan
          </Button>
        </>
      }
    >
      {errConfig ? (
        <p role="alert" className="text-[12px] text-red-700">{missatgeError(errConfig, "No s'ha pogut carregar el catàleg")}</p>
      ) : (
        <div className="space-y-12">
          <Camp etiqueta="Tipus d'òrgan" obligatori>
            {(p) => (
              <select {...p} value={f.tipusId} onChange={(e) => setF({ ...f, tipusId: e.target.value })}>
                {!config && <option>Carregant el catàleg…</option>}
                {tipus.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nom} ({NIVELL[t.nivell].toLowerCase()})
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Interruptor actiu={tots} onChange={setTots} etiqueta="Mostra tots els tipus" descripcio="També els d'altres nivells territorials" />
          {triat && (
            <div className="rounded-small bg-background border border-border px-12 py-10 text-[12px] text-text-secondary space-y-4">
              {triat.composicio && <p>{triat.composicio}</p>}
              <p>
                {[
                  triat.minMembres ? `Mínim ${triat.minMembres} membres` : null,
                  triat.membresImparell ? "nombre imparell" : null,
                  triat.mandatMesos ? `mandat de ${triat.mandatMesos / 12 >= 1 && triat.mandatMesos % 12 === 0 ? `${triat.mandatMesos / 12} anys` : `${triat.mandatMesos} mesos`}` : null,
                  triat.reunioCadaDies ? `reunió cada ${triat.reunioCadaDies} dies` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {triat.refEstatuts && <span className="text-text-tertiary"> ({triat.refEstatuts})</span>}
              </p>
              {quadre.length > 0 && (
                <p>
                  Quadre mínim:{" "}
                  {quadre.map((q, i) => (
                    <span key={q.id}>
                      {i > 0 && ", "}
                      {nomCarrec.get(q.tipusCarrecId) ?? "?"}
                      {q.obligatori && <strong className="font-semibold text-text-primary"> (obligatori)</strong>}
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
            <Camp etiqueta="Nom" ajuda="Opcional: per defecte, el tipus i l'àmbit">
              {(p) => <input {...p} value={f.nom ?? ""} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={200} />}
            </Camp>
            <Camp etiqueta="Estat">
              {(p) => (
                <select {...p} value={f.estat} onChange={(e) => setF({ ...f, estat: e.target.value as AtlesOrganEstat })}>
                  {(["PROVISIONAL", "CONSTITUIT"] as const).map((s) => (
                    <option key={s} value={s}>
                      {ESTAT_ORGAN[s]}
                    </option>
                  ))}
                </select>
              )}
            </Camp>
            <Camp etiqueta="Data de constitució">
              {(p) => <input {...p} type="date" value={f.dataConstitucio ?? ""} onChange={(e) => setF({ ...f, dataConstitucio: e.target.value || null })} />}
            </Camp>
            <Camp etiqueta="Data d'elecció" ajuda="Inici del mandat">
              {(p) => <input {...p} type="date" value={f.dataEleccio ?? ""} onChange={(e) => setF({ ...f, dataEleccio: e.target.value || null })} />}
            </Camp>
          </div>
          <Interruptor actiu={!!f.crearVacants} onChange={(v) => setF({ ...f, crearVacants: v })} etiqueta="Crea els càrrecs del quadre mínim com a vacants" descripcio="Així l'organigrama mostra des del primer moment què falta cobrir." />
          {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
          <Pill to="neutre">Àmbit: {fitxa.ambit.nom}</Pill>
        </div>
      )}
    </Dialeg>
  );
}
