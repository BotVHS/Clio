"use client";

/**
 * Pantalla de Membres: qui té accés a l'espai, amb quins rols (diversos),
 * àmbits, vigència (avís «caduca en 5 dies») i estat (actiu / suspès /
 * caducat / pendent). Taula a escriptori, targetes a mòbil; el detall s'obre
 * en un panell lateral (MembreDrawer).
 */

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Plus, UserPlus, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, isParlamentCarrec } from "@/lib/parlament-espai-permissions";
import type { CatalegResponse, MembreCreateRequest, MembreDTO, MembresListResponse, MembreResponse } from "@/lib/parlament-permisos-contracte";
import { useParlament } from "../ParlamentContext";
import {
  ActionButton, CarrecBadge, CardList, CardListItem, DataTable, EmptyState, Field, FilterBar, FilterSelect, Modal, PersonAvatar, ResultCount, SearchInput,
  SectionHeader, SegmentedControl, SkeletonRows, StatusBadge, THead, Td, Th, Tr, controlCls,
} from "../ui";
import { api, missatgeError, urls, useCarrega } from "./api";
import { diesFins, normalitza } from "./format";
import { MembreDrawer } from "./MembreDrawer";
import { ambitLabels, colorHex, estatMembre, nomMembre, properaCaducitat, xipsAmbit } from "./model";
import { AVIS_CADUCITAT_DIES, ChipList, InlineNote, MemberStatusBadge, RoleChip, ScopeChip, ValidityBadge } from "./primitives";
import { LoadError, PermisosNav } from "./shared";

type FiltreEstat = "tots" | "actius" | "caduquen" | "suspesos" | "inactius";

