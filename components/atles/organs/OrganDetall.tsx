"use client";

/**
 * Detall d'un òrgan: capçalera (estat, salut, mandat i caducitat), avisos estatutaris,
 * organigrama de càrrecs amb vacants (assignar, canviar, cessar, afegir càrrecs), quadre
 * mínim, reunions registrades i accions (edita, genera l'organigrama, dissol).
 * PATCH amb `revisio` (409 → "Algú altre ho ha canviat").
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  GitFork,
  Info,
  Loader2,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import {
  ATLES_API,
  type AtlesCarrec,
  type AtlesFitxaAmbit,
  type AtlesOrganDetall,
  type AtlesOrganEstat,
  type AtlesOrganPatch,
  type AtlesOrganigramaResposta,
} from "@/lib/atles-contracte";
import { atlesFetch, esConflicte, missatgeError, useAtlesDades } from "@/components/atles/fitxa/base/api";
import { useConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { CercadorPersona } from "@/components/atles/fitxa/base/CercadorPersona";
import { Avis, Camp, Confirmacio, Dialeg, EsqueletPanell, EstatError, Pill, type To } from "@/components/atles/fitxa/base/ui";
import { ESTAT_ORGAN, SALUT_ORGAN, data, dies, relatiu } from "@/components/atles/fitxa/base/format";
import { ActivitatAmbit } from "@/components/atles/fitxa/ActivitatAmbit";
import { avisosOrgan, membresEfectius } from "./avisos";

const TO_SALUT: Record<number, To> = { 0: "neutre", 1: "curs", 2: "avis", 3: "ok", 4: "error" };
const PRESIDENCIA = /^PRESIDENT/;

export function OrganDetall({ organId, ambitId, potEditar, fitxa, onCanvi }: { organId: string; ambitId: string; potEditar: boolean; fitxa: AtlesFitxaAmbit; onCanvi: () => void }) {
  const toast = useToast();
  const { dades: o, error, carregant, recarrega, posa } = useAtlesDades<AtlesOrganDetall>(ATLES_API.organ(organId));
  const { dades: config } = useConfiguracio();
  const [assigna, setAssigna] = useState<AtlesCarrec | null>(null);
  const [cessa, setCessa] = useState<AtlesCarrec | null>(null);
  const [suprimeix, setSuprimeix] = useState<AtlesCarrec | null>(null);
  const [afegeix, setAfegeix] = useState(false);
  const [edita, setEdita] = useState(false);
  const [dissol, setDissol] = useState(false);
  const [generant, setGenerant] = useState(false);
  const [historic, setHistoric] = useState(false);
  const [assignant, setAssignant] = useState<string | null>(null);

  const tipus = useMemo(() => config?.tipusOrgan.find((t) => t.id === o?.tipus.id) ?? null, [config, o]);

  if (!o && carregant) return <EsqueletPanell files={5} />;
  if (!o) return <EstatError error={error} onReintenta={recarrega} titol="No s'ha pogut carregar l'òrgan" />;

  const refresca = () => {
    recarrega();
    onCanvi();
  };
  const vigents = o.carrecs.filter((c) => !c.dataFi);
  const membres = membresEfectius(vigents);
  const avisos = avisosOrgan(o, tipus, { membres, senseReunions: o.reunions.length === 0 });
  const presidencia = vigents.filter((c) => PRESIDENCIA.test(c.tipus.clau) && !/VICE/.test(c.tipus.clau));
  const resta = vigents.filter((c) => !presidencia.includes(c)).sort((a, b) => a.ordre - b.ordre || a.tipus.nom.localeCompare(b.tipus.nom, "ca"));

  const generaOrganigrama = async () => {
    setGenerant(true);
    try {
      const r = await atlesFetch<AtlesOrganigramaResposta>(ATLES_API.organOrganigrama(o.id), { method: "POST", json: {} });
      toast.success(r.actualitzat ? "Organigrama actualitzat" : "Organigrama creat", { action: { label: "Obre", onClick: () => window.open(`/organigrama/${r.organigramaId}`, "_self") } });
      recarrega();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut generar l'organigrama"));
    } finally {
      setGenerant(false);
    }
  };

  const assignaPersona = async (personaId: string, nom: string) => {
    if (!assigna || assignant) return;
    setAssignant(nom);
    try {
      await atlesFetch(ATLES_API.carrec(assigna.id), { method: "PATCH", json: { personaId, estat: "OCUPAT", dataInici: new Date().toISOString().slice(0, 10) } });
      toast.success(`${assigna.tipus.nom}: persona assignada`);
      setAssigna(null);
      refresca();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut assignar"));
    } finally {
      setAssignant(null);
    }
  };

  const items: ItemMenu[] = potEditar
    ? [
        { id: "edita", label: "Edita les dades i el mandat", icon: <Pencil size={14} />, onSelect: () => setEdita(true) },
        { id: "afegeix", label: "Afegeix un càrrec", icon: <Plus size={14} />, onSelect: () => setAfegeix(true) },
        { id: "organigrama", label: generant ? "Generant l'organigrama…" : o.organigramaId ? "Actualitza l'organigrama" : "Genera l'organigrama", hint: "Reutilitza el mòdul d'organigrames", icon: <GitFork size={14} />, disabled: generant, onSelect: generaOrganigrama },
        { id: "historic", label: historic ? "Amaga els càrrecs cessats" : "Mostra els càrrecs cessats", icon: <RotateCcw size={14} />, onSelect: () => setHistoric((h) => !h) },
        { id: "dissol", label: "Dissol l'òrgan…", icon: <Power size={14} />, tone: "danger", separat: true, onSelect: () => setDissol(true) },
      ]
    : [{ id: "historic", label: historic ? "Amaga els càrrecs cessats" : "Mostra els càrrecs cessats", icon: <RotateCcw size={14} />, onSelect: () => setHistoric((h) => !h) }];

  return (
    <section aria-labelledby={`organ-${o.id}`} className="bg-surface border border-border rounded-card shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-10 px-16 pt-14 pb-12 border-b border-border">
        <div className="min-w-0">
          <h3 id={`organ-${o.id}`} className="text-[16px] font-semibold text-text-primary">
            {o.nom}
          </h3>
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <Pill to={o.estat === "CONSTITUIT" ? "ok" : o.estat === "EN_RENOVACIO" ? "avis" : "curs"}>{ESTAT_ORGAN[o.estat]}</Pill>
            <Pill to={TO_SALUT[o.salut]}>{SALUT_ORGAN[o.salut]}</Pill>
            <span className="inline-flex items-center gap-4 text-[12px] text-text-secondary">
              <Users size={12} aria-hidden="true" />
              {membres} {membres === 1 ? "membre" : "membres"}
            </span>
            <span className="text-[12px] text-text-secondary">· {o.pctObligatoris} % dels càrrecs obligatoris</span>
          </div>
          <p className="mt-6 text-[12px] text-text-secondary">
            {o.dataConstitucio && <>Constituït el {data(o.dataConstitucio)} · </>}
            {o.dataEleccio && <>Elegit el {data(o.dataEleccio)} · </>}
            {o.fiMandat ? (
              <span className={o.mandatCaducat ? "font-semibold text-red-700" : ""}>
                Mandat {o.mandatNum ? `${o.mandatNum}è ` : ""}fins al {data(o.fiMandat)}
                {o.diesFiMandat !== null && ` (${o.mandatCaducat ? `caducat ${dies(o.diesFiMandat)}` : dies(o.diesFiMandat)})`}
              </span>
            ) : (
              "Sense data de mandat"
            )}
          </p>
        </div>
        <MenuAccions label={`Accions de ${o.nom}`} items={items} />
      </header>

      <div className="p-16 space-y-16">
        {/* Avisos estatutaris */}
        <div aria-live="polite">
          {avisos.length === 0 ? (
            <p className="flex items-center gap-6 text-[12px] font-medium text-emerald-800">
              <CheckCircle2 size={14} aria-hidden="true" />
              Compleix els requisits estatutaris del tipus d&apos;òrgan{tipus?.refEstatuts ? ` (${tipus.refEstatuts})` : ""}.
            </p>
          ) : (
            <ul className="space-y-6" aria-label="Avisos estatutaris">
              {avisos.map((a) => {
                const Icona = a.severitat === "error" ? AlertOctagon : a.severitat === "avis" ? AlertTriangle : Info;
                const cls = a.severitat === "error" ? "bg-red-50 text-red-800 border-red-200" : a.severitat === "avis" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-sky-50 text-sky-800 border-sky-200";
                return (
                  <li key={a.clau} className={`flex items-start gap-8 rounded-small border px-10 py-8 text-[12px] ${cls}`}>
                    <Icona size={14} className="shrink-0 mt-[1px]" aria-hidden="true" />
                    <span className="flex-1">{a.text}</span>
                    {a.ref && <span className="shrink-0 opacity-80">{a.ref}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Organigrama: llista semàntica jeràrquica */}
        <div>
          <h4 className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">Organigrama</h4>
          {vigents.length === 0 ? (
            <div className="mt-8 rounded-small border border-dashed border-border px-12 py-12 text-center text-[12px] text-text-secondary">
              Encara no hi ha càrrecs.{" "}
              {potEditar && (
                <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setAfegeix(true)}>
                  Afegeix el primer
                </button>
              )}
            </div>
          ) : (
            <ul className="mt-10 space-y-10" aria-label={`Càrrecs de ${o.nom}`}>
              {(presidencia.length ? presidencia : []).map((c) => (
                <li key={c.id}>
                  <div className="mx-auto max-w-[320px]">
                    <NodeCarrec c={c} potEditar={potEditar} destacat onAssigna={() => setAssigna(c)} onCessa={() => setCessa(c)} onSuprimeix={() => setSuprimeix(c)} />
                  </div>
                  {resta.length > 0 && (
                    <>
                      <div className="hidden sm:block mx-auto h-[12px] w-[1px] bg-border" aria-hidden="true" />
                      <ul className="mt-10 sm:mt-0 sm:pt-12 sm:border-t sm:border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10 pl-16 sm:pl-0 border-l-2 sm:border-l-0 border-border">
                        {resta.map((r) => (
                          <li key={r.id}>
                            <NodeCarrec c={r} potEditar={potEditar} onAssigna={() => setAssigna(r)} onCessa={() => setCessa(r)} onSuprimeix={() => setSuprimeix(r)} />
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </li>
              ))}
              {presidencia.length === 0 &&
                resta.map((r) => (
                  <li key={r.id}>
                    <NodeCarrec c={r} potEditar={potEditar} onAssigna={() => setAssigna(r)} onCessa={() => setCessa(r)} onSuprimeix={() => setSuprimeix(r)} />
                  </li>
                ))}
            </ul>
          )}
          {potEditar && vigents.length > 0 && (
            <Button variant="dashed" size="sm" className="mt-10 min-h-[32px]" onClick={() => setAfegeix(true)}>
              <Plus size={12} aria-hidden="true" />
              Afegeix un càrrec
            </Button>
          )}
          {o.organigramaId && (
            <Link href={`/organigrama/${o.organigramaId}`} className="ml-12 inline-flex items-center gap-4 text-[12px] font-semibold text-brand hover:underline">
              <GitFork size={12} aria-hidden="true" />
              Obre l&apos;organigrama
            </Link>
          )}
        </div>

        {historic && <CarrecsCessats organId={o.id} />}

        {/* Quadre mínim */}
        {o.quadre.length > 0 && (
          <details className="rounded-small border border-border">
            <summary className="cursor-pointer px-12 py-8 text-[12px] font-semibold text-text-secondary hover:text-text-primary min-h-[36px] flex items-center">Quadre mínim del catàleg · {o.quadre.filter((q) => q.obligatori && q.coberts >= q.minim).length} de {o.quadre.filter((q) => q.obligatori).length} obligatoris coberts</summary>
            <table className="w-full text-[12px]">
              <thead className="bg-background text-text-secondary">
                <tr>
                  <th scope="col" className="px-12 py-6 text-left font-semibold">Càrrec</th>
                  <th scope="col" className="px-12 py-6 text-right font-semibold">Coberts</th>
                  <th scope="col" className="px-12 py-6 text-right font-semibold">Mínim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {o.quadre.map((q) => (
                  <tr key={q.tipusCarrecId}>
                    <th scope="row" className="px-12 py-6 text-left font-medium text-text-primary">
                      {q.nom} {q.obligatori && <Pill to="marca">obligatori</Pill>}
                    </th>
                    <td className={`px-12 py-6 text-right tabular-nums ${q.coberts < q.minim ? "text-red-700 font-semibold" : "text-emerald-700"}`}>{q.coberts}</td>
                    <td className="px-12 py-6 text-right tabular-nums text-text-secondary">
                      {q.minim}
                      {q.maxim !== null && q.maxim !== q.minim ? `–${q.maxim}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}

        {/* Reunions */}
        <ActivitatAmbit fitxa={fitxa} recarrega={refresca} organId={o.id} titol={`Reunions${o.reunions.length && o.diesSenseReunio !== null ? ` · darrera ${relatiu(new Date(Date.now() - o.diesSenseReunio * 86400000))}` : ""}`} />
      </div>

      <Dialeg obert={!!assigna} onTanca={() => setAssigna(null)} titol={`Assigna: ${assigna?.tipus.nom ?? ""}`} descripcio={o.nom}>
        {assigna && !assignant && <CercadorPersona ambitId={ambitId} onTria={(p) => assignaPersona(p.id, p.nom)} excloure={vigents.map((c) => c.persona?.id).filter((x): x is string => !!x)} />}
        {assignant && (
          <p role="status" aria-live="polite" className="flex items-center gap-8 text-[13px] text-text-secondary">
            <Loader2 size={14} className="animate-spin motion-reduce:animate-none text-brand" aria-hidden="true" />
            Assignant {assignant}…
          </p>
        )}
      </Dialeg>
      <Confirmacio
        obert={!!cessa}
        onTanca={() => setCessa(null)}
        titol={`Treu ${cessa?.persona?.nom ?? "la persona"} del càrrec`}
        text={`Vols treure ${cessa?.persona?.nom ?? "aquesta persona"} del càrrec de ${cessa?.tipus.nom.toLowerCase() ?? ""}? El càrrec quedarà vacant i el cessament es conserva a l'historial.`}
        textBoto="Treu-la del càrrec"
        perillos
        demanaMotiu
        etiquetaMotiu="Motiu (opcional)"
        onConfirma={async (motiu) => {
          if (!cessa) return;
          await atlesFetch(ATLES_API.carrec(cessa.id), { method: "DELETE", json: { motiu: motiu || undefined, deixarVacant: true } });
          toast.success("Cessament registrat; el càrrec queda vacant");
          refresca();
        }}
      />
      <Confirmacio
        obert={!!suprimeix}
        onTanca={() => setSuprimeix(null)}
        titol="Suprimeix la plaça vacant"
        text={`La plaça de ${suprimeix?.tipus.nom.toLowerCase() ?? ""} deixarà d'aparèixer a l'organigrama.`}
        textBoto="Suprimeix"
        perillos
        onConfirma={async () => {
          if (!suprimeix) return;
          await atlesFetch(ATLES_API.carrec(suprimeix.id), { method: "DELETE", json: { motiu: "Plaça suprimida" } });
          toast.success("Plaça suprimida");
          refresca();
        }}
      />
      <AfegeixCarrec obert={afegeix} onTanca={() => setAfegeix(false)} organ={o} ambitId={ambitId} onDesat={refresca} />
      <EditaOrgan obert={edita} onTanca={() => setEdita(false)} organ={o} onDesat={(n) => { posa(n); onCanvi(); }} onConflicte={recarrega} />
      <Confirmacio
        obert={dissol}
        onTanca={() => setDissol(false)}
        titol={`Dissol ${o.nom}`}
        text="Tots els càrrecs vigents es cessaran i l'òrgan passarà a l'estat «Dissolt». No s'esborra res: queda a l'historial."
        textBoto="Dissol l'òrgan"
        perillos
        demanaMotiu
        motiuObligatori
        onConfirma={async (motiu) => {
          await atlesFetch(ATLES_API.organ(o.id), { method: "DELETE", json: { motiu } });
          toast.success("Òrgan dissolt");
          onCanvi();
        }}
      />
    </section>
  );
}

function NodeCarrec({ c, potEditar, destacat, onAssigna, onCessa, onSuprimeix }: { c: AtlesCarrec; potEditar: boolean; destacat?: boolean; onAssigna: () => void; onCessa: () => void; onSuprimeix: () => void }) {
  const vacant = !c.persona;
  const items: ItemMenu[] = vacant
    ? [
        { id: "assigna", label: "Assigna una persona", icon: <UserPlus size={14} />, onSelect: onAssigna },
        { id: "suprimeix", label: "Suprimeix la plaça…", icon: <XCircle size={14} />, tone: "danger", separat: true, onSelect: onSuprimeix },
      ]
    : [
        { id: "canvia", label: "Canvia la persona", icon: <UserPlus size={14} />, onSelect: onAssigna },
        { id: "cessa", label: "Treu-la del càrrec…", icon: <UserMinus size={14} />, tone: "danger", separat: true, onSelect: onCessa },
      ];
  return (
    <div
      className={`flex items-start gap-8 rounded-small px-12 py-10 min-h-[64px] ${
        vacant ? "border border-dashed border-amber-400 bg-amber-50/60" : destacat ? "border border-brand/30 bg-brand-light" : "border border-border bg-surface"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.5px] text-text-secondary">{c.tipus.nom}</p>
        {vacant ? (
          <p className="mt-2 text-[13px] font-semibold text-amber-800">
            Vacant
            {c.vacantDes && <span className="ml-4 text-[11px] font-normal">des del {data(c.vacantDes)}</span>}
          </p>
        ) : (
          <p className="mt-2 text-[13px] font-semibold text-text-primary truncate">{c.persona?.nom ?? "Persona (nom no visible)"}</p>
        )}
        {!vacant && (c.dataInici || c.mandatNum || c.estat !== "OCUPAT") && (
          <p className="mt-2 text-[11px] text-text-tertiary">
            {[c.estat === "EN_FUNCIONS" ? "En funcions" : c.estat === "PROPOSAT" ? "Proposat/da" : null, c.dataInici ? `des del ${data(c.dataInici)}` : null, c.mandatNum ? `${c.mandatNum}è mandat` : null].filter(Boolean).join(" · ")}
          </p>
        )}
        {vacant && potEditar && (
          <button type="button" onClick={onAssigna} aria-label={`Assigna una persona a ${c.tipus.nom}`} className="mt-6 inline-flex items-center gap-4 min-h-[32px] text-[12px] font-semibold text-brand hover:underline">
            <UserPlus size={12} aria-hidden="true" />
            Assigna una persona
          </button>
        )}
      </div>
      {potEditar && <MenuAccions label={`Accions del càrrec ${c.tipus.nom}`} items={items} size={28} />}
    </div>
  );
}

function CarrecsCessats({ organId }: { organId: string }) {
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesOrganDetall>(`${ATLES_API.organ(organId)}?historic=1`);
  const cessats = (dades?.carrecs ?? []).filter((c) => c.dataFi);
  return (
    <div className="rounded-small border border-border">
      <h4 className="px-12 py-8 text-[12px] font-semibold text-text-secondary border-b border-border">Càrrecs cessats</h4>
      {carregant && !dades ? (
        <p className="px-12 py-8 text-[12px] text-text-tertiary">Carregant…</p>
      ) : error ? (
        <div className="p-8">
          <EstatError compacte error={error} onReintenta={recarrega} />
        </div>
      ) : cessats.length === 0 ? (
        <p className="px-12 py-8 text-[12px] text-text-tertiary">Cap cessament registrat.</p>
      ) : (
        <ul className="divide-y divide-border">
          {cessats.map((c) => (
            <li key={c.id} className="px-12 py-8 text-[12px]">
              <span className="font-medium text-text-primary">{c.persona?.nom ?? "Plaça vacant"}</span>
              <span className="text-text-secondary"> · {c.tipus.nom}</span>
              <span className="block text-text-tertiary">
                {c.dataInici ? `${data(c.dataInici)} – ` : "Fins al "}
                {data(c.dataFi)}
                {c.motiuFi && ` · ${c.motiuFi}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AfegeixCarrec({ obert, onTanca, organ, ambitId, onDesat }: { obert: boolean; onTanca: () => void; organ: AtlesOrganDetall; ambitId: string; onDesat: () => void }) {
  const toast = useToast();
  const { dades: config } = useConfiguracio(obert);
  const [tipusCarrecId, setTipus] = useState("");
  const [persona, setPersona] = useState<{ id: string; nom: string } | null>(null);
  const [dataInici, setDataInici] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (obert) {
      setTipus("");
      setPersona(null);
      setDataInici(new Date().toISOString().slice(0, 10));
      setError(null);
    }
  }, [obert]);
  const ocupats = new Set(organ.carrecs.filter((c) => !c.dataFi).map((c) => c.tipus.id));
  const carrecs = (config?.tipusCarrec ?? [])
    .filter((t) => t.actiu && (t.nivells.length === 0 || t.nivells.includes(organ.tipus.nivell)) && (t.categoria === "ORGANIC" || t.categoria === "TERRITORIAL" || t.categoria === "ALTRE"))
    .filter((t) => t.multiple || !ocupats.has(t.id))
    .sort((a, b) => a.ordre - b.ordre);
  const desa = async () => {
    if (!tipusCarrecId) return setError("Tria el càrrec.");
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch(ATLES_API.organCarrecs(organ.id), {
        method: "POST",
        json: { tipusCarrecId, personaId: persona?.id ?? null, estat: persona ? "OCUPAT" : "VACANT", dataInici: persona ? dataInici || null : null },
      });
      toast.success("Càrrec afegit");
      onDesat();
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut afegir el càrrec"));
    } finally {
      setEnviant(false);
    }
  };
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Afegeix un càrrec"
      descripcio={organ.nom}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            {persona ? "Afegeix i assigna" : "Afegeix com a vacant"}
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <Camp etiqueta="Càrrec" obligatori ajuda="Catàleg de càrrecs (Configuració). Els que no són múltiples i ja hi són no apareixen.">
          {(p) => (
            <select {...p} value={tipusCarrecId} onChange={(e) => setTipus(e.target.value)}>
              <option value="">{config ? "Tria un càrrec…" : "Carregant…"}</option>
              {carrecs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nom}
                </option>
              ))}
            </select>
          )}
        </Camp>
        {persona ? (
          <div className="flex items-center justify-between gap-8 rounded-small border border-border px-10 py-8">
            <span className="text-[13px] font-medium text-text-primary">{persona.nom}</span>
            <Button variant="ghost" size="sm" onClick={() => setPersona(null)}>
              Canvia
            </Button>
          </div>
        ) : (
          <CercadorPersona ambitId={ambitId} etiqueta="Persona (opcional: si no, queda vacant)" onTria={(p) => setPersona(p)} />
        )}
        {persona && (
          <Camp etiqueta="Data d'inici">
            {(p) => <input {...p} type="date" value={dataInici} onChange={(e) => setDataInici(e.target.value)} />}
          </Camp>
        )}
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}

function EditaOrgan({ obert, onTanca, organ, onDesat, onConflicte }: { obert: boolean; onTanca: () => void; organ: AtlesOrganDetall; onDesat: (o: AtlesOrganDetall) => void; onConflicte: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<AtlesOrganPatch>({ revisio: organ.revisio });
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicte, setConflicte] = useState(false);
  useEffect(() => {
    if (!obert) return;
    setError(null);
    setConflicte(false);
    setF({ revisio: organ.revisio, nom: organ.nom, estat: organ.estat, dataConstitucio: organ.dataConstitucio, dataEleccio: organ.dataEleccio, dataFiMandat: organ.dataFiMandat, mandatNum: organ.mandatNum, notes: organ.notes });
  }, [obert, organ]);
  const desa = async () => {
    setEnviant(true);
    setError(null);
    try {
      const r = await atlesFetch<AtlesOrganDetall>(ATLES_API.organ(organ.id), { method: "PATCH", json: { ...f, nom: f.nom?.trim() || undefined } });
      toast.success("Òrgan desat");
      onDesat(r);
      onTanca();
    } catch (e) {
      setConflicte(esConflicte(e));
      setError(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setEnviant(false);
    }
  };
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Edita l'òrgan"
      descripcio="Si no indiques la data de fi del mandat, es calcula amb la durada del tipus d'òrgan."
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
        <Camp etiqueta="Nom" className="sm:col-span-2">
          {(p) => <input {...p} value={f.nom ?? ""} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={200} />}
        </Camp>
        <Camp etiqueta="Estat">
          {(p) => (
            <select {...p} value={f.estat} onChange={(e) => setF({ ...f, estat: e.target.value as AtlesOrganEstat })}>
              {(["PROVISIONAL", "CONSTITUIT", "EN_RENOVACIO"] as const).map((s) => (
                <option key={s} value={s}>
                  {ESTAT_ORGAN[s]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Mandat núm.">
          {(p) => <input {...p} type="number" min={1} max={50} value={f.mandatNum ?? ""} onChange={(e) => setF({ ...f, mandatNum: e.target.value ? Number(e.target.value) : null })} />}
        </Camp>
        <Camp etiqueta="Data de constitució">
          {(p) => <input {...p} type="date" value={f.dataConstitucio ?? ""} onChange={(e) => setF({ ...f, dataConstitucio: e.target.value || null })} />}
        </Camp>
        <Camp etiqueta="Data d'elecció">
          {(p) => <input {...p} type="date" value={f.dataEleccio ?? ""} onChange={(e) => setF({ ...f, dataEleccio: e.target.value || null })} />}
        </Camp>
        <Camp etiqueta="Fi del mandat" ajuda="Opcional" className="sm:col-span-2">
          {(p) => <input {...p} type="date" value={f.dataFiMandat ?? ""} onChange={(e) => setF({ ...f, dataFiMandat: e.target.value || null })} />}
        </Camp>
        <Camp etiqueta="Notes" className="sm:col-span-2">
          {(p) => <textarea {...p} rows={3} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value || null })} maxLength={4000} />}
        </Camp>
        {error && (
          <div className="sm:col-span-2">
            <Avis
              to="error"
              accio={
                conflicte ? (
                  <Button size="sm" variant="secondary" onClick={() => { onConflicte(); onTanca(); }}>
                    <RotateCcw size={12} aria-hidden="true" />
                    Torna a carregar
                  </Button>
                ) : undefined
              }
            >
              {error}
            </Avis>
          </div>
        )}
      </div>
    </Dialeg>
  );
}
