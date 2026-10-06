"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  RefreshCw, DatabaseZap, Sparkles, Binary, ListRestart, ShieldAlert, Rocket, CheckCircle2, AlertTriangle, Settings2, CircleSlash, History, TriangleAlert,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import {
  ActionButton, CapMeter, ConfirmDialog, ErrorState, IconButton, JobPanel, NoPermission, SectionCard, SkeletonRows, StatTile, StatusBadge, FilterSelect,
  controlCls, fieldCls, labelCls, type Tone,
} from "@/components/institucions/ui";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import {
  useCancellaTasca, useConfiguracioInstitucions, useDesaConfiguracio, useLlancaTasca, useTasques, type ConfiguracioResposta, type FontEstat, type Tasca,
} from "@/lib/institucions-hooks";
import { LABEL_TIPUS_INSTITUCIO, data, haFa } from "@/components/institucions/format";
import { useMyPermissions } from "@/lib/hooks";

const ACCIONS = [
  { tipus: "SYNC", icon: RefreshCw, principal: true },
  { tipus: "ANALISI_IA", icon: Sparkles, principal: true },
  { tipus: "EMBEDDINGS", icon: Binary, principal: true },
  { tipus: "REINDEX", icon: ListRestart, confirma: "Esborrarà l'índex de cerca i el reconstruirà (els embeddings desats es reaprofiten). Continuar?" },
  { tipus: "SYNC_COMPLET", icon: DatabaseZap, confirma: "La càrrega completa torna a baixar tot l'històric de cada font (pot trigar molta estona amb Barcelona). Continuar?" },
  { tipus: "ALERTES", icon: ShieldAlert },
  { tipus: "TOT", icon: Rocket, confirma: "Sincronitzarà, recalcularà alertes, analitzarà amb IA i generarà embeddings. Continuar?" },
] as const;

const LABEL_ESTAT: Record<string, { label: string; tone: Tone }> = {
  EN_CURS: { label: "En curs", tone: "progress" },
  OK: { label: "Correcta", tone: "success" },
  ERROR: { label: "Error", tone: "danger" },
  CANCELLADA: { label: "Cancel·lada", tone: "neutral" },
};

function BarraTasca({ t, label, onCancel, cancelant }: { t: Tasca; label: string; onCancel: () => void; cancelant?: boolean }) {
  return (
    <JobPanel
      icon={<RefreshCw size={17} className="animate-spin motion-reduce:animate-none [animation-duration:2.5s]" />}
      title={label}
      description={t.missatge ?? undefined}
      onCancel={onCancel}
      busy={cancelant}
      job={{
        id: t.id,
        titol: label,
        estat: "running",
        fet: t.fet,
        total: t.total || null,
        fase: t.fase ?? "Preparant…",
        iniciat: t.startedAt,
        avisos: t.log?.length ? t.log : undefined,
      }}
    />
  );
}

function ChipFont({ f, info }: { f?: FontEstat; info: { label: string } }) {
  if (!f) return <span title={`${info.label}: mai sincronitzada`} aria-label={`${info.label}: mai sincronitzada`} role="img" className="inline-flex items-center justify-center w-[20px] h-[20px] rounded-[5px] bg-slate-100 text-text-tertiary"><CircleSlash size={11} aria-hidden /></span>;
  const error = f.errorsConsecutius > 0;
  const omes = !error && !!f.ultimError;
  const titol = `${info.label}\n${error ? `ERROR: ${f.ultimError}` : omes ? f.ultimError : `OK ${haFa(f.ultimOk)}`}\n${f.registres.toLocaleString("ca-ES")} registres${f.backfillComplet ? " · històric complet" : ""}`;
  return (
    <span title={titol} aria-label={titol} role="img" className={`inline-flex items-center justify-center w-[20px] h-[20px] rounded-[5px] ${error ? "bg-red-100 text-red-700" : omes ? "bg-slate-100 text-text-tertiary" : "bg-emerald-100 text-emerald-700"}`}>
      {error ? <AlertTriangle size={11} aria-hidden /> : omes ? <CircleSlash size={11} aria-hidden /> : <CheckCircle2 size={11} aria-hidden />}
    </span>
  );
}

