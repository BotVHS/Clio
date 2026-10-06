"use client";

/**
 * Detall d'un membre (panell lateral): rols assignats amb àmbit i vigència,
 * accés temporal, suspensió, excepcions personals (concedir/denegar amb
 * motiu), extracte d'activitat i accessos ràpids a «Per què?», permisos
 * efectius i «Veure com».
 */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Activity, ChevronDown, Eye, HelpCircle, LayoutGrid, Minus, PauseCircle, PlayCircle, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, isParlamentCarrec } from "@/lib/parlament-espai-permissions";
import type { AuditoriaResponse } from "@/lib/parlament-espai-auditoria";
import {
  ACCIO_PER_CLAU,
  FUNCIONALITAT_PER_CLAU,
  NIVELL_INFO,
  type Ambit,
  type AssignacioRolInput,
  type CatalegResponse,
  type EfecteExcepcio,
  type MembreDTO,
  type MembreResponse,
  type MembreUpdateRequest,
  type MembresListResponse,
  type NivellPermis,
  type OverrideDTO,
  type OverrideInput,
  type OverrideResponse,
  type OverridesListResponse,
} from "@/lib/parlament-permisos-contracte";
import { useParlament } from "../ParlamentContext";
import { ActionButton, ConfirmDialog, Drawer, EmptyState, ErrorState, Field, PersonAvatar, SegmentedControl, SkeletonRows, StatusBadge, controlCls, fieldCls, textareaCls } from "../ui";
import { api, missatgeError, urls, useCarrega } from "./api";
import { dataCurta, dataHora, faRelatiu } from "./format";
import { ambitBuit, ambitLabels, colorHex, estatMembre, nomMembre, xipsAmbit } from "./model";
import { InlineNote, MemberStatusBadge, RoleChip, ScopeChip, ValidityBadge } from "./primitives";
import { AmbitEditor } from "./shared";

type Pestanya = "acces" | "excepcions" | "activitat";

const aData = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
const deData = (d: string, fi: boolean) => (d ? new Date(`${d}T${fi ? "23:59:59" : "00:00:00"}`).toISOString() : null);

export function MembreDrawer({
  membre,
  llista,
  cataleg,
  esJo,
  onClose,
  onChanged,
  onRemoved,
}: {
  membre: MembreDTO | null;
  llista: MembresListResponse;
  cataleg: CatalegResponse | null;
  esJo: boolean;
  onClose: () => void;
  onChanged: () => void;
  onRemoved: () => void;
}) {
  const { basePath } = useParlament();
  const [tab, setTab] = useState<Pestanya>("acces");
  const [mid, setMid] = useState<string | null>(null);
  if (membre && membre.id !== mid) {
    setMid(membre.id);
    setTab("acces");
  }
  if (!membre) return <Drawer open={false} onClose={onClose} label="Detall del membre">{null}</Drawer>;
  const m = membre;
  const principal = m.rols.find((r) => r.rolId === m.rolId) ?? m.rols[0];
  const q = `membre=${encodeURIComponent(m.id)}`;

  return (
    <Drawer
      open
      onClose={onClose}
      label={`Detall de ${nomMembre(m)}`}
      width={560}
      header={
        <div className="px-20 pt-18 pb-14 pr-56 space-y-12">
          <div className="flex items-center gap-12">
            <PersonAvatar nom={nomMembre(m)} foto={m.user.imatge} color={colorHex(principal?.rolColor)} size={44} ring="none" />
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-text-primary truncate">{nomMembre(m)}</h2>
              <p className="flex items-center gap-6 flex-wrap text-[12px] text-text-secondary">
                <MemberStatusBadge status={estatMembre(m)} size="xs" />
                <span>{isParlamentCarrec(m.carrec) ? PARLAMENT_CARREC_LABELS[m.carrec] : m.carrec}</span>
                {llista.veuContacte && m.user.email && <span className="truncate">· {m.user.email}</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-6">
            <QuickLink href={`${basePath}/permisos?vista=explicar&${q}`} icon={<HelpCircle size={13} aria-hidden />}>Per què?</QuickLink>
            <QuickLink href={`${basePath}/permisos?vista=efectius&${q}`} icon={<LayoutGrid size={13} aria-hidden />}>Permisos efectius</QuickLink>
            <QuickLink href={`${basePath}/permisos?vista=veure-com&${q}`} icon={<Eye size={13} aria-hidden />}>Veure com</QuickLink>
          </div>
          <SegmentedControl<Pestanya>
            label="Seccions del membre"
            value={tab}
            onChange={setTab}
            size="sm"
            options={[
              { value: "acces", label: "Accés" },
              { value: "excepcions", label: "Excepcions", count: m.numOverrides },
              { value: "activitat", label: "Activitat" },
            ]}
          />
        </div>
      }
    >
      <div className="px-20 py-16">
        {tab === "acces" && <AccesTab key={m.id + m.rols.length + (m.validFins ?? "")} m={m} llista={llista} cataleg={cataleg} esJo={esJo} onChanged={onChanged} onRemoved={onRemoved} />}
        {tab === "excepcions" && <ExcepcionsTab m={m} pot={llista.potExcepcions && m.potEditar && !esJo} cataleg={cataleg} onChanged={onChanged} />}
        {tab === "activitat" && <ActivitatTab m={m} />}
      </div>
    </Drawer>
  );
}

function QuickLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
      <span className="text-text-tertiary">{icon}</span>
      {children}
    </Link>
  );
}

