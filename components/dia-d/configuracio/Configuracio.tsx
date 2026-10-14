"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Bot, CalendarCog, Flag, Pencil, Plus, Power, Timer, Trash2, Trash, Vote } from "lucide-react";
import {
  DIAD_ENUMS,
  DIAD_RUTES,
  type Candidatura,
  type EleccioDetall,
  type EstatEleccio,
  type Prioritat,
  type TipusEleccio,
} from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { diadFetch, missatgeError } from "../api";
import { claus, useDiaD, useEleccio } from "../DiaDContext";
import { E, TO_ELECCIO } from "../etiquetes";
import { fmtDataCurta, fmtDataLlarga } from "../format";
import { Avis, BotoIcona, Camp, ConfirmDialeg, Dialeg, EsqueletLlista, EstatBuit, EstatError, InputHora, Interruptor, Panell, StatusPill } from "../ui";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const TRANSICIONS: Record<EstatEleccio, EstatEleccio[]> = {
  PREPARACIO: ["ACTIVA", "ARXIVADA"],
  ACTIVA: ["PREPARACIO", "ESCRUTINI", "TANCADA"],
  ESCRUTINI: ["ACTIVA", "TANCADA"],
  TANCADA: ["ESCRUTINI", "ARXIVADA"],
  ARXIVADA: [],
};

const TEXT_TRANSICIO: Record<EstatEleccio, { boto: string; avis: string }> = {
  PREPARACIO: { boto: "Torna a preparació", avis: "El war room deixarà d'estar en directe i s'aturarà l'escalada automàtica." },
  ACTIVA: { boto: "Activa el Dia D", avis: "Afecta tots els usuaris: el war room passa a «En directe», s'activa l'escalada automàtica i els interventors veuran la jornada activa." },
  ESCRUTINI: { boto: "Passa a escrutini", avis: "Indica que la votació s'ha tancat i comença l'escrutini a les meses." },
  TANCADA: { boto: "Tanca l'elecció", avis: "Es dona per acabada la jornada. Es podran continuar revisant actes i resultats." },
  ARXIVADA: { boto: "Arxiva", avis: "Acció definitiva: l'elecció quedarà només de lectura i els accessos de camp deixaran de funcionar." },
};

export function Configuracio() {
  const q = useEleccio();
  const { can } = useDiaD();
  const edita = can("diad.configuracio", "EDIT");
  if (q.isLoading) return <EsqueletLlista files={4} alcada="h-[120px]" etiqueta="Carregant la configuració…" />;
  if (q.isError || !q.data) return <EstatError error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  return (
    <div className="space-y-16">
      {!edita && (
        <Avis to="neutre">Només lectura: cal el permís «Configuració d&apos;eleccions» per fer canvis.</Avis>
      )}
      {e.estat === "ARXIVADA" && <Avis to="neutre">Aquesta elecció està arxivada i no es pot modificar.</Avis>}
      <div className="grid gap-16 xl:grid-cols-2">
        <General e={e} edita={edita && e.estat !== "ARXIVADA"} />
        <EstatPanell e={e} edita={edita} />
      </div>
      <Candidatures edita={edita && e.estat !== "ARXIVADA"} tipus={e.tipus} />
      <div className="grid gap-16 xl:grid-cols-2">
        <Escalat e={e} edita={edita && e.estat !== "ARXIVADA"} />
        <Alertes e={e} edita={edita && e.estat !== "ARXIVADA"} />
      </div>
      <div className="grid gap-16 xl:grid-cols-2">
        <IaExterna e={e} edita={edita && e.estat !== "ARXIVADA"} />
        <Purga e={e} edita={edita && e.estat !== "ARXIVADA"} />
      </div>
    </div>
  );
}

/** Mutació PATCH de l'elecció amb actualització de la memòria cau. */
function usePatchEleccio() {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  return useMutation({
    mutationFn: (cos: Record<string, unknown>) => diadFetch<EleccioDetall>(DIAD_RUTES.eleccio(eleccioId), { method: "PATCH", json: cos }),
    onSuccess: (d) => {
      qc.setQueryData(claus(eleccioId).eleccio, d);
      qc.invalidateQueries({ queryKey: ["diad", "eleccions"] });
      success("Canvis desats");
    },
    onError: (err) => error(missatgeError(err)),
  });
}