export function MembresApp() {
  const { apiBase, basePath } = useParlament();
  const u = urls(apiBase);
  const { data: session } = useSession();
  const { success } = useToast();
  const llista = useCarrega<MembresListResponse>(u.membres);
  const cat = useCarrega<CatalegResponse>(u.cataleg);
  const [q, setQ] = useState("");
  const [rolF, setRolF] = useState("");
  const [estatF, setEstatF] = useState<FiltreEstat>("tots");
  const [obert, setObert] = useState<string | null>(null);
  const [afegir, setAfegir] = useState(false);

  const labels = useMemo(() => ambitLabels(cat.dades), [cat.dades]);
  const membres = useMemo(() => llista.dades?.membres ?? [], [llista.dades]);
  const caducaAviat = (m: MembreDTO) => {
    const d = properaCaducitat(m);
    if (!d) return false;
    const n = diesFins(d);
    return n >= 0 && n <= AVIS_CADUCITAT_DIES;
  };
  const counts = useMemo(
    () => ({
      tots: membres.length,
      actius: membres.filter((m) => estatMembre(m) === "actiu").length,
      caduquen: membres.filter((m) => estatMembre(m) === "actiu" && caducaAviat(m)).length,
      suspesos: membres.filter((m) => m.suspes).length,
      inactius: membres.filter((m) => ["caducat", "pendent"].includes(estatMembre(m))).length,
    }),
    [membres]
  );
  const filtrats = useMemo(() => {
    const nq = normalitza(q.trim());
    return membres
      .filter((m) => !nq || normalitza(`${m.user.nom ?? ""} ${m.user.email ?? ""} ${m.rols.map((r) => r.rolNom).join(" ")}`).includes(nq))
      .filter((m) => !rolF || m.rols.some((r) => r.rolId === rolF))
      .filter((m) => {
        const e = estatMembre(m);
        if (estatF === "actius") return e === "actiu";
        if (estatF === "caduquen") return e === "actiu" && caducaAviat(m);
        if (estatF === "suspesos") return e === "suspes";
        if (estatF === "inactius") return e === "caducat" || e === "pendent";
        return true;
      })
      .sort((a, b) => nomMembre(a).localeCompare(nomMembre(b), "ca"));
  }, [membres, q, rolF, estatF]);

  const d = llista.dades;
  const membreObert = membres.find((m) => m.id === obert) ?? null;
  const selfId = session?.user?.id;

  return (
    <div className="space-y-16">
      <PermisosNav basePath={basePath} />
      <SectionHeader
        title="Membres de l'espai"
        count={d ? membres.length : null}
        description="Usuaris de Clio amb accés a l'espai. Cada membre pot tenir diversos rols, limitats a uns òrgans o tipologies i amb data d'inici i de fi."
        actions={
          d?.potAfegir ? (
            <ActionButton size="bar" onClick={() => setAfegir(true)}>
              <UserPlus size={14} aria-hidden /> Afegir membre
            </ActionButton>
          ) : undefined
        }
      />

      {llista.estat === "error" && !d ? (
        <LoadError error={llista.error} onRetry={llista.recarrega} what="els membres" />
      ) : !d ? (
        <SkeletonRows rows={5} />
      ) : membres.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title="Encara no hi ha cap membre"
          text="Afegeix-hi els diputats, assessors i la resta de l'equip del grup."
          action={d.potAfegir ? <ActionButton onClick={() => setAfegir(true)}><UserPlus size={14} aria-hidden /> Afegir membre</ActionButton> : undefined}
        />
      ) : (
        <>
          {counts.caduquen > 0 && estatF !== "caduquen" && (
            <InlineNote tone="warning">
              {counts.caduquen === 1 ? "1 membre perd" : `${counts.caduquen} membres perden`} l&apos;accés (o algun rol) en els propers {AVIS_CADUCITAT_DIES} dies.{" "}
              <button type="button" onClick={() => setEstatF("caduquen")} className="font-semibold underline underline-offset-2 hover:no-underline">
                Veure&apos;ls
              </button>
            </InlineNote>
          )}
          <div className="space-y-10">
            <FilterBar right={<ResultCount shown={filtrats.length} total={membres.length} noun="membres" />}>
              <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per nom, correu o rol" aria-label="Cerca membres" wrapperClassName="w-full sm:w-[260px]" />
              <FilterSelect label="Rol" value={rolF} onChange={setRolF} active={!!rolF}>
                <option value="">Tots els rols</option>
                {d.rols.map((r) => (
                  <option key={r.id} value={r.id}>{r.nom}</option>
                ))}
              </FilterSelect>
            </FilterBar>
            <div className="overflow-x-auto -mx-4 px-4">
              <SegmentedControl<FiltreEstat>
                label="Filtra per estat"
                size="sm"
                value={estatF}
                onChange={setEstatF}
                options={[
                  { value: "tots", label: "Tots", count: counts.tots },
                  { value: "actius", label: "Actius", count: counts.actius },
                  { value: "caduquen", label: "Caduquen aviat", count: counts.caduquen },
                  { value: "suspesos", label: "Suspesos", count: counts.suspesos },
                  { value: "inactius", label: "Caducats o pendents", count: counts.inactius },
                ]}
              />
            </div>
          </div>

          {filtrats.length === 0 ? (
            <EmptyState
              compact
              icon={<Users size={18} />}
              title="Cap membre coincideix amb els filtres"
              action={<ActionButton variant="secondary" size="sm" onClick={() => { setQ(""); setRolF(""); setEstatF("tots"); }}>Netejar els filtres</ActionButton>}
            />
          ) : (
            <>
              <div className="hidden md:block">
                <DataTable label="Membres de l'espai">
                  <THead>
                    <tr>
                    <Th>Persona</Th>
                    <Th>Rols</Th>
                    <Th className="hidden lg:table-cell">Àmbit</Th>
                    <Th>Vigència</Th>
                    <Th>Estat</Th>
                    </tr>
                  </THead>
                  <tbody>
                    {filtrats.map((m) => (
                      <Tr key={m.id} onActivate={() => setObert(m.id)} label={`Obrir el detall de ${nomMembre(m)}`} muted={estatMembre(m) !== "actiu"} selected={obert === m.id}>
                        <Td>
                          <Persona m={m} self={m.user.id === selfId} veuContacte={d.veuContacte} />
                        </Td>
                        <Td>
                          <ChipList max={2}>{m.rols.map((r) => <RoleChip key={`${r.rolId}-${r.id}`} nom={r.rolNom} color={colorHex(r.rolColor)} title={r.vigent ? r.rolNom : `${r.rolNom} (fora de vigència)`} />)}</ChipList>
                        </Td>
                        <Td className="hidden lg:table-cell">
                          <ChipList max={2} empty={<span className="text-[12px] text-text-tertiary">Tot l&apos;espai</span>}>
                            {xipsAmbit(m.ambit, labels).map((x) => <ScopeChip key={x.key} label={x.label} kind={x.kind} />)}
                          </ChipList>
                        </Td>
                        <Td>
                          <ValidityBadge desde={m.validDesde} fins={properaCaducitat(m)} compact />
                        </Td>
                        <Td>
                          <MemberStatusBadge status={estatMembre(m)} size="xs" />
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </DataTable>
              </div>
              <div className="md:hidden">
                <CardList label="Membres de l'espai">
                  {filtrats.map((m) => (
                    <CardListItem key={m.id} onActivate={() => setObert(m.id)} muted={estatMembre(m) !== "actiu"} label={`Obrir el detall de ${nomMembre(m)}`}>
                      <div className="space-y-8">
                        <div className="flex items-start justify-between gap-8">
                          <Persona m={m} self={m.user.id === selfId} veuContacte={d.veuContacte} />
                          <MemberStatusBadge status={estatMembre(m)} size="xs" />
                        </div>
                        <div className="flex flex-wrap items-center gap-6 pl-[44px]">
                          {m.rols.map((r) => <RoleChip key={`${r.rolId}-${r.id}`} nom={r.rolNom} color={colorHex(r.rolColor)} />)}
                          {xipsAmbit(m.ambit, labels).slice(0, 2).map((x) => <ScopeChip key={x.key} label={x.label} kind={x.kind} />)}
                        </div>
                        {(properaCaducitat(m) || m.validDesde) && (
                          <div className="pl-[44px]">
                            <ValidityBadge desde={m.validDesde} fins={properaCaducitat(m)} compact />
                          </div>
                        )}
                      </div>
                    </CardListItem>
                  ))}
                </CardList>
              </div>
            </>
          )}
        </>
      )}

      {d && (
        <MembreDrawer
          membre={membreObert}
          llista={d}
          cataleg={cat.dades}
          esJo={!!membreObert && membreObert.user.id === selfId}
          onClose={() => setObert(null)}
          onChanged={llista.recarrega}
          onRemoved={() => {
            setObert(null);
            llista.recarrega();
          }}
        />
      )}

      {d && (
        <AfegirMembreDialog
          open={afegir}
          rols={d.rols.filter((r) => r.potAssignar)}
          onClose={() => setAfegir(false)}
          onAdd={async (body) => {
            const { membre } = await api<MembreResponse>(u.membres, { method: "POST", json: body }, "No s'ha pogut afegir el membre");
            success(`${nomMembre(membre)} ja té accés a l'espai`);
            setAfegir(false);
            llista.recarrega();
            setObert(membre.id);
          }}
        />
      )}
    </div>
  );
}

function Persona({ m, self, veuContacte }: { m: MembreDTO; self: boolean; veuContacte: boolean }) {
  const principal = m.rols.find((r) => r.rolId === m.rolId) ?? m.rols[0];
  return (
    <div className="flex items-center gap-10 min-w-0">
      <span className={estatMembre(m) === "actiu" ? "" : "opacity-50 grayscale"}>
        <PersonAvatar nom={nomMembre(m)} foto={m.user.imatge} color={colorHex(principal?.rolColor)} size={34} ring="none" />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-6 flex-wrap text-[13px] font-semibold text-text-primary">
          <span className="truncate">{nomMembre(m)}</span>
          {self && <StatusBadge size="xs" tone="brand">Tu</StatusBadge>}
          {m.numOverrides > 0 && (
            <StatusBadge size="xs" tone="info" title="Té excepcions de permisos personals">
              {m.numOverrides} {m.numOverrides === 1 ? "excepció" : "excepcions"}
            </StatusBadge>
          )}
        </p>
        <p className="flex items-center gap-6 text-[12px] text-text-secondary min-w-0">
          <CarrecBadge>{isParlamentCarrec(m.carrec) ? PARLAMENT_CARREC_LABELS[m.carrec] : m.carrec}</CarrecBadge>
          {veuContacte && m.user.email && <span className="truncate">{m.user.email}</span>}
        </p>
      </div>
    </div>
  );
}

function AfegirMembreDialog({
  open,
  rols,
  onClose,
  onAdd,
}: {
  open: boolean;
  rols: MembresListResponse["rols"];
  onClose: () => void;
  onAdd: (b: MembreCreateRequest) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [carrec, setCarrec] = useState<string>("ASSESSOR");
  const [sel, setSel] = useState<string[]>([]);
  const [fins, setFins] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [init, setInit] = useState(false);
  if (open && !init) {
    setInit(true);
    setEmail("");
    setCarrec("ASSESSOR");
    const def = [...rols].filter((r) => !r.sistema).sort((a, b) => a.prioritat - b.prioritat)[0] ?? rols[0];
    setSel(def ? [def.id] : []);
    setFins("");
    setErr(null);
  }
  if (!open && init) setInit(false);

  return (
    <Modal open={open} onClose={onClose} title="Afegir un membre" subtitle="Dona accés a l'espai a un usuari de Clio" width={520}>
      <form
        className="space-y-14"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setErr(null);
          try {
            await onAdd({ email: email.trim(), carrec, rols: sel.map((rolId) => ({ rolId })), validFins: fins ? new Date(`${fins}T23:59:59`).toISOString() : null });
          } catch (e2) {
            setErr(missatgeError(e2, "No s'ha pogut afegir el membre"));
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_160px] gap-12">
          <Field label="Correu de l'usuari">
            <input className={controlCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" autoFocus placeholder="nom@domini.cat" />
          </Field>
          <Field label="Càrrec">
            <select className={`${controlCls} cursor-pointer`} value={carrec} onChange={(e) => setCarrec(e.target.value)}>
              {PARLAMENT_CARRECS.map((c) => (
                <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
              ))}
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">Rols</legend>
          <div className="flex flex-wrap gap-6">
            {rols.map((r) => {
              const on = sel.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSel((s) => (on ? s.filter((x) => x !== r.id) : [...s, r.id]))}
                  className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-small border text-[12px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                    on ? "border-brand/40 bg-brand-light text-brand" : "border-border bg-surface text-text-secondary hover:border-slate-300 hover:text-text-primary"
                  }`}
                >
                  <span className="w-[8px] h-[8px] rounded-[2px]" style={{ background: colorHex(r.color) }} aria-hidden />
                  {r.nom}
                </button>
              );
            })}
          </div>
          {sel.length === 0 && <p className="mt-4 text-[11px] text-red-700">Tria almenys un rol.</p>}
        </fieldset>
        <Field label="Accés fins al (opcional)" hint="Deixa-ho en blanc per a un accés indefinit. Útil per a becaris o col·laboracions puntuals.">
          <input className={`${controlCls} sm:w-[200px]`} type="date" value={fins} onChange={(e) => setFins(e.target.value)} min={new Date().toISOString().slice(0, 10)} />
        </Field>
        {err && <InlineNote tone="danger">{err}</InlineNote>}
        <div className="flex flex-wrap justify-end gap-8">
          <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
          <ActionButton type="submit" loading={saving} disabled={!email.trim() || sel.length === 0}>
            <Plus size={14} aria-hidden /> Donar accés
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