function FormIA({ cfg }: { cfg: ConfiguracioResposta }) {
  const desa = useDesaConfiguracio();
  const toast = useToast();
  const [f, setF] = useState(cfg.config);
  const [cats, setCats] = useState("");
  useEffect(() => {
    setF(cfg.config);
    setCats(cfg.config.categoriesTematiques.map((c) => `${c.label}: ${c.paraules.join(", ")}`).join("\n"));
  }, [cfg.config]);
  const guarda = () => {
    const categoriesTematiques = cats
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf(":");
        const label = i >= 0 ? l.slice(0, i) : l;
        const resta = i >= 0 ? l.slice(i + 1) : "";
        const id = label.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        return { id: id || "categoria", label: label.trim(), paraules: resta.split(",").map((p) => p.trim()).filter(Boolean) };
      })
      .filter((c) => c.paraules.length);
    desa.mutate(
      { config: { iaProveidor: f.iaProveidor, limitIaDiari: Number(f.limitIaDiari), limitEmbeddingsDiari: Number(f.limitEmbeddingsDiari), autoAnalisi: f.autoAnalisi, llindarMenor: Number(f.llindarMenor), llindarMenorObres: Number(f.llindarMenorObres), categoriesTematiques } },
      { onSuccess: () => toast.success("Configuració desada"), onError: (e) => toast.error(e instanceof Error ? e.message : "Error") }
    );
  };
  return (
    <SectionCard
      title="IA, límits i regles"
      icon={<Settings2 size={15} />}
      description="Proveïdor de l'anàlisi massiva, límits diaris de cost i llindars de les regles d'alerta."
      footer={<ActionButton onClick={guarda} loading={desa.isPending}>Desa la configuració</ActionButton>}
    >
      <div className="grid sm:grid-cols-2 gap-x-16 gap-y-14">
        <label className="block sm:col-span-2">
          <span className={labelCls}>Proveïdor d&apos;IA per a l&apos;anàlisi massiva</span>
          <select className={controlCls} value={f.iaProveidor} onChange={(e) => setF({ ...f, iaProveidor: e.target.value })}>
            <option value="AUTO">Automàtic (RunPod si hi és; si no, el primer disponible)</option>
            {cfg.ia.opcions.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.disponible}>{o.label} — {o.model}{o.disponible ? "" : ` (no disponible: ${o.motiu})`}</option>
            ))}
          </select>
          <span className="block text-[11px] text-text-secondary mt-5">
            Efectiu ara: {cfg.ia.efectiu ? `${cfg.ia.efectiu.id} · ${cfg.ia.efectiu.model}${cfg.ia.efectiu.substitut ? " (substitut)" : ""}` : "cap proveïdor configurat"} · Embeddings: {cfg.ia.embeddings.provider} · {cfg.ia.embeddings.model}
          </span>
        </label>
        <label className="block"><span className={labelCls}>Límit diari de crides d&apos;IA</span><input type="number" className={`${controlCls} tabular-nums`} value={f.limitIaDiari} onChange={(e) => setF({ ...f, limitIaDiari: Number(e.target.value) })} /></label>
        <label className="block"><span className={labelCls}>Límit diari d&apos;embeddings</span><input type="number" className={`${controlCls} tabular-nums`} value={f.limitEmbeddingsDiari} onChange={(e) => setF({ ...f, limitEmbeddingsDiari: Number(e.target.value) })} /></label>
        <label className="block"><span className={labelCls}>Llindar contracte menor (serveis, € sense IVA)</span><input type="number" className={`${controlCls} tabular-nums`} value={f.llindarMenor} onChange={(e) => setF({ ...f, llindarMenor: Number(e.target.value) })} /></label>
        <label className="block"><span className={labelCls}>Llindar contracte menor d&apos;obres</span><input type="number" className={`${controlCls} tabular-nums`} value={f.llindarMenorObres} onChange={(e) => setF({ ...f, llindarMenorObres: Number(e.target.value) })} /></label>
        <label className="flex items-start gap-8 sm:col-span-2 text-[13px] text-text-primary cursor-pointer">
          <input type="checkbox" className="mt-[3px] w-[15px] h-[15px] accent-[#0f4c81]" checked={f.autoAnalisi} onChange={(e) => setF({ ...f, autoAnalisi: e.target.checked })} />
          Analitza automàticament amb IA les actes noves després del sync nocturn (dins el límit diari)
        </label>
        <label className="block sm:col-span-2">
          <span className={labelCls}>Categories de despesa temàtica</span>
          <textarea className={`${fieldCls} py-8 min-h-[150px] text-[12px] font-mono leading-relaxed`} value={cats} onChange={(e) => setCats(e.target.value)} />
          <span className="block text-[11px] text-text-secondary mt-5">Una per línia: «Nom: paraula, paraula…». Les sigles curtes en majúscules es busquen com a coincidència exacta.</span>
        </label>
      </div>
    </SectionCard>
  );
}

export default function InstitucionsConfiguracioPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: perms, isLoading: carregantPerms } = useMyPermissions();
  const potEditar = perms?.effective["institucions.configuracio"] === "EDIT";
  const { data: cfg, isLoading, error } = useConfiguracioInstitucions();
  const { data: tasques } = useTasques();
  const llanca = useLlancaTasca();
  const cancel = useCancellaTasca();
  const desa = useDesaConfiguracio();
  const [maxActes, setMaxActes] = useState(100);
  const [refer, setRefer] = useState(false);
  const [filtreTipus, setFiltreTipus] = useState("actives");
  const enCurs = tasques?.enCurs ?? null;

  // Quan acaba una tasca, refresquem l'estat
  const [darrera, setDarrera] = useState<string | null>(null);
  useEffect(() => {
    if (darrera && !enCurs) {
      qc.invalidateQueries({ queryKey: ["institucions-configuracio"] });
      qc.invalidateQueries({ queryKey: ["institucions"] });
    }
    setDarrera(enCurs?.id ?? null);
  }, [enCurs, darrera, qc]);

  const fontsPerInst = useMemo(() => new Map((cfg?.institucions ?? []).map((i) => [i.id, new Map(i.fonts.map((f) => [f.dataset, f]))])), [cfg]);

  const [perConfirmar, setPerConfirmar] = useState<{ tipus: string; params: Record<string, unknown>; text: string } | null>(null);
  const executa = (tipus: string, params: Record<string, unknown>) =>
    llanca.mutate({ tipus, params }, { onSuccess: () => { toast.success("Tasca iniciada"); setPerConfirmar(null); }, onError: (e) => toast.error(e instanceof Error ? e.message : "Error") });
  const llancaTasca = (tipus: string, params: Record<string, unknown> = {}, confirma?: string) => {
    if (confirma) setPerConfirmar({ tipus, params, text: confirma });
    else executa(tipus, params);
  };

  if (!carregantPerms && !potEditar) {
    return (
      <PaginaInstitucions titol="Configuració d'Institucions">
        <NoPermission>No tens permís per gestionar la configuració d&apos;Institucions (cal «institucions.configuracio»).</NoPermission>
      </PaginaInstitucions>
    );
  }

  const institucions = (cfg?.institucions ?? []).filter((i) => (filtreTipus === "actives" ? i.actiu : filtreTipus === "totes" ? true : i.tipus === filtreTipus));

  return (
    <PaginaInstitucions ample titol="Configuració d'Institucions" descripcio="Sincronització de fonts, anàlisi massiva amb IA, embeddings i índex de cerca, límits diaris i institucions seguides. Totes les accions queden auditades.">
      {error && <ErrorState title="No s'ha pogut carregar la configuració" message={(error as Error).message} onRetry={() => qc.invalidateQueries({ queryKey: ["institucions-configuracio"] })} />}
      <div aria-live="polite">
        {enCurs && <BarraTasca t={enCurs} label={cfg?.tipusTasca[enCurs.tipus]?.label ?? enCurs.tipus} cancelant={cancel.isPending} onCancel={() => cancel.mutate(enCurs.id)} />}
      </div>

      <section aria-label="Accions" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
        {ACCIONS.map((a) => {
          const info = cfg?.tipusTasca[a.tipus];
          const principal = "principal" in a && a.principal;
          return (
            <div key={a.tipus} className={`flex flex-col rounded-card border bg-surface shadow-card px-14 py-14 min-w-0 ${principal ? "border-brand/30" : "border-border"}`}>
              <div className="flex items-center gap-8">
                <span className={`w-[30px] h-[30px] rounded-small flex items-center justify-center shrink-0 ${a.tipus === "ANALISI_IA" ? "bg-violet-50 text-violet-700" : principal ? "bg-brand-light text-brand" : "bg-slate-100 text-slate-600"}`} aria-hidden>
                  <a.icon size={15} />
                </span>
                <p className="text-[13px] font-semibold text-text-primary leading-snug">{info?.label ?? a.tipus}</p>
              </div>
              <p className="text-[12px] text-text-secondary mt-8 leading-relaxed flex-1">{info?.descripcio}</p>
              {a.tipus === "ANALISI_IA" && (
                <div className="flex flex-wrap items-center gap-10 mt-10 text-[12px] text-text-secondary">
                  <label className="inline-flex items-center gap-6">Màx. actes <input type="number" value={maxActes} min={1} max={2000} onChange={(e) => setMaxActes(Number(e.target.value))} className={`${fieldCls} !w-[72px] h-[30px] tabular-nums`} /></label>
                  <label className="inline-flex items-center gap-5 cursor-pointer"><input type="checkbox" className="w-[14px] h-[14px] accent-[#0f4c81]" checked={refer} onChange={(e) => setRefer(e.target.checked)} /> Refés les ja analitzades</label>
                </div>
              )}
              <ActionButton
                size="sm"
                variant={principal ? "primary" : "secondary"}
                className="mt-12 w-full !h-[32px]"
                disabled={!!enCurs || llanca.isPending}
                title={enCurs ? "Ja hi ha una tasca en curs" : undefined}
                onClick={() => llancaTasca(a.tipus, a.tipus === "ANALISI_IA" ? { maxActes, refer } : {}, "confirma" in a ? a.confirma : undefined)}
              >
                <a.icon size={12} aria-hidden /> {info?.label ?? a.tipus}
              </ActionButton>
            </div>
          );
        })}
      </section>

      {cfg && (
        <section aria-label="Ús i límits" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <StatTile label="IA avui" icon={<Sparkles size={13} />} value={cfg.us.ia.toLocaleString("ca-ES")} unit={`/ ${cfg.config.limitIaDiari.toLocaleString("ca-ES")}`} detail={`${cfg.pendents.actesPerAnalitzar} actes i ${cfg.pendents.alertesSenseRedaccio} alertes pendents`}>
            <CapMeter cap={{ key: "ia", label: "Crides", periode: "avui", usat: cfg.us.ia, max: Math.max(1, cfg.config.limitIaDiari) }} />
          </StatTile>
          <StatTile label="Embeddings avui" icon={<Binary size={13} />} value={cfg.us.embeddings.toLocaleString("ca-ES")} unit={`/ ${cfg.config.limitEmbeddingsDiari.toLocaleString("ca-ES")}`} detail={`${cfg.index.embeddingsDesats.toLocaleString("ca-ES")} vectors desats`}>
            <CapMeter cap={{ key: "emb", label: "Fragments", periode: "avui", usat: cfg.us.embeddings, max: Math.max(1, cfg.config.limitEmbeddingsDiari) }} />
          </StatTile>
          <StatTile
            label="Índex de cerca"
            icon={<ListRestart size={13} />}
            value={cfg.index.disponible ? (cfg.index.documents ?? 0).toLocaleString("ca-ES") : "—"}
            unit={cfg.index.disponible ? "documents" : undefined}
            detail={cfg.index.disponible ? (cfg.index.vectors ? "Meilisearch amb vectors (híbrida)" : "Meilisearch només text") : "Meilisearch no disponible (recurs a Postgres)"}
            tone={cfg.index.disponible ? "default" : "warning"}
          />
          <StatTile label="Actes sense text" icon={<History size={13} />} value={cfg.pendents.actesSenseText.toLocaleString("ca-ES")} detail="S'extreuen per lots a cada sincronització" />
        </section>
      )}

      <SectionCard
        padded={false}
        title="Institucions i salut de les fonts"
        description="Activa les institucions que vols seguir; cada xip és l'estat d'una font (passa-hi el ratolí per veure'n el detall)."
        actions={
          <FilterSelect label="Filtra les institucions" value={filtreTipus} onChange={setFiltreTipus} active={filtreTipus !== "actives"}>
            <option value="actives">Actives</option>
            <option value="totes">Totes</option>
            {Object.entries(LABEL_TIPUS_INSTITUCIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </FilterSelect>
        }
      >
        {isLoading || !cfg ? (
          <div className="p-12"><SkeletonRows rows={4} avatar={false} className="!border-0" /></div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary bg-background/60 border-b border-border">
                  <th scope="col" className="text-left px-14 py-8 font-semibold">Activa</th>
                  <th scope="col" className="text-left px-8 py-8 font-semibold">Institució</th>
                  {cfg.datasets.map((d) => <th scope="col" key={d.id} className="px-4 py-8 font-semibold text-[10px] normal-case tracking-normal" title={`${d.label} (${d.font})`}>{d.id.slice(0, 4)}</th>)}
                  <th scope="col" className="text-right px-8 py-8 font-semibold">Registres</th>
                  <th scope="col" className="px-14 py-8"><span className="sr-only">Accions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {institucions.map((i) => {
                  const fonts = fontsPerInst.get(i.id);
                  const total = (i._count.licitacions ?? 0) + (i._count.subvencions ?? 0) + (i._count.convenis ?? 0) + (i._count.actes ?? 0);
                  return (
                    <tr key={i.id} className="hover:bg-background/60">
                      <td className="px-14 py-8"><input type="checkbox" aria-label={`Segueix ${i.nom}`} className="w-[15px] h-[15px] accent-[#0f4c81]" checked={i.actiu} onChange={(e) => desa.mutate({ actives: { [i.slug]: e.target.checked } })} /></td>
                      <td className="px-8 py-8 whitespace-nowrap"><Link href={`/institucions/diputacions/${i.slug}/resum`} className="font-medium text-text-primary hover:text-brand">{i.nom}</Link><span className="text-text-tertiary"> · {i.codiEns}</span></td>
                      {cfg.datasets.map((d) => <td key={d.id} className="px-4 py-8 text-center"><ChipFont f={fonts?.get(d.id)} info={d} /></td>)}
                      <td className="px-8 py-8 text-right tabular-nums">{total.toLocaleString("ca-ES")}</td>
                      <td className="px-14 py-8 text-right whitespace-nowrap">
                        <IconButton label={`Sincronitza ${i.nom}`} disabled={!!enCurs} onClick={() => llancaTasca("SYNC", { slugs: [i.slug] })}><RefreshCw size={13} /></IconButton>
                        <IconButton label={`Càrrega completa de ${i.nom}`} disabled={!!enCurs} onClick={() => llancaTasca("SYNC_COMPLET", { slugs: [i.slug] }, `Càrrega completa de ${i.nom}?`)}><DatabaseZap size={13} /></IconButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="flex flex-wrap items-center gap-x-10 gap-y-4 text-[11px] text-text-secondary px-14 py-10 border-t border-border">
              <span className="inline-flex items-center gap-4"><CheckCircle2 size={11} className="text-emerald-700" aria-hidden /> correcta</span>
              <span className="inline-flex items-center gap-4"><AlertTriangle size={11} className="text-red-700" aria-hidden /> error</span>
              <span className="inline-flex items-center gap-4"><CircleSlash size={11} aria-hidden /> sense font o mai sincronitzada</span>
              <span className="text-text-tertiary">Columnes: {cfg.datasets.map((d) => `${d.id.slice(0, 4)} = ${d.label}`).join(" · ")}.</span>
            </p>
          </div>
        )}
      </SectionCard>

      {cfg && <FormIA cfg={cfg} />}

      {!!cfg?.ultimsErrors.length && (
        <SectionCard title="Darrers errors de sincronització" icon={<TriangleAlert size={15} />} tone="danger" padded={false}>
          <ul className="divide-y divide-border">
            {cfg.ultimsErrors.map((e) => (
              <li key={e.id} className="px-16 sm:px-20 py-10 text-[12px]">
                <p className="text-[11px] text-text-secondary">{data(e.startedAt)} · <span className="font-medium text-text-primary">{e.diputacio?.nom}</span> · {e.dataset}</p>
                <p className="text-red-800 mt-2 break-words">{e.error}</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <SectionCard title="Historial de tasques" icon={<History size={15} />} padded={false}>
        {(tasques?.recents ?? []).length === 0 ? (
          <p className="px-16 sm:px-20 py-14 text-[12px] text-text-secondary">Encara no s&apos;ha executat cap tasca.</p>
        ) : (
          <ul className="divide-y divide-border">
            {(tasques?.recents ?? []).map((t) => (
              <li key={t.id}>
                <details className="group">
                  <summary className="flex flex-wrap items-center gap-x-10 gap-y-4 px-16 sm:px-20 py-10 text-[12px] cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-background/60">
                    <StatusBadge size="xs" tone={LABEL_ESTAT[t.estat]?.tone ?? "neutral"} dot={t.estat === "EN_CURS"}>{LABEL_ESTAT[t.estat]?.label ?? t.estat}</StatusBadge>
                    <span className="font-medium text-text-primary">{cfg?.tipusTasca[t.tipus]?.label ?? t.tipus}</span>
                    <span className="flex-1 min-w-[120px] text-text-secondary truncate">{t.missatge}</span>
                    <span className="text-text-tertiary tabular-nums">{haFa(t.startedAt)}</span>
                  </summary>
                  <pre className="mx-16 sm:mx-20 mb-12 rounded-small bg-background border border-border p-10 text-[11px] text-text-secondary whitespace-pre-wrap max-h-[240px] overflow-auto">{JSON.stringify({ resultat: t.resultat, avisos: t.log }, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <ConfirmDialog
        open={!!perConfirmar}
        onClose={() => setPerConfirmar(null)}
        onConfirm={() => perConfirmar && executa(perConfirmar.tipus, perConfirmar.params)}
        title={perConfirmar ? cfg?.tipusTasca[perConfirmar.tipus]?.label ?? "Confirma la tasca" : ""}
        confirmLabel="Continua"
        tone="primary"
        loading={llanca.isPending}
      >
        {perConfirmar?.text.replace(/\s*Continuar\?$/, "")}
      </ConfirmDialog>
    </PaginaInstitucions>
  );
}