function General({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const [f, setF] = useState({ nom: e.nom, tipus: e.tipus, data: e.data, ambit: e.ambitDescripcio ?? "", obertura: e.horaObertura, tancament: e.horaTancament, avanc: e.horesAvanc.join(", ") });
  useEffect(() => {
    setF({ nom: e.nom, tipus: e.tipus, data: e.data, ambit: e.ambitDescripcio ?? "", obertura: e.horaObertura, tancament: e.horaTancament, avanc: e.horesAvanc.join(", ") });
  }, [e]);
  const hores = f.avanc.split(/[,\s]+/).filter(Boolean);
  const errors = {
    nom: !f.nom.trim() ? "El nom és obligatori" : null,
    obertura: !HHMM.test(f.obertura) ? "Hora de 24 h (p. ex. 09:00)" : null,
    tancament: !HHMM.test(f.tancament) ? "Hora de 24 h (p. ex. 09:00)" : f.tancament <= f.obertura ? "Ha de ser posterior a l'obertura" : null,
    avanc: hores.some((h) => !HHMM.test(h)) ? "Hores en format HH:mm separades per comes" : hores.length > 8 ? "Màxim 8 hores" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  return (
    <Panell titol="Dades generals" icona={CalendarCog}>
      <form
        className="space-y-12"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!valid) return;
          m.mutate({ nom: f.nom.trim(), tipus: f.tipus, data: f.data, ambitDescripcio: f.ambit.trim() || null, horaObertura: f.obertura, horaTancament: f.tancament, horesAvanc: hores });
        }}
      >
        <Camp etiqueta="Nom" error={errors.nom}>
          {(p) => <input {...p} value={f.nom} disabled={!edita} maxLength={160} onChange={(ev) => setF({ ...f, nom: ev.target.value })} />}
        </Camp>
        <div className="grid gap-12 sm:grid-cols-2">
          <Camp etiqueta="Tipus">
            {(p) => (
              <select {...p} value={f.tipus} disabled={!edita} onChange={(ev) => setF({ ...f, tipus: ev.target.value as TipusEleccio })}>
                {DIAD_ENUMS.tipusEleccio.map((t) => (
                  <option key={t} value={t}>
                    {E.tipusEleccio[t]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Data de la votació" ajuda={fmtDataLlarga(f.data)}>
            {(p) => <input {...p} type="date" value={f.data} disabled={!edita} onChange={(ev) => setF({ ...f, data: ev.target.value })} />}
          </Camp>
        </div>
        <Camp etiqueta="Àmbit">
          {(p) => <input {...p} value={f.ambit} disabled={!edita} maxLength={300} onChange={(ev) => setF({ ...f, ambit: ev.target.value })} />}
        </Camp>
        <div className="grid gap-12 grid-cols-2">
          <Camp etiqueta="Obertura de les meses" error={errors.obertura}>
            {(p) => <InputHora {...p} value={f.obertura} disabled={!edita} onChange={(v) => setF({ ...f, obertura: v })} />}
          </Camp>
          <Camp etiqueta="Tancament" error={errors.tancament}>
            {(p) => <InputHora {...p} value={f.tancament} disabled={!edita} onChange={(v) => setF({ ...f, tancament: v })} />}
          </Camp>
        </div>
        <Camp etiqueta="Hores d'avanç de participació" ajuda="Hores en què els interventors comuniquen el nombre de votants (p. ex. 11:00, 14:00, 18:00)." error={errors.avanc}>
          {(p) => <input {...p} value={f.avanc} disabled={!edita} onChange={(ev) => setF({ ...f, avanc: ev.target.value })} placeholder="11:00, 14:00, 18:00" />}
        </Camp>
        {edita && (
          <div className="flex justify-end">
            <Button type="submit" loading={m.isPending} disabled={!valid}>
              Desa les dades
            </Button>
          </div>
        )}
      </form>
    </Panell>
  );
}

function EstatPanell({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const [desti, setDesti] = useState<EstatEleccio | null>(null);
  const transicions = TRANSICIONS[e.estat];
  return (
    <Panell titol="Estat de l'elecció" icona={Power}>
      <div className="flex flex-wrap items-center gap-8">
        <StatusPill to={TO_ELECCIO[e.estat]}>{E.estatEleccio[e.estat]}</StatusPill>
        <span className="text-[12px] text-text-secondary">Resultats difusibles des de les {e.difusioResultatsDes ? new Date(e.difusioResultatsDes).toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Madrid" }) : "—"} del dia de la votació</span>
      </div>
      <dl className="mt-14 grid grid-cols-2 gap-8 text-[12px]">
        {(
          [
            ["Candidatures", e.comptadors.candidatures],
            ["Col·legis", e.comptadors.colegis],
            ["Meses", e.comptadors.meses],
            ["Persones", e.comptadors.persones],
            ["Assignacions", e.comptadors.assignacions],
            ["Coordinadors", e.comptadors.coordinadors],
            ["Accessos actius", e.comptadors.accessosActius],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-8 rounded-small bg-background px-10 py-6">
            <dt className="text-text-secondary">{k}</dt>
            <dd className="font-semibold tabular-nums text-text-primary">{v}</dd>
          </div>
        ))}
      </dl>
      {edita && transicions.length > 0 && (
        <div className="mt-16 flex flex-wrap gap-8">
          {transicions.map((t) => (
            <Button key={t} variant={t === "ARXIVADA" ? "danger" : t === "ACTIVA" ? "primary" : "secondary"} onClick={() => setDesti(t)}>
              {TEXT_TRANSICIO[t].boto}
            </Button>
          ))}
        </div>
      )}
      <ConfirmDialeg
        obert={!!desti}
        onTanca={() => setDesti(null)}
        titol={desti ? `${TEXT_TRANSICIO[desti].boto}?` : ""}
        text={desti ? TEXT_TRANSICIO[desti].avis : ""}
        textConfirma={desti ? TEXT_TRANSICIO[desti].boto : "Confirma"}
        perill={desti === "ARXIVADA" || desti === "ACTIVA"}
        ocupat={m.isPending}
        onConfirma={() => desti && m.mutate({ estat: desti }, { onSettled: () => setDesti(null) })}
      />
    </Panell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Candidatures
// ─────────────────────────────────────────────────────────────────────────────

interface FormCand {
  sigles: string;
  nom: string;
  color: string;
  propia: boolean;
  ambitIne: string;
  circumscripcio: string;
  ordre: string;
  sinonims: string;
}

const CAND_BUIDA: FormCand = { sigles: "", nom: "", color: "#0f4c81", propia: false, ambitIne: "", circumscripcio: "", ordre: "0", sinonims: "" };

function Candidatures({ edita, tipus }: { edita: boolean; tipus: TipusEleccio }) {
  const { eleccioId, nomMunicipi } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const k = claus(eleccioId).candidatures;
  const q = useQuery({ queryKey: k, queryFn: () => diadFetch<{ items: Candidatura[] }>(DIAD_RUTES.candidatures(eleccioId)) });
  const [editant, setEditant] = useState<Candidatura | "nova" | null>(null);
  const [esborra, setEsborra] = useState<Candidatura | null>(null);
  const del = useMutation({
    mutationFn: (c: Candidatura) => diadFetch(DIAD_RUTES.candidatura(eleccioId, c.id), { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: k });
      qc.invalidateQueries({ queryKey: claus(eleccioId).eleccio });
      success("Candidatura eliminada");
      setEsborra(null);
    },
    onError: (err) => error(missatgeError(err)),
  });
  const items = q.data?.items ?? [];
  return (
    <Panell
      titol="Candidatures"
      icona={Vote}
      sub={tipus === "MUNICIPALS" ? "A les municipals, indica el codi INE del municipi de cada candidatura (buit = totes les meses)." : "Candidatures proclamades a la circumscripció."}
      accions={
        edita ? (
          <Button size="sm" onClick={() => setEditant("nova")}>
            <Plus size={13} aria-hidden="true" /> Afegeix
          </Button>
        ) : undefined
      }
      padding="p-0"
    >
      {q.isLoading ? (
        <div className="p-16">
          <EsqueletLlista files={3} alcada="h-[40px]" />
        </div>
      ) : q.isError ? (
        <div className="p-16">
          <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
        </div>
      ) : items.length === 0 ? (
        <EstatBuit
          compacte
          icona={Vote}
          titol="Encara no hi ha candidatures"
          text="Calen per al recompte paral·lel, la lectura de les actes i la simulació d'escons."
          accio={edita ? <Button size="sm" onClick={() => setEditant("nova")}>Afegeix la primera</Button> : undefined}
        />
      ) : (
        <ul className="divide-y divide-border">
          {items.map((c) => (
            <li key={c.id} className="flex items-center gap-12 px-16 py-10">
              <span className="w-[12px] h-[12px] rounded-pill border border-border shrink-0" style={{ backgroundColor: c.color ?? "#9AAABB" }} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-text-primary">
                  {c.sigles} <span className="font-normal text-text-secondary">· {c.nom}</span>
                </p>
                <p className="text-[11px] text-text-secondary">
                  {c.ambitIne ? nomMunicipi(c.ambitIne) : "Totes les meses"}
                  {c.circumscripcio ? ` · ${c.circumscripcio}` : ""} · ordre {c.ordre}
                  {c.sinonims.length ? ` · també «${c.sinonims.join("», «")}»` : ""}
                </p>
              </div>
              {c.propia && (
                <StatusPill to="marca" icona={Flag} petita>
                  Pròpia
                </StatusPill>
              )}
              {edita && (
                <div className="flex items-center gap-4">
                  <BotoIcona etiqueta={`Edita ${c.sigles}`} onClick={() => setEditant(c)}>
                    <Pencil size={14} aria-hidden="true" />
                  </BotoIcona>
                  <BotoIcona etiqueta={`Elimina ${c.sigles}`} perill onClick={() => setEsborra(c)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </BotoIcona>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editant && <FormCandidatura c={editant === "nova" ? null : editant} onTanca={() => setEditant(null)} />}
      <ConfirmDialeg
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol={`Vols eliminar ${esborra?.sigles ?? "la candidatura"}?`}
        text="Si ja té vots registrats en algun recompte no es podrà eliminar."
        textConfirma="Elimina"
        perill
        ocupat={del.isPending}
        onConfirma={() => esborra && del.mutate(esborra)}
      />
    </Panell>
  );
}

function FormCandidatura({ c, onTanca }: { c: Candidatura | null; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [f, setF] = useState<FormCand>(
    c ? { sigles: c.sigles, nom: c.nom, color: c.color ?? "#0f4c81", propia: c.propia, ambitIne: c.ambitIne, circumscripcio: c.circumscripcio ?? "", ordre: String(c.ordre), sinonims: c.sinonims.join(", ") } : CAND_BUIDA
  );
  const [intent, setIntent] = useState(false);
  const errors = {
    sigles: !f.sigles.trim() ? "Obligatori" : null,
    nom: !f.nom.trim() ? "Obligatori" : null,
    ambitIne: f.ambitIne && !/^\d{5}$/.test(f.ambitIne) ? "Codi INE de 5 xifres" : null,
    ordre: !/^\d{1,3}$/.test(f.ordre) ? "Nombre de 0 a 999" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const m = useMutation({
    mutationFn: () => {
      const cos = {
        sigles: f.sigles.trim(),
        nom: f.nom.trim(),
        color: /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : null,
        propia: f.propia,
        ambitIne: f.ambitIne.trim(),
        circumscripcio: f.circumscripcio.trim() || null,
        ordre: Number(f.ordre),
        sinonims: f.sinonims.split(",").map((s) => s.trim()).filter(Boolean),
      };
      return c ? diadFetch<Candidatura>(DIAD_RUTES.candidatura(eleccioId, c.id), { method: "PATCH", json: cos }) : diadFetch<Candidatura>(DIAD_RUTES.candidatures(eleccioId), { method: "POST", json: cos });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: claus(eleccioId).candidatures });
      qc.invalidateQueries({ queryKey: claus(eleccioId).eleccio });
      success(c ? "Candidatura actualitzada" : "Candidatura afegida");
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
      titol={c ? `Edita ${c.sigles}` : "Nova candidatura"}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending}>
            {c ? "Desa" : "Afegeix"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-12"
        onSubmit={(ev) => {
          ev.preventDefault();
          envia();
        }}
      >
        <div className="grid gap-12 grid-cols-[1fr_2fr]">
          <Camp etiqueta="Sigles" obligatori error={intent ? errors.sigles : null}>
            {(p) => <input {...p} data-autofocus value={f.sigles} maxLength={40} onChange={(e) => setF({ ...f, sigles: e.target.value })} />}
          </Camp>
          <Camp etiqueta="Nom" obligatori error={intent ? errors.nom : null}>
            {(p) => <input {...p} value={f.nom} maxLength={200} onChange={(e) => setF({ ...f, nom: e.target.value })} />}
          </Camp>
        </div>
        <div className="grid gap-12 grid-cols-3">
          <Camp etiqueta="Color">
            {(p) => <input {...p} type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className={`${p.className} p-2`} />}
          </Camp>
          <Camp etiqueta="Ordre" error={intent ? errors.ordre : null}>
            {(p) => <input {...p} inputMode="numeric" value={f.ordre} onChange={(e) => setF({ ...f, ordre: e.target.value })} />}
          </Camp>
          <Camp etiqueta="Municipi (INE)" error={errors.ambitIne}>
            {(p) => <input {...p} inputMode="numeric" maxLength={5} value={f.ambitIne} onChange={(e) => setF({ ...f, ambitIne: e.target.value.replace(/\D/g, "") })} placeholder="Totes" />}
          </Camp>
        </div>
        <Camp etiqueta="Circumscripció" ajuda="Opcional (p. ex. «Barcelona» al Parlament).">
          {(p) => <input {...p} value={f.circumscripcio} maxLength={100} onChange={(e) => setF({ ...f, circumscripcio: e.target.value })} />}
        </Camp>
        <Camp etiqueta="Sinònims" ajuda="Separats per comes. Ajuden a reconèixer la candidatura a les actes i als missatges curts.">
          {(p) => <input {...p} value={f.sinonims} onChange={(e) => setF({ ...f, sinonims: e.target.value })} />}
        </Camp>
        <div className="rounded-small border border-border p-12">
          <Interruptor actiu={f.propia} onChange={(v) => setF({ ...f, propia: v })} etiqueta="Candidatura pròpia" descripcio="La que representen els nostres interventors i apoderats." />
        </div>
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </form>
    </Dialeg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Escalat, alertes, IA i purga
// ─────────────────────────────────────────────────────────────────────────────

const PRIORITATS: Prioritat[] = ["URGENT", "ALTA", "NORMAL", "BAIXA"];

function Escalat({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const ini = () => ({
    sla: Object.fromEntries(PRIORITATS.map((p) => [p, String(e.configEscalat.sla[p])])) as Record<Prioritat, string>,
    minuts: Object.fromEntries(PRIORITATS.map((p) => [p, String(e.configEscalat.minuts[p])])) as Record<Prioritat, string>,
    nomesEnDirecte: e.configEscalat.nomesEnDirecte,
  });
  const [f, setF] = useState(ini);
  useEffect(() => setF(ini()), [e]); // eslint-disable-line react-hooks/exhaustive-deps
  const errorDe = (p: Prioritat): string | null => {
    const s = Number(f.sla[p]);
    const mi = Number(f.minuts[p]);
    if (!Number.isInteger(s) || s < 1 || s > 60 || !Number.isInteger(mi) || mi < 1 || mi > 60) return "Entre 1 i 60 minuts";
    if (s > mi) return "L'escalada no pot ser abans del temps de resposta";
    return null;
  };
  const valid = PRIORITATS.every((p) => !errorDe(p));
  return (
    <Panell titol="SLA i escalada automàtica" icona={Timer} sub="Si ningú respon a temps, l'element puja al coordinador del nivell superior.">
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!valid) return;
          m.mutate({
            configEscalat: {
              sla: Object.fromEntries(PRIORITATS.map((p) => [p, Number(f.sla[p])])),
              minuts: Object.fromEntries(PRIORITATS.map((p) => [p, Number(f.minuts[p])])),
              nomesEnDirecte: f.nomesEnDirecte,
            },
          });
        }}
      >
        <table className="w-full text-[13px]">
          <caption className="sr-only">Temps de resposta i d&apos;escalada per prioritat</caption>
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary">
              <th scope="col" className="pb-6 font-semibold">Prioritat</th>
              <th scope="col" className="pb-6 font-semibold">Resposta (min)</th>
              <th scope="col" className="pb-6 font-semibold">Escala als (min)</th>
            </tr>
          </thead>
          <tbody>
            {PRIORITATS.map((p) => {
              const err = errorDe(p);
              return (
                <tr key={p} className="border-t border-border align-top">
                  <th scope="row" className="py-8 pr-8 font-medium text-text-primary text-left">
                    {E.prioritat[p]}
                    {err && <span role="alert" className="block text-[11px] font-medium text-red-700">{err}</span>}
                  </th>
                  <td className="py-8 pr-8">
                    <input
                      aria-label={`Temps de resposta, prioritat ${E.prioritat[p]}`}
                      inputMode="numeric"
                      disabled={!edita}
                      value={f.sla[p]}
                      aria-invalid={err ? true : undefined}
                      onChange={(ev) => setF({ ...f, sla: { ...f.sla, [p]: ev.target.value.replace(/\D/g, "") } })}
                      className="w-[72px] h-[34px] px-8 rounded-small border border-border bg-surface text-right tabular-nums disabled:bg-background aria-[invalid=true]:border-red-400"
                    />
                  </td>
                  <td className="py-8">
                    <input
                      aria-label={`Minuts fins a l'escalada, prioritat ${E.prioritat[p]}`}
                      inputMode="numeric"
                      disabled={!edita}
                      value={f.minuts[p]}
                      aria-invalid={err ? true : undefined}
                      onChange={(ev) => setF({ ...f, minuts: { ...f.minuts, [p]: ev.target.value.replace(/\D/g, "") } })}
                      className="w-[72px] h-[34px] px-8 rounded-small border border-border bg-surface text-right tabular-nums disabled:bg-background aria-[invalid=true]:border-red-400"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-12 rounded-small border border-border p-12">
          <Interruptor
            actiu={f.nomesEnDirecte}
            disabled={!edita}
            onChange={(v) => setF({ ...f, nomesEnDirecte: v })}
            etiqueta="Escala només amb el Dia D en directe"
            descripcio="Evita escalades fora de la jornada. El simulacre sempre escala."
          />
        </div>
        {edita && (
          <div className="mt-12 flex justify-end gap-8">
            <Button type="button" variant="secondary" onClick={() => setF(ini())}>
              Desfés els canvis
            </Button>
            <Button type="submit" loading={m.isPending} disabled={!valid}>
              Desa l&apos;escalada
            </Button>
          </div>
        )}
      </form>
    </Panell>
  );
}

function Alertes({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const [f, setF] = useState({ horaCheckin: e.configAlertes.horaCheckin, minutsActaPendent: String(e.configAlertes.minutsActaPendent), maxVotantsMinut: String(e.configAlertes.maxVotantsMinut).replace(".", ",") });
  useEffect(() => {
    setF({ horaCheckin: e.configAlertes.horaCheckin, minutsActaPendent: String(e.configAlertes.minutsActaPendent), maxVotantsMinut: String(e.configAlertes.maxVotantsMinut).replace(".", ",") });
  }, [e]);
  const minuts = Number(f.minutsActaPendent);
  const maxV = Number(f.maxVotantsMinut.replace(",", "."));
  const errors = {
    hora: !HHMM.test(f.horaCheckin) ? "Hora de 24 h (p. ex. 09:00)" : null,
    minuts: !Number.isInteger(minuts) || minuts < 10 || minuts > 600 ? "Entre 10 i 600 minuts" : null,
    maxV: Number.isNaN(maxV) || maxV < 0.5 || maxV > 10 ? "Entre 0,5 i 10" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  return (
    <Panell titol="Llindars d'alerta" icona={Bell} sub="Regles del war room (sense perfilat: només dades agregades de mesa).">
      <form
        className="space-y-12"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (valid) m.mutate({ configAlertes: { horaCheckin: f.horaCheckin, minutsActaPendent: minuts, maxVotantsMinut: maxV } });
        }}
      >
        <Camp etiqueta="Hora límit de check-in" ajuda="Avisa de les meses sense interventor present a aquesta hora." error={errors.hora}>
          {(p) => <InputHora {...p} disabled={!edita} value={f.horaCheckin} onChange={(v) => setF({ ...f, horaCheckin: v })} />}
        </Camp>
        <Camp etiqueta="Acta pendent després del tancament (minuts)" error={errors.minuts}>
          {(p) => <input {...p} inputMode="numeric" disabled={!edita} value={f.minutsActaPendent} onChange={(ev) => setF({ ...f, minutsActaPendent: ev.target.value.replace(/\D/g, "") })} />}
        </Camp>
        <Camp etiqueta="Màxim de votants per minut i mesa" ajuda="Per sobre d'aquest ritme, la participació es marca com a salt impossible." error={errors.maxV}>
          {(p) => <input {...p} inputMode="decimal" disabled={!edita} value={f.maxVotantsMinut} onChange={(ev) => setF({ ...f, maxVotantsMinut: ev.target.value })} />}
        </Camp>
        {edita && (
          <div className="flex justify-end">
            <Button type="submit" loading={m.isPending} disabled={!valid}>
              Desa els llindars
            </Button>
          </div>
        )}
      </form>
    </Panell>
  );
}

function IaExterna({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const [confirma, setConfirma] = useState<boolean | null>(null);
  return (
    <Panell titol="Lectura de les actes amb IA" icona={Bot}>
      <Interruptor
        actiu={e.iaPermetExterna}
        disabled={!edita || m.isPending}
        onChange={(v) => setConfirma(v)}
        etiqueta="Permetre un proveïdor d'IA extern"
        descripcio="Desactivat: les fotos de les actes només es processen amb el model local. La IA mai valida una acta: només proposa xifres que una persona revisa."
      />
      <ConfirmDialeg
        obert={confirma !== null}
        onTanca={() => setConfirma(null)}
        titol={confirma ? "Activar la IA externa?" : "Desactivar la IA externa?"}
        text={
          confirma
            ? "Les fotos de les actes (amb signatures de membres de mesa) s'enviaran a un proveïdor extern per llegir-ne les xifres. El canvi queda registrat a l'auditoria."
            : "Les actes noves es llegiran només amb el model local."
        }
        textConfirma={confirma ? "Activa" : "Desactiva"}
        perill={!!confirma}
        ocupat={m.isPending}
        onConfirma={() => m.mutate({ iaPermetExterna: !!confirma }, { onSettled: () => setConfirma(null) })}
      />
    </Panell>
  );
}

function Purga({ e, edita }: { e: EleccioDetall; edita: boolean }) {
  const m = usePatchEleccio();
  const [data, setData] = useState(e.purgaDadesAt?.slice(0, 10) ?? "");
  const [confirma, setConfirma] = useState(false);
  useEffect(() => setData(e.purgaDadesAt?.slice(0, 10) ?? ""), [e.purgaDadesAt]);
  const abansEleccio = !!data && data <= e.data;
  return (
    <Panell titol="Conservació i purga de dades" icona={Trash}>
      {e.dadesPurgadesAt ? (
        <Avis to="neutre">Les dades personals es van purgar el {fmtDataCurta(e.dadesPurgadesAt)}.</Avis>
      ) : (
        <>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            En aquesta data s&apos;eliminen DNI, telèfons, correus i accessos de les persones de l&apos;elecció (RGPD, minimització). Es conserven els recomptes i les incidències sense dades personals.
          </p>
          <form
            className="mt-12 flex flex-col gap-8 sm:flex-row sm:items-start"
            onSubmit={(ev) => {
              ev.preventDefault();
              setConfirma(true);
            }}
          >
            <div className="flex-1">
              <Camp etiqueta="Data de purga" error={abansEleccio ? "Ha de ser posterior a la votació" : null} ajuda={e.purgaDadesAt ? `Ara: ${fmtDataLlarga(e.purgaDadesAt.slice(0, 10))}` : "Sense data: no es purgaran automàticament."}>
                {(p) => <input {...p} type="date" disabled={!edita} value={data} onChange={(ev) => setData(ev.target.value)} />}
              </Camp>
            </div>
            {edita && (
              <div className="sm:pt-[20px]">
                <Button type="submit" disabled={abansEleccio || (data || null) === (e.purgaDadesAt?.slice(0, 10) ?? null)}>
                  Desa la data
                </Button>
              </div>
            )}
          </form>
        </>
      )}
      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol="Canviar la data de purga?"
        text={data ? `Les dades personals s'eliminaran automàticament el ${fmtDataLlarga(data)}. Aquesta eliminació no es pot desfer.` : "Sense data, les dades no es purgaran automàticament. Recorda que cal suprimir-les quan ja no siguin necessàries."}
        textConfirma="Desa"
        ocupat={m.isPending}
        onConfirma={() => m.mutate({ purgaDadesAt: data || null }, { onSettled: () => setConfirma(false) })}
      />
    </Panell>
  );
}
