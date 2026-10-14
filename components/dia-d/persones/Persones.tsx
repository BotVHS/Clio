"use client";

import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Pencil, Plus, Search, ShieldCheck, Trash2, UserX, Users } from "lucide-react";
import { DIAD_ENUMS, DIAD_RUTES, type EstatAcreditacio, type Pagina, type PersonaDades, type PersonaMinima, type RolPersona } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E } from "../etiquetes";
import { fmtNum } from "../format";
import { SelectorMunicipi } from "../selectors";
import { Avis, BotoIcona, Camp, CapcaleraPagina, ConfirmDialeg, Dialeg, EsqueletLlista, EstatBuit, EstatError, Interruptor, SensePermis, StatusPill, classeControl, useCopia } from "../ui";

interface Filtres {
  q: string;
  rol: RolPersona | "";
  municipiIne: string | null;
  assignat: "" | "si" | "no";
  acreditacio: EstatAcreditacio | "";
  senseDni: boolean;
  inactius: boolean;
}

const FILTRES_BUITS: Filtres = { q: "", rol: "", municipiIne: null, assignat: "", acreditacio: "", senseDni: false, inactius: false };

export function Persones() {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const edita = can("diad.persones", "EDIT");
  const potDades = can("diad.persones.dni");
  const [f, setF] = useState<Filtres>(FILTRES_BUITS);
  const [form, setForm] = useState<PersonaMinima | "nova" | null>(null);
  const [revela, setRevela] = useState<PersonaMinima | null>(null);
  const [esborra, setEsborra] = useState<PersonaMinima | null>(null);
  const qc = useQueryClient();
  const { success, error } = useToast();
  const params = { q: f.q.trim(), rol: f.rol, municipiIne: f.municipiIne, assignat: f.assignat, acreditacio: f.acreditacio, senseDni: f.senseDni, actiu: f.inactius ? "0" : "" };
  const q = useInfiniteQuery({
    queryKey: claus(eleccioId).persones(params),
    queryFn: ({ pageParam }) => diadFetch<Pagina<PersonaMinima>>(ambParams(DIAD_RUTES.persones(eleccioId), { ...params, limit: 100, cursor: pageParam })),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.seguent,
    enabled: can("diad.persones"),
  });
  const del = useMutation({
    mutationFn: (p: PersonaMinima) => diadFetch(DIAD_RUTES.persona(eleccioId, p.id), { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success("Persona eliminada");
      setEsborra(null);
    },
    onError: (err) => error(missatgeError(err)),
  });

  if (!can("diad.persones")) return <SensePermis text="Cal el permís «Interventors i apoderats» per veure les persones." />;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;
  const filtrant = JSON.stringify(f) !== JSON.stringify(FILTRES_BUITS);

  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol="Persones"
        icona={Users}
        descripcio="Interventors, apoderats i coordinadors. El DNI i el telèfon es mostren emmascarats; veure'ls en clar requereix permís específic i queda registrat."
        accions={
          edita ? (
            <Button onClick={() => setForm("nova")}>
              <Plus size={14} aria-hidden="true" /> Nova persona
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-10 lg:grid-cols-4">
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor="cerca-persones" className="block text-[12px] font-semibold text-text-primary">
            Nom
          </label>
          <div className="relative mt-4">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
            <input id="cerca-persones" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Cerca pel nom" className={`${classeControl} pl-28`} />
          </div>
        </div>
        <Camp etiqueta="Rol">
          {(p) => (
            <select {...p} value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value as RolPersona | "" })}>
              <option value="">Tots</option>
              {DIAD_ENUMS.rol.map((r) => (
                <option key={r} value={r}>
                  {E.rol[r]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Assignació">
          {(p) => (
            <select {...p} value={f.assignat} onChange={(e) => setF({ ...f, assignat: e.target.value as Filtres["assignat"] })}>
              <option value="">Totes</option>
              <option value="si">Amb assignació</option>
              <option value="no">Sense assignació</option>
            </select>
          )}
        </Camp>
        <div className="col-span-2 sm:col-span-1">
          <Camp etiqueta="Acreditació">
            {(p) => (
              <select {...p} value={f.acreditacio} onChange={(e) => setF({ ...f, acreditacio: e.target.value as EstatAcreditacio | "" })}>
                <option value="">Totes</option>
                {DIAD_ENUMS.estatAcreditacio.map((a) => (
                  <option key={a} value={a}>
                    {E.estatAcreditacio[a]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        </div>
        <div className="col-span-2">
          <p id="f-mun-p" className="text-[12px] font-semibold text-text-primary">
            Municipi del cens
          </p>
          <div className="mt-4">
            <SelectorMunicipi valor={f.municipiIne} onChange={(v) => setF({ ...f, municipiIne: v })} describedBy="f-mun-p" etiqueta="Filtra per municipi" />
          </div>
        </div>
        <div className="col-span-2 flex flex-wrap items-end gap-14">
          <label className="inline-flex items-center gap-6 text-[13px] min-h-[36px]">
            <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={f.senseDni} onChange={(e) => setF({ ...f, senseDni: e.target.checked })} /> Sense DNI
          </label>
          <label className="inline-flex items-center gap-6 text-[13px] min-h-[36px]">
            <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={f.inactius} onChange={(e) => setF({ ...f, inactius: e.target.checked })} /> Només desactivades
          </label>
          {filtrant && (
            <button type="button" onClick={() => setF(FILTRES_BUITS)} className="text-[13px] font-medium text-brand hover:underline min-h-[36px]">
              Neteja els filtres
            </button>
          )}
        </div>
      </div>

      {q.isLoading ? (
        <EsqueletLlista files={6} etiqueta="Carregant persones…" />
      ) : q.isError ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          {filtrant ? (
            <EstatBuit icona={Search} titol="Cap persona coincideix amb els filtres" accio={<Button variant="secondary" onClick={() => setF(FILTRES_BUITS)}>Neteja els filtres</Button>} />
          ) : (
            <EstatBuit
              icona={Users}
              titol="Encara no hi ha persones"
              text="Importa la llista d'interventors i apoderats o dona-les d'alta una a una."
              accio={edita ? <Button onClick={() => setForm("nova")}>Nova persona</Button> : undefined}
            />
          )}
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          <p className="px-14 py-8 text-[12px] text-text-secondary border-b border-border" aria-live="polite">
            {items.length < total ? `Mostrant ${fmtNum(items.length)} de ${fmtNum(total)} persones` : `${fmtNum(total)} persones`}
          </p>
          <table className="hidden md:table w-full text-[13px]">
            <caption className="sr-only">Persones de l&apos;elecció</caption>
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary bg-background">
                <th scope="col" className="px-14 py-8 font-semibold">Nom</th>
                <th scope="col" className="px-8 py-8 font-semibold">Rol</th>
                <th scope="col" className="px-8 py-8 font-semibold">Municipi</th>
                <th scope="col" className="px-8 py-8 font-semibold">DNI</th>
                <th scope="col" className="px-8 py-8 font-semibold">Telèfon</th>
                <th scope="col" className="px-8 py-8 font-semibold">Estat</th>
                <th scope="col" className="px-14 py-8"><span className="sr-only">Accions</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className="border-t border-border h-[48px] hover:bg-background">
                  <th scope="row" className="px-14 text-left font-semibold text-text-primary">{p.nom}</th>
                  <td className="px-8 text-text-secondary">{E.rol[p.rolPrincipal]}</td>
                  <td className="px-8 text-text-secondary">{p.municipiIne ? nomMunicipi(p.municipiIne) : "—"}</td>
                  <td className="px-8 font-mono text-[12px] text-text-secondary">{p.dniMascara ?? <span className="font-sans text-amber-800">Sense DNI</span>}</td>
                  <td className="px-8 font-mono text-[12px] text-text-secondary">{p.telefonMascara ?? "—"}</td>
                  <td className="px-8"><Pills p={p} /></td>
                  <td className="px-14">
                    <Accions p={p} edita={edita} potDades={potDades} onRevela={() => setRevela(p)} onEdita={() => setForm(p)} onElimina={() => setEsborra(p)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="md:hidden divide-y divide-border">
            {items.map((p) => (
              <li key={p.id} className="px-12 py-12">
                <div className="flex items-start justify-between gap-8">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-text-primary">{p.nom}</p>
                    <p className="text-[12px] text-text-secondary">
                      {E.rol[p.rolPrincipal]}
                      {p.municipiIne ? ` · ${nomMunicipi(p.municipiIne)}` : ""}
                    </p>
                    <p className="text-[12px] font-mono text-text-secondary mt-2">
                      {p.dniMascara ?? "Sense DNI"} · {p.telefonMascara ?? "sense telèfon"}
                    </p>
                    <div className="mt-6"><Pills p={p} /></div>
                  </div>
                  <Accions p={p} edita={edita} potDades={potDades} onRevela={() => setRevela(p)} onEdita={() => setForm(p)} onElimina={() => setEsborra(p)} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {q.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
            Carrega&apos;n més
          </Button>
        </div>
      )}

      {form && <FormPersona p={form === "nova" ? null : form} onTanca={() => setForm(null)} />}
      {revela && <DadesPersona p={revela} onTanca={() => setRevela(null)} />}
      <ConfirmDialeg
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol={`Segur que vols eliminar ${esborra?.nom ?? "aquesta persona"}?`}
        text={`S'eliminaran també les seves assignacions${esborra?.assignacions ? ` (${esborra.assignacions})` : ""}, coordinacions i accessos de camp. És la supressió de dades (RGPD) i no es pot desfer. Si només vols que deixi de participar, desactiva-la.`}
        textConfirma="Elimina definitivament"
        perill
        ocupat={del.isPending}
        onConfirma={() => esborra && del.mutate(esborra)}
      />
    </div>
  );
}

function Pills({ p }: { p: PersonaMinima }) {
  return (
    <div className="flex flex-wrap gap-4">
      {!p.actiu && <StatusPill to="neutre" petita>Desactivada</StatusPill>}
      {p.assignacions === 0 ? <StatusPill to="avis" petita>Sense assignar</StatusPill> : <StatusPill to="ok" petita>{p.assignacions} {p.assignacions === 1 ? "assignació" : "assignacions"}</StatusPill>}
      {!p.consentiment && <StatusPill to="avis" petita icona={ShieldCheck}>Sense consentiment</StatusPill>}
    </div>
  );
}

function Accions({ p, edita, potDades, onRevela, onEdita, onElimina }: { p: PersonaMinima; edita: boolean; potDades: boolean; onRevela: () => void; onEdita: () => void; onElimina: () => void }) {
  return (
    <div className="flex items-center justify-end gap-4 shrink-0">
      {potDades && (p.dniMascara || p.telefonMascara || p.teEmail) && (
        <BotoIcona etiqueta={`Mostra les dades de contacte de ${p.nom}`} onClick={onRevela}>
          <Eye size={14} aria-hidden="true" />
        </BotoIcona>
      )}
      {edita && (
        <>
          <BotoIcona etiqueta={`Edita ${p.nom}`} onClick={onEdita}>
            <Pencil size={14} aria-hidden="true" />
          </BotoIcona>
          <BotoIcona etiqueta={`Elimina ${p.nom}`} perill onClick={onElimina}>
            <Trash2 size={14} aria-hidden="true" />
          </BotoIcona>
        </>
      )}
    </div>
  );
}

/** Mostra DNI/telèfon/correu en clar després d'una confirmació explícita (consulta auditada). */
function DadesPersona({ p, onTanca }: { p: PersonaMinima; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const [copiat, copia] = useCopia();
  const m = useMutation({ mutationFn: () => diadFetch<PersonaDades>(DIAD_RUTES.personaDades(eleccioId, p.id)) });
  if (!m.data) {
    return (
      <ConfirmDialeg
        obert
        onTanca={onTanca}
        titol={`Veure les dades de ${p.nom}?`}
        text="Es mostraran el DNI, el telèfon i el correu en clar. La consulta queda registrada a l'auditoria amb el teu nom. Fes-ho només si ho necessites (credencials, contacte del dia)."
        textConfirma="Mostra les dades"
        ocupat={m.isPending}
        onConfirma={() => m.mutate()}
      >
        {m.isError ? <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p> : null}
      </ConfirmDialeg>
    );
  }
  const d = m.data;
  const files: [string, string | null][] = [
    ["DNI", d.dni],
    ["Telèfon", d.telefon],
    ["Correu", d.email],
  ];
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol={d.nom}
      descripcio="Dades personals en clar. No les copiïs a canals no segurs."
      peu={
        <Button onClick={onTanca}>
          <EyeOff size={14} aria-hidden="true" /> Amaga
        </Button>
      }
    >
      <dl className="space-y-8">
        {files.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-12 rounded-small border border-border px-12 py-8">
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold text-text-secondary">{k}</dt>
              <dd className="text-[14px] font-mono text-text-primary break-all">{v ?? "—"}</dd>
            </div>
            {v && (
              <Button size="sm" variant="secondary" onClick={() => copia(k, v)}>
                {copiat === k ? "Copiat" : "Copia"}
              </Button>
            )}
          </div>
        ))}
        {d.notes && <p className="text-[12px] text-text-secondary">Notes: {d.notes}</p>}
      </dl>
    </Dialeg>
  );
}

function FormPersona({ p, onTanca }: { p: PersonaMinima | null; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [nom, setNom] = useState(p?.nom ?? "");
  const [rol, setRol] = useState<RolPersona>(p?.rolPrincipal ?? "INTERVENTOR");
  const [ine, setIne] = useState<string | null>(p?.municipiIne ?? null);
  const [dni, setDni] = useState("");
  const [telefon, setTelefon] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [consentiment, setConsentiment] = useState(p?.consentiment ?? false);
  const [actiu, setActiu] = useState(p?.actiu ?? true);
  const [intent, setIntent] = useState(false);
  const errors = {
    nom: !nom.trim() ? "El nom és obligatori" : null,
    email: email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "Correu invàlid" : null,
    telefon: telefon && !/^[+\d][\d\s-]{7,}$/.test(telefon.trim()) ? "Telèfon invàlid" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const m = useMutation({
    mutationFn: () => {
      const cos: Record<string, unknown> = { nom: nom.trim(), rolPrincipal: rol, municipiIne: ine, consentimentRecollit: consentiment };
      // En editar, els camps xifrats buits no es toquen
      if (dni.trim()) cos.dni = dni.trim();
      if (telefon.trim()) cos.telefon = telefon.trim();
      if (email.trim()) cos.email = email.trim();
      if (notes.trim()) cos.notes = notes.trim();
      if (p) cos.actiu = actiu;
      return p ? diadFetch<PersonaMinima>(DIAD_RUTES.persona(eleccioId, p.id), { method: "PATCH", json: cos }) : diadFetch<PersonaMinima>(DIAD_RUTES.persones(eleccioId), { method: "POST", json: cos });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success(p ? "Persona actualitzada" : "Persona afegida");
      onTanca();
    },
  });
  const envia = () => {
    setIntent(true);
    if (valid) m.mutate();
  };
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol={p ? `Edita ${p.nom}` : "Nova persona"}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending}>
            {p ? "Desa" : "Afegeix"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          envia();
        }}
      >
        <Avis to="neutre" icona={ShieldCheck}>
          Només demanem les dades imprescindibles per acreditar la persona i contactar-hi el dia de la votació. Es purgaran automàticament en la data configurada.
        </Avis>
        <Camp etiqueta="Nom i cognoms" obligatori error={intent ? errors.nom : null}>
          {(pp) => <input {...pp} data-autofocus value={nom} maxLength={160} onChange={(e) => setNom(e.target.value)} autoComplete="off" />}
        </Camp>
        <Camp etiqueta="Rol principal">
          {(pp) => (
            <select {...pp} value={rol} onChange={(e) => setRol(e.target.value as RolPersona)}>
              {DIAD_ENUMS.rol.map((r) => (
                <option key={r} value={r}>
                  {E.rol[r]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Municipi on vota (cens)" ajuda="Per comprovar si pot votar a la mesa on actua (art. 79.1 LOREG).">
          {(pp) => <SelectorMunicipi id={pp.id} valor={ine} onChange={setIne} describedBy={pp["aria-describedby"]} />}
        </Camp>
        <div className="grid gap-12 sm:grid-cols-2">
          <Camp etiqueta="DNI o NIE" ajuda={p ? (p.dniMascara ? `Actual: ${p.dniMascara}. Deixa-ho buit per no canviar-lo.` : "Encara no en té.") : "Necessari per a la credencial."}>
            {(pp) => <input {...pp} value={dni} maxLength={20} onChange={(e) => setDni(e.target.value.toUpperCase())} autoComplete="off" />}
          </Camp>
          <Camp etiqueta="Telèfon mòbil" error={errors.telefon} ajuda={p?.telefonMascara ? `Actual: ${p.telefonMascara}` : undefined}>
            {(pp) => <input {...pp} type="tel" inputMode="tel" value={telefon} maxLength={30} onChange={(e) => setTelefon(e.target.value)} autoComplete="off" />}
          </Camp>
        </div>
        <Camp etiqueta="Correu" error={errors.email} ajuda={p?.teEmail ? "Ja en té un de desat. Deixa-ho buit per no canviar-lo." : undefined}>
          {(pp) => <input {...pp} type="email" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />}
        </Camp>
        <Camp etiqueta="Notes internes">
          {(pp) => <textarea {...pp} rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} className={`${pp.className} h-auto py-8`} />}
        </Camp>
        <div className="rounded-small border border-border p-12 space-y-12">
          <Interruptor actiu={consentiment} onChange={setConsentiment} etiqueta="Consentiment explícit recollit" descripcio="La persona ha acceptat el tractament de les seves dades per al Dia D (art. 9.2 RGPD)." />
          {p && <Interruptor actiu={actiu} onChange={setActiu} etiqueta="Activa" descripcio="Desactivar-la revoca els seus accessos de camp." />}
        </div>
        {p && !actiu && p.actiu && (
          <p className="flex items-center gap-6 text-[12px] text-amber-800">
            <UserX size={13} aria-hidden="true" /> En desar, se&apos;n revocaran els accessos de camp.
          </p>
        )}
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
        <button type="submit" className="sr-only">Desa</button>
      </form>
    </Dialeg>
  );
}