function Bloc({ titol, children, right }: { titol: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="space-y-8">
      <div className="flex items-center justify-between gap-8">
        <h3 className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{titol}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

// ─── Accés ───────────────────────────────────────────────────────────────────

interface AssigEdit extends AssignacioRolInput {
  key: string;
  rolNom: string;
  rolColor: string;
}

function AccesTab({ m, llista, cataleg, esJo, onChanged, onRemoved }: { m: MembreDTO; llista: MembresListResponse; cataleg: CatalegResponse | null; esJo: boolean; onChanged: () => void; onRemoved: () => void }) {
  const { apiBase } = useParlament();
  const u = urls(apiBase);
  const { success, error: toastError } = useToast();
  const pot = llista.potEditar && m.potEditar;
  const labels = useMemo(() => ambitLabels(cataleg), [cataleg]);
  const inicial = useMemo<AssigEdit[]>(
    () => m.rols.map((r, i) => ({ key: `${r.id ?? "p"}-${i}`, rolId: r.rolId, rolNom: r.rolNom, rolColor: colorHex(r.rolColor), ambit: r.ambit, validDesde: r.validDesde, validFins: r.validFins })),
    [m.rols]
  );
  const [rols, setRols] = useState(inicial);
  const [carrec, setCarrec] = useState(m.carrec);
  const [desde, setDesde] = useState(aData(m.validDesde));
  const [fins, setFins] = useState(aData(m.validFins));
  const [ambit, setAmbit] = useState<Ambit | null>(m.ambit);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [ambitObert, setAmbitObert] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [suspendre, setSuspendre] = useState(false);
  const [motiu, setMotiu] = useState("");
  const [treure, setTreure] = useState(false);
  const [busy, setBusy] = useState(false);

  const dirty =
    JSON.stringify(rols.map(({ rolId, ambit: a, validDesde, validFins }) => ({ rolId, a, validDesde, validFins }))) !==
      JSON.stringify(inicial.map(({ rolId, ambit: a, validDesde, validFins }) => ({ rolId, a, validDesde, validFins }))) ||
    carrec !== m.carrec ||
    desde !== aData(m.validDesde) ||
    fins !== aData(m.validFins) ||
    JSON.stringify(ambit ?? null) !== JSON.stringify(m.ambit ?? null);
  const assignables = llista.rols.filter((r) => r.potAssignar && !rols.some((x) => x.rolId === r.id));
  const dataInvalida = !!desde && !!fins && desde > fins;

  async function patch(body: MembreUpdateRequest, ok: string) {
    const res = await api<MembreResponse>(u.membre(m.id), { method: "PATCH", json: body }, "No s'ha pogut desar el canvi");
    success(ok);
    onChanged();
    return res;
  }

  async function desar() {
    setSaving(true);
    setErr(null);
    try {
      await patch(
        {
          rols: rols.map((r) => ({ rolId: r.rolId, ambit: ambitBuit(r.ambit) ? null : r.ambit, validDesde: r.validDesde ?? null, validFins: r.validFins ?? null })),
          carrec,
          validDesde: deData(desde, false),
          validFins: deData(fins, true),
          ambit: ambitBuit(ambit) ? null : ambit,
        },
        `${nomMembre(m)}: accés actualitzat`
      );
    } catch (e) {
      setErr(missatgeError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-20">
      {m.suspes && (
        <InlineNote tone="danger" icon={<PauseCircle size={13} />}>
          <strong>Accés suspès</strong>
          {m.suspesAt ? ` des del ${dataCurta(m.suspesAt)}` : ""}. {m.suspesMotiu ? `Motiu: ${m.suspesMotiu}` : "Sense motiu indicat."}
        </InlineNote>
      )}
      {esJo && <InlineNote tone="info">Aquest ets tu: no pots canviar els teus propis rols ni suspendre&apos;t.</InlineNote>}

      <Bloc titol="Càrrec">
        <select className={`${controlCls} cursor-pointer`} value={carrec} onChange={(e) => setCarrec(e.target.value)} disabled={!pot} aria-label="Càrrec">
          {PARLAMENT_CARRECS.map((c) => (
            <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
          ))}
          {!isParlamentCarrec(m.carrec) && <option value={m.carrec}>{m.carrec}</option>}
        </select>
      </Bloc>

      <Bloc
        titol={`Rols (${rols.length})`}
        right={
          pot && !esJo && assignables.length > 0 ? (
            <label className="relative inline-flex">
              <span className="sr-only">Afegir un rol</span>
              <select
                value=""
                onChange={(e) => {
                  const r = llista.rols.find((x) => x.id === e.target.value);
                  if (r) setRols((p) => [...p, { key: `n-${r.id}-${Date.now()}`, rolId: r.id, rolNom: r.nom, rolColor: colorHex(r.color), ambit: null, validDesde: null, validFins: null }]);
                }}
                className="appearance-none h-[28px] pl-[26px] pr-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-brand cursor-pointer hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand/40"
              >
                <option value="">Afegir rol…</option>
                {assignables.map((r) => (
                  <option key={r.id} value={r.id}>{r.nom}</option>
                ))}
              </select>
              <Plus size={12} className="absolute left-9 top-1/2 -translate-y-1/2 text-brand pointer-events-none" aria-hidden />
            </label>
          ) : undefined
        }
      >
        {rols.length === 0 ? (
          <InlineNote tone="warning">Sense cap rol, aquest membre no tindrà cap permís. Afegeix-n&apos;hi almenys un.</InlineNote>
        ) : (
          <ul className="rounded-small border border-border divide-y divide-border">
            {rols.map((r) => {
              const orig = m.rols.find((x) => x.rolId === r.rolId);
              const obert = editKey === r.key;
              const xips = xipsAmbit(r.ambit, labels);
              return (
                <li key={r.key} className="px-12 py-10 space-y-8">
                  <div className="flex items-center gap-8 flex-wrap">
                    <RoleChip nom={r.rolNom} color={r.rolColor} />
                    {orig && !orig.vigent && <StatusBadge size="xs" tone="neutral">Fora de vigència</StatusBadge>}
                    <ValidityBadge desde={r.validDesde} fins={r.validFins} compact />
                    <span className="flex-1" />
                    {pot && !esJo && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditKey(obert ? null : r.key)}
                          aria-expanded={obert}
                          className="inline-flex items-center gap-4 h-[28px] px-8 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                        >
                          Àmbit i vigència <ChevronDown size={12} className={`transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRols((p) => p.filter((x) => x.key !== r.key))}
                          aria-label={`Treure el rol ${r.rolNom}`}
                          title={`Treure el rol ${r.rolNom}`}
                          className="w-[28px] h-[28px] rounded-small inline-flex items-center justify-center text-text-tertiary hover:text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                  {xips.length > 0 && (
                    <div className="flex flex-wrap gap-4">
                      {xips.map((x) => <ScopeChip key={x.key} label={x.label} kind={x.kind} />)}
                    </div>
                  )}
                  {obert && cataleg && (
                    <div className="rounded-small bg-background border border-border p-12 space-y-12">
                      <div className="grid grid-cols-2 gap-10">
                        <Field label="Des de">
                          <input type="date" className={controlCls} value={aData(r.validDesde)} onChange={(e) => setRols((p) => p.map((x) => (x.key === r.key ? { ...x, validDesde: deData(e.target.value, false) } : x)))} />
                        </Field>
                        <Field label="Fins al">
                          <input type="date" className={controlCls} value={aData(r.validFins)} onChange={(e) => setRols((p) => p.map((x) => (x.key === r.key ? { ...x, validFins: deData(e.target.value, true) } : x)))} />
                        </Field>
                      </div>
                      <AmbitEditor value={r.ambit ?? null} onChange={(a) => setRols((p) => p.map((x) => (x.key === r.key ? { ...x, ambit: a } : x)))} organs={cataleg.organs} tipologies={cataleg.tipologies} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Bloc>

      <Bloc titol="Accés temporal">
        <div className="grid grid-cols-2 gap-10">
          <Field label="Des de">
            <input type="date" className={controlCls} value={desde} onChange={(e) => setDesde(e.target.value)} disabled={!pot || esJo} />
          </Field>
          <Field label="Fins al">
            <input type="date" className={controlCls} value={fins} onChange={(e) => setFins(e.target.value)} disabled={!pot || esJo} aria-invalid={dataInvalida || undefined} />
          </Field>
        </div>
        {dataInvalida ? <p className="text-[11px] text-red-700">La data d&apos;inici ha de ser anterior a la de fi.</p> : <ValidityBadge desde={deData(desde, false)} fins={deData(fins, true)} />}
      </Bloc>

      <Bloc
        titol="Àmbit del membre"
        right={
          pot && cataleg ? (
            <button type="button" onClick={() => setAmbitObert((o) => !o)} aria-expanded={ambitObert} className="text-[12px] font-medium text-brand hover:underline">
              {ambitObert ? "Tancar" : "Modificar"}
            </button>
          ) : undefined
        }
      >
        {ambitObert && cataleg ? (
          <AmbitEditor value={ambit} onChange={setAmbit} organs={cataleg.organs} tipologies={cataleg.tipologies} />
        ) : ambitBuit(ambit) ? (
          <p className="text-[12px] text-text-secondary">Tot l&apos;espai (sense restricció d&apos;òrgans ni de tipologies).</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {xipsAmbit(ambit, labels).map((x) => <ScopeChip key={x.key} label={x.label} kind={x.kind} />)}
          </div>
        )}
      </Bloc>

      {pot && dirty && (
        <div className="sticky bottom-0 -mx-20 px-20 py-12 bg-surface/95 backdrop-blur-[2px] border-t border-border flex flex-wrap items-center justify-end gap-8" aria-live="polite">
          {err && <p className="w-full text-[12px] text-red-700">{err}</p>}
          <span className="mr-auto text-[12px] text-text-secondary">Canvis sense desar</span>
          <ActionButton
            variant="ghost"
            onClick={() => {
              setRols(inicial);
              setCarrec(m.carrec);
              setDesde(aData(m.validDesde));
              setFins(aData(m.validFins));
              setAmbit(m.ambit);
              setErr(null);
            }}
          >
            Descartar
          </ActionButton>
          <ActionButton onClick={desar} loading={saving} disabled={rols.length === 0 || dataInvalida}>Desar l&apos;accés</ActionButton>
        </div>
      )}

      {!esJo && (llista.potSuspendre || pot) && (
        <Bloc titol="Zona de perill">
          <div className="rounded-small border border-red-200 divide-y divide-red-100">
            {llista.potSuspendre && m.potEditar && (
              <div className="flex flex-wrap items-center gap-10 px-12 py-10">
                <div className="flex-1 min-w-[180px]">
                  <p className="text-[13px] font-semibold text-text-primary">{m.suspes ? "Reactivar l'accés" : "Suspendre l'accés"}</p>
                  <p className="text-[12px] text-text-secondary">{m.suspes ? "Recupera els rols i permisos que tenia." : "Bloqueja l'entrada a l'espai sense perdre'n la configuració."}</p>
                </div>
                {m.suspes ? (
                  <ActionButton
                    variant="secondary"
                    size="sm"
                    loading={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await patch({ suspes: false, suspesMotiu: null }, `${nomMembre(m)} torna a tenir accés`);
                      } catch (e) {
                        toastError(missatgeError(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <PlayCircle size={12} aria-hidden /> Reactivar
                  </ActionButton>
                ) : (
                  <ActionButton variant="secondary" size="sm" onClick={() => { setMotiu(""); setSuspendre(true); }} className="!text-red-700">
                    <PauseCircle size={12} aria-hidden /> Suspendre
                  </ActionButton>
                )}
              </div>
            )}
            {pot && (
              <div className="flex flex-wrap items-center gap-10 px-12 py-10">
                <div className="flex-1 min-w-[180px]">
                  <p className="text-[13px] font-semibold text-text-primary">Treure de l&apos;espai</p>
                  <p className="text-[12px] text-text-secondary">Les seves targetes i comentaris es conserven.</p>
                </div>
                <ActionButton variant="danger" size="sm" onClick={() => setTreure(true)}>
                  <Trash2 size={12} aria-hidden /> Treure l&apos;accés
                </ActionButton>
              </div>
            )}
          </div>
        </Bloc>
      )}

      <ConfirmDialog
        open={suspendre}
        onClose={() => setSuspendre(false)}
        title="Suspendre l'accés"
        confirmLabel="Suspendre"
        confirmIcon={<PauseCircle size={14} aria-hidden />}
        loading={busy}
        disabled={motiu.trim().length < 3}
        onConfirm={async () => {
          setBusy(true);
          try {
            await patch({ suspes: true, suspesMotiu: motiu.trim() }, `Accés de ${nomMembre(m)} suspès`);
            setSuspendre(false);
          } catch (e) {
            toastError(missatgeError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-10">
          <p>
            <strong className="text-text-primary">{nomMembre(m)}</strong> no podrà entrar a l&apos;espai fins que el reactivis. Els seus rols i excepcions es conserven.
          </p>
          <Field label="Motiu (queda a l'auditoria)">
            <textarea className={textareaCls} rows={2} value={motiu} onChange={(e) => setMotiu(e.target.value)} maxLength={300} placeholder="p. ex. Baixa temporal" />
          </Field>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={treure}
        onClose={() => setTreure(false)}
        title="Treure l'accés a l'espai"
        confirmLabel="Treure l'accés"
        confirmIcon={<Trash2 size={14} aria-hidden />}
        loading={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api(u.membre(m.id), { method: "DELETE" }, "No s'ha pogut treure el membre");
            success(`${nomMembre(m)} ja no té accés a l'espai`);
            setTreure(false);
            onRemoved();
          } catch (e) {
            toastError(missatgeError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <strong className="text-text-primary">{nomMembre(m)}</strong> deixarà de poder entrar a l&apos;espai i perdrà els rols i les excepcions. Les seves targetes i comentaris del tauler es conserven.
      </ConfirmDialog>
    </div>
  );
}

// ─── Excepcions ──────────────────────────────────────────────────────────────

function ExcepcionsTab({ m, pot, cataleg, onChanged }: { m: MembreDTO; pot: boolean; cataleg: CatalegResponse | null; onChanged: () => void }) {
  const { apiBase } = useParlament();
  const u = urls(apiBase);
  const { success, error: toastError } = useToast();
  const ovs = useCarrega<OverridesListResponse>(u.overrides(m.id));
  const [nou, setNou] = useState(false);
  const [esborrar, setEsborrar] = useState<OverrideDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const labels = useMemo(() => ambitLabels(cataleg), [cataleg]);

  const etiqueta = (clau: string) => {
    const a = ACCIO_PER_CLAU[clau];
    const f = FUNCIONALITAT_PER_CLAU[a ? clau.split(".")[0] : clau];
    return a ? `${f?.label ?? ""} › ${a.label}` : `${f?.label ?? clau} (tota la funcionalitat)`;
  };

  return (
    <div className="space-y-14">
      <p className="text-[12px] text-text-secondary leading-relaxed">
        Les excepcions s&apos;apliquen només a aquest membre, per sobre dels seus rols. Una denegació guanya sempre; una concessió afegeix accés que els rols no donen.
      </p>
      {pot && !nou && (
        <ActionButton size="sm" variant="secondary" onClick={() => setNou(true)}>
          <Plus size={12} aria-hidden /> Nova excepció
        </ActionButton>
      )}
      {nou && cataleg && (
        <NovaExcepcio
          cataleg={cataleg}
          onCancel={() => setNou(false)}
          onCreate={async (b) => {
            await api<OverrideResponse>(u.overrides(m.id), { method: "POST", json: b }, "No s'ha pogut crear l'excepció");
            success("Excepció afegida");
            setNou(false);
            ovs.recarrega();
            onChanged();
          }}
        />
      )}
      {ovs.estat === "error" && !ovs.dades ? (
        <ErrorState compact title="No s'han pogut carregar les excepcions" message={ovs.error.message} onRetry={ovs.recarrega} />
      ) : !ovs.dades ? (
        <SkeletonRows rows={2} avatar={false} />
      ) : ovs.dades.overrides.length === 0 ? (
        <EmptyState compact icon={<SlidersHorizontal size={16} />} title="Sense excepcions" text="Aquest membre té exactament el que li donen els seus rols." />
      ) : (
        <ul className="space-y-8">
          {ovs.dades.overrides.map((o) => {
            const permet = o.efecte === "PERMET";
            return (
              <li key={o.id} className={`rounded-small border px-12 py-10 ${o.vigent ? "border-border bg-surface" : "border-dashed border-slate-300 bg-slate-50"}`}>
                <div className="flex items-start gap-10">
                  <span className={`mt-1 w-[22px] h-[22px] rounded-full inline-flex items-center justify-center shrink-0 text-white ${permet ? "bg-emerald-600" : "bg-red-600"}`} aria-hidden>
                    {permet ? <Plus size={12} strokeWidth={3} /> : <Minus size={12} strokeWidth={3} />}
                  </span>
                  <div className="flex-1 min-w-0 space-y-4">
                    <p className="text-[13px] font-semibold text-text-primary">
                      <span className={permet ? "text-emerald-800" : "text-red-700"}>{permet ? "Concedeix" : "Denega"}</span> · {etiqueta(o.clau)}
                      {o.nivell && <span className="font-normal text-text-secondary"> {permet ? "fins a" : "limitat a"} {NIVELL_INFO[o.nivell].label}</span>}
                    </p>
                    {o.motiu && <p className="text-[12px] text-text-secondary">«{o.motiu}»</p>}
                    <div className="flex flex-wrap items-center gap-6">
                      {!o.vigent && <StatusBadge size="xs">No vigent</StatusBadge>}
                      <ValidityBadge desde={o.validDesde} fins={o.validFins} compact />
                      {xipsAmbit(o.ambit, labels).map((x) => <ScopeChip key={x.key} label={x.label} kind={x.kind} />)}
                    </div>
                    <p className="text-[11px] text-text-tertiary">
                      {o.creatPer?.nom ? `${o.creatPer.nom} · ` : ""}
                      {dataCurta(o.createdAt)}
                    </p>
                  </div>
                  {pot && (
                    <button
                      type="button"
                      onClick={() => setEsborrar(o)}
                      aria-label={`Eliminar l'excepció ${etiqueta(o.clau)}`}
                      title="Eliminar l'excepció"
                      className="w-[32px] h-[32px] rounded-small inline-flex items-center justify-center text-text-tertiary hover:text-red-600 hover:bg-red-50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                    >
                      <Trash2 size={14} aria-hidden />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={!!esborrar}
        onClose={() => setEsborrar(null)}
        title="Eliminar l'excepció"
        confirmLabel="Eliminar"
        loading={busy}
        onConfirm={async () => {
          if (!esborrar) return;
          setBusy(true);
          try {
            await api(u.override(m.id, esborrar.id), { method: "DELETE" }, "No s'ha pogut eliminar l'excepció");
            success("Excepció eliminada");
            setEsborrar(null);
            ovs.recarrega();
            onChanged();
          } catch (e) {
            toastError(missatgeError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {esborrar && (
          <>
            {nomMembre(m)} tornarà a tenir només el que li donen els seus rols per a <strong className="text-text-primary">{etiqueta(esborrar.clau)}</strong>.
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}

function NovaExcepcio({ cataleg, onCancel, onCreate }: { cataleg: CatalegResponse; onCancel: () => void; onCreate: (b: OverrideInput) => Promise<void> }) {
  const [clau, setClau] = useState("");
  const [efecte, setEfecte] = useState<EfecteExcepcio>("PERMET");
  const [nivell, setNivell] = useState<NivellPermis | "">("");
  const [ambit, setAmbit] = useState<Ambit | null>(null);
  const [fins, setFins] = useState("");
  const [motiu, setMotiu] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const esFunc = !!FUNCIONALITAT_PER_CLAU[clau];
  const func = FUNCIONALITAT_PER_CLAU[esFunc ? clau : clau.split(".")[0]];
  const nivellsOpc = esFunc ? func.nivells.filter((n) => (efecte === "PERMET" ? n !== "CAP" : n !== func.nivells[func.nivells.length - 1])) : [];

  useEffect(() => {
    setNivell(nivellsOpc[0] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau, efecte]);

  return (
    <form
      className="rounded-card border border-brand/25 bg-surface shadow-card p-14 space-y-12"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setErr(null);
        try {
          await onCreate({ clau, efecte, nivell: esFunc && nivell ? nivell : null, ambit: ambitBuit(ambit) ? null : ambit, validFins: deData(fins, true), motiu: motiu.trim() });
        } catch (e2) {
          setErr(missatgeError(e2));
        } finally {
          setSaving(false);
        }
      }}
    >
      <p className="text-[13px] font-semibold text-text-primary">Nova excepció</p>
      <SegmentedControl<EfecteExcepcio>
        label="Efecte"
        size="sm"
        value={efecte}
        onChange={setEfecte}
        options={[
          { value: "PERMET", label: "Concedir", icon: <Plus size={12} aria-hidden /> },
          { value: "DENEGA", label: "Denegar", icon: <Minus size={12} aria-hidden /> },
        ]}
      />
      <Field label="Permís">
        <select className={`${controlCls} cursor-pointer`} value={clau} onChange={(e) => setClau(e.target.value)} required>
          <option value="">Tria una funcionalitat o una acció…</option>
          {cataleg.cataleg.map((a) => (
            <optgroup key={a.clau} label={a.label}>
              {a.funcionalitats.map((f) => [
                <option key={f.clau} value={f.clau}>{f.label} (tota la funcionalitat)</option>,
                ...f.accions.map((x) => (
                  <option key={x.clau} value={x.clau}>
                    {"   "}
                    {f.label} › {x.label}
                    {x.sensible ? " · sensible" : ""}
                  </option>
                )),
              ])}
            </optgroup>
          ))}
        </select>
      </Field>
      {esFunc && nivellsOpc.length > 0 && (
        <Field label={efecte === "PERMET" ? "Concedir fins al nivell" : "Limitar al nivell"}>
          <select className={`${controlCls} cursor-pointer`} value={nivell} onChange={(e) => setNivell(e.target.value as NivellPermis)}>
            {nivellsOpc.map((n) => (
              <option key={n} value={n}>{NIVELL_INFO[n].label} — {NIVELL_INFO[n].descripcio}</option>
            ))}
          </select>
        </Field>
      )}
      {func?.abast && func.abast.length > 0 && (
        <details className="group rounded-small border border-border">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-8 px-10 h-[34px] text-[12px] font-medium text-text-primary">
            Limitar a uns òrgans o tipologies (opcional)
            <ChevronDown size={13} className="text-text-tertiary group-open:rotate-180 transition-transform motion-reduce:transition-none" aria-hidden />
          </summary>
          <div className="px-10 pb-10">
            <AmbitEditor value={ambit} onChange={setAmbit} organs={cataleg.organs} tipologies={cataleg.tipologies} dimensions={func.abast} />
          </div>
        </details>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-10">
        <Field label="Fins al (opcional)">
          <input type="date" className={controlCls} value={fins} onChange={(e) => setFins(e.target.value)} min={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Motiu" hint="Obligatori: queda a l'auditoria">
          <input className={`${fieldCls} h-[38px]`} value={motiu} onChange={(e) => setMotiu(e.target.value)} maxLength={300} required placeholder="p. ex. Cobreix la portaveu durant la baixa" />
        </Field>
      </div>
      {efecte === "PERMET" && <InlineNote tone="info">Només pots concedir permisos que tu mateix tens.</InlineNote>}
      {err && <InlineNote tone="danger">{err}</InlineNote>}
      <div className="flex justify-end gap-8">
        <ActionButton variant="ghost" onClick={onCancel}>Cancel·lar</ActionButton>
        <ActionButton type="submit" loading={saving} disabled={!clau || motiu.trim().length < 3}>
          {efecte === "PERMET" ? "Concedir" : "Denegar"}
        </ActionButton>
      </div>
    </form>
  );
}

// ─── Activitat ───────────────────────────────────────────────────────────────

function ActivitatTab({ m }: { m: MembreDTO }) {
  const { apiBase, basePath } = useParlament();
  const act = useCarrega<AuditoriaResponse>(urls(apiBase).auditoria(m.user.id, 10));
  if (act.estat === "error" && !act.dades) {
    if (act.error && "status" in act.error && (act.error as { status: number }).status === 403) {
      return <EmptyState compact icon={<Activity size={16} />} title="Sense accés a l'auditoria" text="Cal el permís d'auditoria per veure l'activitat dels membres." />;
    }
    return <ErrorState compact title="No s'ha pogut carregar l'activitat" message={act.error.message} onRetry={act.recarrega} />;
  }
  if (!act.dades) return <SkeletonRows rows={4} avatar={false} />;
  const ev = act.dades.events;
  if (ev.length === 0) return <EmptyState compact icon={<Activity size={16} />} title="Sense activitat registrada" text="Encara no hi ha cap acció d'aquest membre a l'auditoria de l'espai." />;
  return (
    <div className="space-y-12">
      <ol className="relative space-y-2">
        {ev.map((e) => {
          const ok = e.outcome === "SUCCESS";
          return (
            <li key={e.id} className="flex items-start gap-10 py-6">
              <span className={`mt-[6px] w-[8px] h-[8px] rounded-full shrink-0 ${ok ? "bg-slate-300" : "bg-red-500"}`} aria-hidden />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] text-text-primary">
                  {e.actionLabel}
                  {!ok && <span className="ml-6 text-[11px] font-semibold text-red-700">(denegat)</span>}
                </p>
                <p className="text-[11px] text-text-tertiary">
                  {e.resourceLabel} · <time dateTime={e.timestamp} title={dataHora(e.timestamp)}>{faRelatiu(e.timestamp)}</time>
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <Link href={`${basePath}/auditoria?usuari=${encodeURIComponent(m.user.id)}`} className="inline-flex items-center gap-4 text-[12px] font-semibold text-brand hover:underline">
        Veure tota l&apos;activitat a l&apos;auditoria
      </Link>
    </div>
  );
}
