"use client";

/**
 * Pàgina de permisos: «Per què?» (explicador d'una acció per a un membre amb
 * la cadena de raons), permisos efectius d'un membre, mapa de calor de
 * l'equip (amb exportació CSV/JSON) i previsualització «Veure com».
 * La vista i la selecció viuen a la URL (?vista=&membre=&accio=&rol=).
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import { Check, Download, Eye, FileJson, HelpCircle, LayoutGrid, Lock, Minus, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  ACCIO_PER_CLAU,
  FUNCIONALITAT_PER_CLAU,
  NIVELL_INFO,
  NIVELL_ORDRE,
  type AmbitEfectiu,
  type CatalegResponse,
  type EfectiusResponse,
  type Explicacio,
  type MatriuExport,
  type MembresListResponse,
  type PermisosEfectiusDTO,
  type RolsListResponse,
  type SimularResponse,
} from "@/lib/parlament-permisos-contracte";
import { useParlament } from "../ParlamentContext";
import { ActionButton, EmptyState, Field, SectionHeader, SegmentedControl, Skeleton, SkeletonRows, StatusBadge, controlCls } from "../ui";
import { api, missatgeError, urls, useCarrega } from "./api";
import { aCsv, descarregar } from "./format";
import { EffectiveHeatmap, type HeatColumn, type HeatRow } from "./EffectiveHeatmap";
import { LEVEL_OPTIONS, ambitLabels, colorHex, marcaExcepcio, nivellDesDAccions, nomMembre, passosARaons, type AmbitLabels } from "./model";
import { InlineNote, LevelChip, LevelLegend, OverrideMark, PreviewBanner, ReasonChain, RoleSwatch, ScopeChip, Verdict } from "./primitives";
import { LoadError, PermisosNav } from "./shared";

type Vista = "explicar" | "efectius" | "equip" | "veure-com";

export function PermisosApp() {
  const { apiBase, basePath } = useParlament();
  const u = urls(apiBase);
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const vista = (["explicar", "efectius", "equip", "veure-com"].includes(sp.get("vista") ?? "") ? sp.get("vista") : "explicar") as Vista;
  const setParams = useCallback(
    (p: Record<string, string | null>) => {
      const n = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(p)) {
        if (v) n.set(k, v);
        else n.delete(k);
      }
      router.replace(`${path}?${n.toString()}`, { scroll: false });
    },
    [sp, router, path]
  );

  const cat = useCarrega<CatalegResponse>(u.cataleg);
  const membres = useCarrega<MembresListResponse>(u.membres);
  const labels = useMemo(() => ambitLabels(cat.dades), [cat.dades]);

  return (
    <div className="space-y-16">
      <PermisosNav basePath={basePath} />
      <SectionHeader
        title="Permisos efectius"
        description="Comprova què pot fer cada membre i per què: la suma dels seus rols, les excepcions personals, l'àmbit i la vigència."
      />
      <div className="overflow-x-auto -mx-4 px-4">
        <SegmentedControl<Vista>
          label="Vista"
          value={vista}
          onChange={(v) => setParams({ vista: v })}
          options={[
            { value: "explicar", label: "Per què?", icon: <HelpCircle size={13} aria-hidden /> },
            { value: "efectius", label: "Per membre", icon: <LayoutGrid size={13} aria-hidden /> },
            { value: "equip", label: "Equip", icon: <Users size={13} aria-hidden /> },
            { value: "veure-com", label: "Veure com", icon: <Eye size={13} aria-hidden /> },
          ]}
        />
      </div>

      {cat.estat === "error" && !cat.dades ? (
        <LoadError error={cat.error} onRetry={cat.recarrega} what="els permisos" />
      ) : !cat.dades ? (
        <SkeletonRows rows={4} avatar={false} />
      ) : vista === "explicar" ? (
        <Explicador cat={cat.dades} membres={membres.dades} labels={labels} membreId={sp.get("membre") ?? ""} accio={sp.get("accio") ?? ""} organ={sp.get("organ") ?? ""} tipologia={sp.get("tipologia") ?? ""} setParams={setParams} />
      ) : vista === "efectius" ? (
        <EfectiusMembre cat={cat.dades} membres={membres.dades} labels={labels} membreId={sp.get("membre") ?? ""} setParams={setParams} />
      ) : vista === "equip" ? (
        <Equip cat={cat.dades} setParams={setParams} />
      ) : (
        <VeureCom cat={cat.dades} membres={membres.dades} labels={labels} rolIds={sp.getAll("rol")} membreId={sp.get("membre") ?? ""} setParams={setParams} />
      )}
    </div>
  );
}

type SetParams = (p: Record<string, string | null>) => void;

function MembreSelect({ membres, value, onChange, label = "Membre" }: { membres: MembresListResponse | null; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Field label={label}>
      <select className={`${controlCls} cursor-pointer`} value={value} onChange={(e) => onChange(e.target.value)} disabled={!membres}>
        <option value="">{membres ? "Tria un membre…" : "Carregant…"}</option>
        {[...(membres?.membres ?? [])]
          .sort((a, b) => nomMembre(a).localeCompare(nomMembre(b), "ca"))
          .map((m) => (
            <option key={m.id} value={m.id}>
              {nomMembre(m)}
              {m.suspes ? " (suspès)" : !m.actiu ? " (sense accés)" : ""}
            </option>
          ))}
      </select>
    </Field>
  );
}

function AmbitEfectiuChips({ a, labels }: { a: AmbitEfectiu | undefined | null; labels: AmbitLabels }) {
  if (!a) return null;
  const xs = [
    ...(a.organs ?? []).map((c) => <ScopeChip key={`o${c}`} kind="Òrgan" label={labels.organ(c)} />),
    ...(a.tipologies ?? []).map((c) => <ScopeChip key={`t${c}`} kind="Tipus" label={labels.tipologia(c)} />),
    ...a.organsExclosos.map((c) => <ScopeChip key={`xo${c}`} kind="Excepte" label={labels.organ(c)} />),
    ...a.tipologiesExcloses.map((c) => <ScopeChip key={`xt${c}`} kind="Excepte" label={labels.tipologia(c)} />),
  ];
  if (xs.length === 0) return null;
  return <span className="inline-flex flex-wrap gap-4">{xs}</span>;
}

// ─── Per què? ────────────────────────────────────────────────────────────────

function Explicador({
  cat,
  membres,
  labels,
  membreId,
  accio,
  organ,
  tipologia,
  setParams,
}: {
  cat: CatalegResponse;
  membres: MembresListResponse | null;
  labels: AmbitLabels;
  membreId: string;
  accio: string;
  organ: string;
  tipologia: string;
  setParams: SetParams;
}) {
  const { apiBase } = useParlament();
  const f = accio ? FUNCIONALITAT_PER_CLAU[accio.split(".")[0]] : undefined;
  const url = membreId && accio ? urls(apiBase).explicar({ membreId, accio, organ, tipologia }) : null;
  const res = useCarrega<{ explicacio: Explicacio }>(url);
  const membre = membres?.membres.find((m) => m.id === membreId);
  const exp = url ? res.dades?.explicacio : undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-16 items-start">
      <form className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12 lg:sticky lg:top-16" onSubmit={(e) => e.preventDefault()} aria-label="Pregunta">
        <p className="text-[13px] font-semibold text-text-primary">Pot aquesta persona…</p>
        <MembreSelect membres={membres} value={membreId} onChange={(v) => setParams({ membre: v || null })} />
        <Field label="Acció">
          <select className={`${controlCls} cursor-pointer`} value={accio} onChange={(e) => setParams({ accio: e.target.value || null, organ: null, tipologia: null })}>
            <option value="">Tria una acció…</option>
            {cat.cataleg.map((a) => (
              <optgroup key={a.clau} label={a.label}>
                {a.funcionalitats.flatMap((fx) =>
                  fx.accions.map((x) => (
                    <option key={x.clau} value={x.clau}>
                      {fx.label} › {x.label}
                    </option>
                  ))
                )}
              </optgroup>
            ))}
          </select>
        </Field>
        {f?.abast?.includes("organ") && (
          <Field label="Sobre l'òrgan (opcional)">
            <select className={`${controlCls} cursor-pointer`} value={organ} onChange={(e) => setParams({ organ: e.target.value || null })}>
              <option value="">Qualsevol</option>
              {cat.organs.map((o) => (
                <option key={o.codi} value={o.codi}>{o.sigla ? `${o.sigla} · ${o.nom}` : o.nom}</option>
              ))}
            </select>
          </Field>
        )}
        {f?.abast?.includes("tipologia") && cat.tipologies.length > 0 && (
          <Field label="Tipologia d'iniciativa (opcional)">
            <select className={`${controlCls} cursor-pointer`} value={tipologia} onChange={(e) => setParams({ tipologia: e.target.value || null })}>
              <option value="">Qualsevol</option>
              {cat.tipologies.map((t) => (
                <option key={t.codi} value={t.codi}>{t.nom ? `${t.codi} · ${t.nom}` : t.codi}</option>
              ))}
            </select>
          </Field>
        )}
      </form>

      <div className="space-y-14 min-w-0" aria-live="polite">
        {!url ? (
          <EmptyState icon={<HelpCircle size={20} />} title="Tria un membre i una acció" text="Veuràs si la pot fer i la cadena de raons: rols, excepcions, àmbit i vigència." />
        ) : res.estat === "error" && !exp ? (
          <LoadError error={res.error} onRetry={res.recarrega} what="l'explicació" />
        ) : !exp || res.estat === "carregant" ? (
          <div className="space-y-12" aria-busy="true">
            <Skeleton className="h-[68px] w-full rounded-card" />
            <Skeleton className="h-[200px] w-full rounded-card" />
          </div>
        ) : (
          <>
            <Verdict
              allowed={exp.permes}
              title={
                <>
                  {membre ? nomMembre(membre) : "Aquest membre"} {exp.permes ? "pot" : "no pot"} «{ACCIO_PER_CLAU[exp.accio]?.label ?? exp.accio}»
                </>
              }
              subtitle={exp.resum}
            />
            {exp.permes && exp.ambit && (
              <div className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
                Només dins de: <AmbitEfectiuChips a={exp.ambit} labels={labels} />
              </div>
            )}
            <section className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12" aria-labelledby="cadena">
              <h3 id="cadena" className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Com s&apos;ha decidit</h3>
              <ReasonChain steps={passosARaons(exp.passos, exp.permes, labels)} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Per membre ──────────────────────────────────────────────────────────────

function EfectiusMembre({ cat, membres, labels, membreId, setParams }: { cat: CatalegResponse; membres: MembresListResponse | null; labels: AmbitLabels; membreId: string; setParams: SetParams }) {
  const { apiBase, slug } = useParlament();
  const res = useCarrega<EfectiusResponse>(membreId ? urls(apiBase).efectius(membreId) : null);
  const d = membreId ? res.dades : null;
  const nom = d?.membre ? nomMembre(d.membre) : "membre";

  function exporta(format: "csv" | "json") {
    if (!d) return;
    const fitxer = `permisos-${slug}-${nom.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${new Date().toISOString().slice(0, 10)}`;
    if (format === "json") {
      descarregar(`${fitxer}.json`, JSON.stringify({ generat: new Date().toISOString(), membre: d.membre, efectius: d.efectius }, null, 2), "application/json");
      return;
    }
    const perm = new Set(d.efectius.permeses);
    const files: Array<Array<string>> = [["Àrea", "Funcionalitat", "Nivell", "Acció", "Permesa", "Motiu"]];
    for (const a of cat.cataleg)
      for (const f of a.funcionalitats)
        for (const x of f.accions) files.push([a.label, f.label, NIVELL_INFO[d.efectius.nivells[f.clau] ?? "CAP"].label, x.label, perm.has(x.clau) ? "Sí" : "No", d.explicacions[x.clau]?.resum ?? ""]);
    descarregar(`${fitxer}.csv`, aCsv(files), "text/csv");
  }

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-end gap-10">
        <div className="w-full sm:w-[320px]">
          <MembreSelect membres={membres} value={membreId} onChange={(v) => setParams({ membre: v || null })} />
        </div>
        {d && (
          <div className="flex gap-8 sm:ml-auto">
            <ActionButton variant="secondary" size="bar" onClick={() => exporta("csv")}>
              <Download size={14} aria-hidden /> CSV
            </ActionButton>
            <ActionButton variant="secondary" size="bar" onClick={() => exporta("json")}>
              <FileJson size={14} aria-hidden /> JSON
            </ActionButton>
          </div>
        )}
      </div>
      {!membreId ? (
        <EmptyState icon={<LayoutGrid size={20} />} title="Tria un membre" text="Veuràs el resultat final de tots els seus rols i excepcions, funcionalitat per funcionalitat." />
      ) : res.estat === "error" && !d ? (
        <LoadError error={res.error} onRetry={res.recarrega} what="els permisos d'aquest membre" />
      ) : !d ? (
        <SkeletonRows rows={5} avatar={false} />
      ) : (
        <>
          {!d.efectius.entrar && <InlineNote tone="danger" icon={<Lock size={13} />}>Ara mateix aquest membre no pot entrar a l&apos;espai (suspès, fora de vigència o espai desactivat).</InlineNote>}
          {d.membre && (
            <p className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
              Rols:{" "}
              {d.membre.rols.map((r) => (
                <span key={`${r.rolId}-${r.id}`} className={`inline-flex items-center gap-4 ${r.vigent ? "text-text-primary" : "line-through"}`}>
                  <RoleSwatch color={colorHex(r.rolColor)} size={8} /> {r.rolNom}
                </span>
              ))}
            </p>
          )}
          <LevelLegend options={LEVEL_OPTIONS} />
          <div className="space-y-10">
            {cat.cataleg.map((a) => (
              <section key={a.clau} className="rounded-card border border-border bg-surface shadow-card overflow-hidden" aria-labelledby={`ef-${a.clau}`}>
                <h3 id={`ef-${a.clau}`} className="px-14 py-10 bg-background border-b border-border text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{a.label}</h3>
                <ul className="divide-y divide-border">
                  {a.funcionalitats.map((f) => (
                    <FilaEfectiva key={f.clau} f={f.clau} ef={d.efectius} labels={labels} onExplain={(x) => setParams({ vista: "explicar", accio: x })} explicacions={d.explicacions} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function FilaEfectiva({ f, ef, labels, onExplain, explicacions }: { f: string; ef: PermisosEfectiusDTO; labels: AmbitLabels; onExplain: (accio: string) => void; explicacions: Record<string, Explicacio> }) {
  const def = FUNCIONALITAT_PER_CLAU[f];
  const n = ef.nivells[f] ?? "CAP";
  const perm = new Set(ef.permeses);
  const marca = marcaExcepcio(f, ef);
  return (
    <li className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-x-16 gap-y-8 px-14 py-10">
      <div className="flex items-center gap-8 min-w-0">
        <LevelChip label={NIVELL_INFO[n].label} rank={NIVELL_ORDRE[n]} />
        <span className="text-[13px] font-medium text-text-primary truncate">{def.label}</span>
        {marca && <OverrideMark kind={marca} />}
      </div>
      <ul className="flex flex-wrap gap-4" aria-label={`Accions de ${def.label}`}>
        {def.accions.map((x) => {
          const ok = perm.has(x.clau);
          return (
            <li key={x.clau}>
              <button
                type="button"
                onClick={() => onExplain(x.clau)}
                title={explicacions[x.clau]?.resum ?? "Per què?"}
                className={`inline-flex items-center gap-4 h-[24px] px-8 rounded-pill border text-[11px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                  ok ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                }`}
              >
                {ok ? <Check size={10} strokeWidth={3} aria-hidden /> : <Minus size={10} strokeWidth={3} aria-hidden />}
                {x.label}
                <span className="sr-only">{ok ? ": permesa" : ": no permesa"}. Per què?</span>
              </button>
            </li>
          );
        })}
        {ef.ambits[def.accions[0]?.clau] && (
          <li className="basis-full">
            <AmbitEfectiuChips a={ef.ambits[def.accions[0].clau]} labels={labels} />
          </li>
        )}
      </ul>
    </li>
  );
}

// ─── Equip (mapa de calor) ───────────────────────────────────────────────────

function Equip({ cat, setParams }: { cat: CatalegResponse; setParams: SetParams }) {
  const { apiBase, slug } = useParlament();
  const { error: toastError } = useToast();
  const u = urls(apiBase);
  const res = useCarrega<MatriuExport>(u.matriu("json"));
  const d = res.dades;
  const rows: HeatRow[] = useMemo(() => cat.cataleg.flatMap((a) => a.funcionalitats.map((f) => ({ key: f.clau, label: f.label, area: a.clau }))), [cat.cataleg]);
  const cols: HeatColumn[] = useMemo(() => (d?.membres ?? []).map((m) => ({ key: m.id, label: m.nom ?? m.email ?? "—", sublabel: m.actiu ? m.rols.join(", ") : "Sense accés" })), [d]);
  const perms = useMemo(() => new Map((d?.membres ?? []).map((m) => [m.id, new Set(m.permeses)])), [d]);

  async function exportaJson() {
    try {
      const j = d ?? (await api<MatriuExport>(u.matriu("json")));
      descarregar(`matriu-permisos-${slug}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(j, null, 2), "application/json");
    } catch (e) {
      toastError(missatgeError(e));
    }
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center gap-10">
        <LevelLegend options={LEVEL_OPTIONS} className="flex-1" />
        <div className="flex gap-8">
          <a
            href={u.matriu("csv")}
            download
            className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
          >
            <Download size={14} aria-hidden /> CSV
          </a>
          <ActionButton variant="secondary" size="bar" onClick={exportaJson}>
            <FileJson size={14} aria-hidden /> JSON
          </ActionButton>
        </div>
      </div>
      {res.estat === "error" && !d ? (
        <LoadError error={res.error} onRetry={res.recarrega} what="la matriu de l'equip" />
      ) : !d ? (
        <Skeleton className="h-[360px] w-full rounded-card" />
      ) : d.membres.length === 0 ? (
        <EmptyState icon={<Users size={20} />} title="Encara no hi ha membres" text="Quan n'hi hagi, aquí veuràs què pot fer cadascú d'un cop d'ull." />
      ) : (
        <>
          <p className="text-[12px] text-text-secondary">Clica una cel·la per veure per què aquell membre té aquell accés.</p>
          <EffectiveHeatmap
            caption="Nivell efectiu de cada membre per funcionalitat"
            columns={cols}
            rows={rows}
            areas={cat.cataleg.map((a) => ({ key: a.clau, label: a.label }))}
            levels={LEVEL_OPTIONS}
            cell={(r, c) => {
              const p = perms.get(c.key) ?? new Set<string>();
              const n = nivellDesDAccions(r.key, p);
              const m = d.membres.find((x) => x.id === c.key);
              const scoped = FUNCIONALITAT_PER_CLAU[r.key]?.accions.some((a) => m?.ambits[a.clau]);
              return { level: n, title: `${c.label} · ${r.label}: ${NIVELL_INFO[n].label}${scoped ? " (amb àmbit restringit)" : ""}` };
            }}
            onCellClick={(r, c) => setParams({ vista: "explicar", membre: c.key, accio: FUNCIONALITAT_PER_CLAU[r.key]?.accions[0]?.clau ?? null })}
          />
        </>
      )}
    </div>
  );
}

// ─── Veure com ───────────────────────────────────────────────────────────────

function VeureCom({ cat, membres, labels, rolIds, membreId, setParams }: { cat: CatalegResponse; membres: MembresListResponse | null; labels: AmbitLabels; rolIds: string[]; membreId: string; setParams: SetParams }) {
  const { apiBase, basePath, nom: nomEspai, iniciaPrevisualitzacio } = useParlament();
  const router = useRouter();
  const u = urls(apiBase);
  const rols = useCarrega<RolsListResponse>(u.rols);
  const actiu = rolIds.length > 0 || !!membreId;
  const res = useCarrega<SimularResponse>(actiu ? u.simular({ rolIds: rolIds.length ? rolIds : undefined, membreId: membreId || undefined }) : null);
  const mode: "rol" | "membre" = membreId ? "membre" : "rol";

  if (!actiu) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
        <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12">
          <p className="text-[13px] font-semibold text-text-primary">Veure com un rol</p>
          <p className="text-[12px] text-text-secondary">Previsualitza l&apos;espai amb només els permisos d&apos;un rol, abans d&apos;assignar-lo.</p>
          <Field label="Rol">
            <select className={`${controlCls} cursor-pointer`} value="" onChange={(e) => e.target.value && setParams({ rol: e.target.value, membre: null })} disabled={!rols.dades}>
              <option value="">{rols.dades ? "Tria un rol…" : "Carregant…"}</option>
              {rols.dades?.rols.map((r) => (
                <option key={r.id} value={r.id}>{r.nom}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12">
          <p className="text-[13px] font-semibold text-text-primary">Veure com un membre</p>
          <p className="text-[12px] text-text-secondary">Amb tots els seus rols, excepcions, àmbit i vigència d&apos;avui.</p>
          <MembreSelect membres={membres} value="" onChange={(v) => v && setParams({ membre: v })} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-14">
      <PreviewBanner
        kind={mode}
        subject={res.dades?.etiqueta.replace(/^(Rol|Membre)\s+/, "") ?? "…"}
        onExit={() => setParams({ rol: null, membre: null })}
      />
      {res.dades && res.dades.efectius.entrar && (
        <div className="flex justify-end">
          <a
            href={basePath}
            onClick={(e) => {
              e.preventDefault();
              iniciaPrevisualitzacio({ etiqueta: res.dades!.etiqueta, efectius: res.dades!.efectius });
              router.push(basePath);
            }}
            className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50"
          >
            Navega per l&apos;espai amb aquests permisos
          </a>
        </div>
      )}
      {res.estat === "error" && !res.dades ? (
        <LoadError error={res.error} onRetry={res.recarrega} what="la previsualització" />
      ) : !res.dades ? (
        <div className="space-y-10" aria-busy="true">
          <Skeleton className="h-[40px] w-full rounded-small" />
          <SkeletonRows rows={4} avatar={false} />
        </div>
      ) : (
        <PreviewShell ef={res.dades.efectius} cat={cat} labels={labels} nomEspai={nomEspai} />
      )}
    </div>
  );
}

/** Previsualització de només lectura de l'espai amb uns permisos efectius. */
function PreviewShell({ ef, cat, labels, nomEspai }: { ef: PermisosEfectiusDTO; cat: CatalegResponse; labels: AmbitLabels; nomEspai: string }) {
  const visibles = cat.cataleg.flatMap((a) => a.funcionalitats.filter((f) => (ef.nivells[f.clau] ?? "CAP") !== "CAP" || f.accions.some((x) => ef.permeses.includes(x.clau))).map((f) => ({ a, f })));
  const ocultes = cat.cataleg.flatMap((a) => a.funcionalitats).filter((f) => !visibles.some((v) => v.f.clau === f.clau));
  const perm = new Set(ef.permeses);

  if (!ef.entrar) {
    return (
      <EmptyState
        icon={<Lock size={20} />}
        title="No podria entrar a l'espai"
        text="Amb aquests permisos (o aquesta situació: suspès, fora de vigència…) l'espai no és accessible. Veuria la pantalla «No tens accés a aquest espai»."
      />
    );
  }

  return (
    <div className="rounded-card border-2 border-dashed border-slate-300 bg-background p-12 sm:p-16 space-y-14" aria-label="Previsualització de només lectura" aria-readonly="true">
      {/* Pestanyes simulades */}
      <div className="space-y-6">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">{nomEspai} · pestanyes visibles</p>
        <ul className="flex gap-2 overflow-x-auto border-b border-border" aria-label="Pestanyes que veuria">
          {visibles.filter((v) => !v.f.properament).map(({ f }) => (
            <li key={f.clau} className="shrink-0 px-10 h-[36px] inline-flex items-center gap-6 text-[13px] font-medium text-text-secondary">
              {f.label}
            </li>
          ))}
          {visibles.filter((v) => !v.f.properament).length === 0 && <li className="px-10 h-[36px] inline-flex items-center text-[13px] text-text-tertiary">Només la pàgina d&apos;inici</li>}
        </ul>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-10">
        {visibles.map(({ a, f }) => {
          const n = ef.nivells[f.clau] ?? "CAP";
          const pot = f.accions.filter((x) => perm.has(x.clau));
          const noPot = f.accions.filter((x) => !perm.has(x.clau));
          const amb = pot.map((x) => ef.ambits[x.clau]).find(Boolean);
          return (
            <article key={f.clau} className="rounded-card border border-border bg-surface shadow-card p-14 space-y-10">
              <header className="flex items-start justify-between gap-8">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">{a.label}</p>
                  <h3 className="text-[14px] font-semibold text-text-primary">{f.label}</h3>
                </div>
                <LevelChip label={NIVELL_INFO[n].label} rank={NIVELL_ORDRE[n]} />
              </header>
              {f.properament && <StatusBadge size="xs">Properament</StatusBadge>}
              <ul className="space-y-4" aria-label="Pot fer">
                {pot.map((x) => (
                  <li key={x.clau} className="flex items-center gap-6 text-[12px] text-text-primary">
                    <Check size={12} className="text-emerald-600 shrink-0" strokeWidth={3} aria-hidden /> {x.label}
                  </li>
                ))}
              </ul>
              {noPot.length > 0 && (
                <ul className="space-y-4 pt-8 border-t border-border" aria-label="No pot fer">
                  {noPot.map((x) => (
                    <li key={x.clau} className="flex items-center gap-6 text-[12px] text-text-tertiary">
                      <Lock size={11} className="shrink-0" aria-hidden /> {x.label}
                    </li>
                  ))}
                </ul>
              )}
              {amb && (
                <div className="pt-4">
                  <AmbitEfectiuChips a={amb} labels={labels} />
                </div>
              )}
            </article>
          );
        })}
      </div>

      {ocultes.length > 0 && (
        <p className="text-[12px] text-text-secondary">
          <strong className="font-semibold text-text-primary">Ocult:</strong> {ocultes.map((f) => f.label).join(" · ")}
        </p>
      )}
    </div>
  );
}
