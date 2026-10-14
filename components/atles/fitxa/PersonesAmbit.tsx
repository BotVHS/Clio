"use client";

/**
 * Persones i contactes d'un àmbit. Només amb el permís atles.persones: la llista queda
 * a l'auditoria i cada revelació de telèfon o correu (botó "Mostra el contacte") també.
 * Sense permís es mostra l'explicació (no s'amaga la secció).
 */

import { useEffect, useState } from "react";
import { Eye, Mail, Pencil, Phone, Plus, Search, ShieldAlert, UserRound, UserX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import {
  ATLES_API,
  type AtlesFitxaAmbit,
  type AtlesPersonaContacte,
  type AtlesPersonaCrea,
  type AtlesPersonaResum,
  type AtlesPersonesLlista,
  type AtlesSexe,
} from "@/lib/atles-contracte";
import { ambParams, atlesFetch, missatgeError, useAtlesDades } from "./base/api";
import { Avis, CLASSE_CAMP, Camp, Carregant, Confirmacio, Dialeg, EstatBuit, EstatError, Interruptor, Panell, Pill, SensePermis } from "./base/ui";
import { SEXE } from "./base/format";

export function PersonesAmbit({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const perm = fitxa.permisos.persones;
  if (perm === "NONE") return <SensePermis text="Les dades de persones i contactes requereixen el permís «Atles: persones». Demana-l'hi a una persona administradora." />;
  return <Llista fitxa={fitxa} potEditar={perm === "EDIT" && fitxa.potEditar} />;
}

function Llista({ fitxa, potEditar }: { fitxa: AtlesFitxaAmbit; potEditar: boolean }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [qActiva, setQActiva] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [acumulades, setAcumulades] = useState<AtlesPersonaResum[]>([]);
  const url = ambParams(ATLES_API.persones, { ambit: fitxa.ambit.id, q: qActiva.length >= 2 ? qActiva : null, limit: 50, cursor });
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesPersonesLlista>(url);
  const [editant, setEditant] = useState<AtlesPersonaResum | "nova" | null>(null);
  const [anonimitza, setAnonimitza] = useState<AtlesPersonaResum | null>(null);
  const [contactes, setContactes] = useState<Record<string, AtlesPersonaContacte | "carregant">>({});

  useEffect(() => {
    const t = setTimeout(() => {
      setCursor(null);
      setAcumulades([]);
      setQActiva(q.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!dades) return;
    setAcumulades((prev) => (cursor ? [...prev, ...dades.persones.filter((p) => !prev.some((x) => x.id === p.id))] : dades.persones));
  }, [dades, cursor]);

  const reinicia = () => {
    setCursor(null);
    setAcumulades([]);
    recarrega();
  };

  const mostraContacte = async (p: AtlesPersonaResum) => {
    setContactes((c) => ({ ...c, [p.id]: "carregant" }));
    try {
      const r = await atlesFetch<AtlesPersonaContacte>(ATLES_API.personaContacte(p.id));
      setContactes((c) => ({ ...c, [p.id]: r }));
    } catch (e) {
      setContactes((c) => {
        const n = { ...c };
        delete n[p.id];
        return n;
      });
      toast.error(missatgeError(e, "No s'ha pogut obtenir el contacte"));
    }
  };

  return (
    <div className="space-y-16">
      <Avis to="avis" icona={ShieldAlert} titol="Dades personals protegides (RGPD, art. 9)">
        Aquesta llista i cada consulta de telèfon o correu queden registrades a l&apos;auditoria amb el teu nom. Consulta només el que necessitis per a la tasca.
      </Avis>
      <Panell
        titol="Persones"
        icona={UserRound}
        padding="p-0"
        accions={
          potEditar && (
            <Button size="sm" onClick={() => setEditant("nova")} className="min-h-[32px]">
              <Plus size={12} aria-hidden="true" />
              Afegeix una persona
            </Button>
          )
        }
      >
        <div className="p-12 border-b border-border">
          <div className="relative">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nom o cognoms…" aria-label="Cerca persones" className={`${CLASSE_CAMP} pl-32`} />
          </div>
        </div>
        {carregant && acumulades.length === 0 ? (
          <div className="p-12">
            <Carregant files={4} />
          </div>
        ) : error && acumulades.length === 0 ? (
          <div className="p-12">
            <EstatError error={error} onReintenta={recarrega} />
          </div>
        ) : acumulades.length === 0 ? (
          <div className="p-16">
            <EstatBuit compacte icona={UserRound} titol={qActiva ? "Cap persona coincideix amb la cerca" : "Encara no hi ha persones en aquest àmbit"} accio={potEditar && !qActiva ? <Button size="sm" onClick={() => setEditant("nova")}>Afegeix la primera</Button> : undefined} />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {acumulades.map((p) => {
              const c = contactes[p.id];
              const items: ItemMenu[] = [];
              if (!c) items.push({ id: "contacte", label: "Mostra el contacte", hint: "Queda registrat", icon: <Eye size={14} />, onSelect: () => mostraContacte(p) });
              if (potEditar) {
                items.push({ id: "edita", label: "Edita", icon: <Pencil size={14} />, onSelect: () => setEditant(p) });
                items.push({ id: "anonimitza", label: "Anonimitza…", hint: "Supressió RGPD; conserva els càrrecs històrics", icon: <UserX size={14} />, tone: "danger", separat: true, onSelect: () => setAnonimitza(p) });
              }
              return (
                <li key={p.id} className="flex items-start gap-10 px-14 py-10">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-text-primary">
                      {p.nom ?? "Nom no visible"}
                      {p.sexe && <span className="ml-6 text-[11px] font-normal text-text-tertiary">{SEXE[p.sexe]}</span>}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
                      {p.afiliat && <Pill to="marca">Afiliat/da</Pill>}
                      {p.ambit && p.ambit.id !== fitxa.ambit.id && <span>{p.ambit.nom}</span>}
                      {p.carrecs.map((cc) => (
                        <Pill key={cc}>{cc}</Pill>
                      ))}
                    </div>
                    {c === "carregant" && <p className="mt-6 text-[12px] text-text-tertiary">Obtenint el contacte…</p>}
                    {c && c !== "carregant" && (
                      <div className="mt-6 flex flex-wrap gap-8">
                        {c.telefon ? (
                          <a href={`tel:${c.telefon.replace(/\s/g, "")}`} className="inline-flex items-center gap-6 min-h-[32px] px-10 rounded-small border border-border text-[12px] font-medium text-text-primary hover:bg-background">
                            <Phone size={12} aria-hidden="true" />
                            {c.telefon}
                          </a>
                        ) : (
                          <span className="text-[12px] text-text-tertiary">Sense telèfon</span>
                        )}
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className="inline-flex items-center gap-6 min-h-[32px] px-10 rounded-small border border-border text-[12px] font-medium text-text-primary hover:bg-background">
                            <Mail size={12} aria-hidden="true" />
                            {c.email}
                          </a>
                        ) : (
                          <span className="text-[12px] text-text-tertiary">Sense correu</span>
                        )}
                      </div>
                    )}
                  </div>
                  {!c && (
                    <Button variant="ghost" size="sm" onClick={() => mostraContacte(p)} className="hidden sm:inline-flex min-h-[32px]" aria-label={`Mostra el contacte de ${p.nom ?? "la persona"} (queda registrat)`}>
                      <Eye size={12} aria-hidden="true" />
                      Contacte
                    </Button>
                  )}
                  <MenuAccions label={`Accions de ${p.nom ?? "la persona"}`} items={items} />
                </li>
              );
            })}
          </ul>
        )}
        {dades?.seguent && (
          <div className="p-12 border-t border-border text-center">
            <Button variant="secondary" size="sm" loading={carregant} onClick={() => setCursor(dades.seguent)}>
              Carrega&apos;n més
            </Button>
          </div>
        )}
      </Panell>

      <EditorPersona obert={!!editant} persona={editant === "nova" ? null : editant} ambitId={fitxa.ambit.id} onTanca={() => setEditant(null)} onDesat={reinicia} />
      <Confirmacio
        obert={!!anonimitza}
        onTanca={() => setAnonimitza(null)}
        titol={`Anonimitza ${anonimitza?.nom ?? ""}`}
        text="S'esborren el nom, el contacte i les notes. Els càrrecs històrics es conserven com a «Persona eliminada». No es pot desfer."
        textBoto="Anonimitza"
        perillos
        onConfirma={async () => {
          if (!anonimitza) return;
          await atlesFetch(ATLES_API.persona(anonimitza.id), { method: "DELETE" });
          toast.success("Persona anonimitzada");
          reinicia();
        }}
      />
    </div>
  );
}

function EditorPersona({ obert, persona, ambitId, onTanca, onDesat }: { obert: boolean; persona: AtlesPersonaResum | null; ambitId: string; onTanca: () => void; onDesat: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<AtlesPersonaCrea>({ nom: "" });
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!obert) return;
    setError(null);
    if (persona) {
      const [nom, ...resta] = (persona.nom ?? "").split(" ");
      setF({ nom, cognoms: resta.join(" ") || null, sexe: persona.sexe, afiliat: persona.afiliat });
    } else setF({ nom: "", cognoms: null, sexe: null, afiliat: false, ambitId, visibilitat: "PRIVADA" });
  }, [obert, persona, ambitId]);

  const desa = async () => {
    if (!f.nom.trim()) return setError("Cal el nom.");
    setEnviant(true);
    setError(null);
    const cos: AtlesPersonaCrea = { ...f, nom: f.nom.trim(), cognoms: f.cognoms?.trim() || null };
    // En editar, els camps de contacte buits no es toquen (no els hem revelat)
    if (persona) {
      if (!cos.telefon) delete cos.telefon;
      if (!cos.email) delete cos.email;
    }
    try {
      if (persona) await atlesFetch(ATLES_API.persona(persona.id), { method: "PATCH", json: cos });
      else await atlesFetch(ATLES_API.persones, { method: "POST", json: { ...cos, telefon: cos.telefon || null, email: cos.email || null } });
      toast.success(persona ? "Persona actualitzada" : "Persona afegida");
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
      titol={persona ? "Edita la persona" : "Afegeix una persona"}
      descripcio="Dades mínimes: no recollim DNI. El sexe només serveix per a la paritat de les llistes."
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
      <div className="space-y-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <Camp etiqueta="Nom" obligatori>
            {(p) => <input {...p} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={120} autoComplete="off" />}
          </Camp>
          <Camp etiqueta="Cognoms">
            {(p) => <input {...p} value={f.cognoms ?? ""} onChange={(e) => setF({ ...f, cognoms: e.target.value })} maxLength={160} autoComplete="off" />}
          </Camp>
          <Camp etiqueta="Sexe">
            {(p) => (
              <select {...p} value={f.sexe ?? ""} onChange={(e) => setF({ ...f, sexe: (e.target.value || null) as AtlesSexe | null })}>
                <option value="">Sense informar</option>
                {(Object.keys(SEXE) as AtlesSexe[]).map((s) => (
                  <option key={s} value={s}>
                    {SEXE[s]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Data d'afiliació">
            {(p) => <input {...p} type="date" value={f.dataAfiliacio ?? ""} onChange={(e) => setF({ ...f, dataAfiliacio: e.target.value || null })} />}
          </Camp>
          <Camp etiqueta="Telèfon" ajuda={persona ? "Deixa-ho en blanc per no canviar-lo" : undefined}>
            {(p) => <input {...p} type="tel" inputMode="tel" value={f.telefon ?? ""} onChange={(e) => setF({ ...f, telefon: e.target.value })} autoComplete="off" />}
          </Camp>
          <Camp etiqueta="Correu electrònic" ajuda={persona ? "Deixa-ho en blanc per no canviar-lo" : undefined}>
            {(p) => <input {...p} type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" />}
          </Camp>
        </div>
        <Interruptor actiu={!!f.afiliat} onChange={(v) => setF({ ...f, afiliat: v })} etiqueta="És persona afiliada" descripcio="Base legal: art. 9.2.d RGPD (membres del partit)" />
        <Camp etiqueta="Notes" ajuda="Visibles només amb el permís de persones.">
          {(p) => <textarea {...p} rows={3} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value || null })} maxLength={4000} />}
        </Camp>
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
