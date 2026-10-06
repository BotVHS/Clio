"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  RefreshCw, DatabaseZap, Sparkles, Binary, ListRestart, ShieldAlert, Rocket, XCircle, CheckCircle2, AlertTriangle, Loader2, Settings2, CircleSlash,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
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

const LABEL_ESTAT: Record<string, { label: string; color: string }> = {
  EN_CURS: { label: "En curs", color: "#0F4C81" },
  OK: { label: "Correcta", color: "#15803D" },
  ERROR: { label: "Error", color: "#B91C1C" },
  CANCELLADA: { label: "Cancel·lada", color: "#4B5563" },
};

function BarraTasca({ t, onCancel }: { t: Tasca; onCancel: () => void }) {
  const pct = t.total ? Math.round((t.fet / t.total) * 100) : null;
  return (
    <Card className="!border-brand">
      <div className="flex items-center gap-8">
        <Loader2 size={16} className="animate-spin text-brand" />
        <p className="text-[14px] font-bold flex-1">{t.tipus} · {t.fase ?? "…"}</p>
        <span className="text-[12px] text-text-tertiary">iniciada {haFa(t.startedAt)}</span>
        <Button size="sm" variant="danger" onClick={onCancel}><XCircle size={12} /> Cancel·la</Button>
      </div>
      <div className="mt-10 h-[8px] rounded bg-slate-100 overflow-hidden">
        <div className={`h-full bg-brand ${pct === null ? "animate-pulse w-1/3" : ""}`} style={pct !== null ? { width: `${pct}%` } : undefined} />
      </div>
      <div className="flex items-center gap-8 mt-6 text-[12px] text-text-secondary">
        <span className="flex-1 truncate">{t.missatge}</span>
        {pct !== null && <span className="tabular-nums">{t.fet}/{t.total}</span>}
        {t.errors > 0 && <Badge label={`${t.errors} avisos`} size="sm" color="#B45309" />}
      </div>
      {!!t.log?.length && (
        <details className="mt-8">
          <summary className="text-[11px] text-text-tertiary cursor-pointer">Avisos</summary>
          <pre className="text-[10px] text-text-secondary whitespace-pre-wrap mt-4 max-h-[160px] overflow-auto">{t.log.join("\n")}</pre>
        </details>
      )}
    </Card>
  );
}

function ChipFont({ f, info }: { f?: FontEstat; info: { label: string } }) {
  if (!f) return <span title={`${info.label}: mai sincronitzada`} className="inline-flex items-center justify-center w-[18px] h-[18px] rounded bg-slate-100 text-text-tertiary"><CircleSlash size={10} /></span>;
  const error = f.errorsConsecutius > 0;
  const omes = !error && !!f.ultimError;
  const titol = `${info.label}\n${error ? `ERROR: ${f.ultimError}` : omes ? f.ultimError : `OK ${haFa(f.ultimOk)}`}\n${f.registres.toLocaleString("ca-ES")} registres${f.backfillComplet ? " · històric complet" : ""}`;
  return (
    <span title={titol} className={`inline-flex items-center justify-center w-[18px] h-[18px] rounded ${error ? "bg-red-100 text-red-700" : omes ? "bg-slate-100 text-text-tertiary" : "bg-green-100 text-green-700"}`}>
      {error ? <AlertTriangle size={10} /> : omes ? <CircleSlash size={10} /> : <CheckCircle2 size={10} />}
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
  const camp = "w-full h-[34px] rounded-card border border-border bg-surface px-10 text-[13px]";
  return (
    <Card>
      <p className="text-[14px] font-bold flex items-center gap-6"><Settings2 size={14} /> IA, límits i regles</p>
      <div className="grid sm:grid-cols-2 gap-12 mt-12 text-[12px]">
        <label className="space-y-4 sm:col-span-2">
          <span className="text-text-secondary">Proveïdor d&apos;IA per a l&apos;anàlisi massiva</span>
          <select className={camp} value={f.iaProveidor} onChange={(e) => setF({ ...f, iaProveidor: e.target.value })}>
            <option value="AUTO">Automàtic (RunPod si hi és; si no, el primer disponible)</option>
            {cfg.ia.opcions.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.disponible}>{o.label} — {o.model}{o.disponible ? "" : ` (no disponible: ${o.motiu})`}</option>
            ))}
          </select>
          <span className="text-[11px] text-text-tertiary">
            Efectiu ara: {cfg.ia.efectiu ? `${cfg.ia.efectiu.id} · ${cfg.ia.efectiu.model}${cfg.ia.efectiu.substitut ? " (substitut)" : ""}` : "cap proveïdor configurat"} · Embeddings: {cfg.ia.embeddings.provider} · {cfg.ia.embeddings.model}
          </span>
        </label>
        <label className="space-y-4"><span className="text-text-secondary">Límit diari de crides d&apos;IA</span><input type="number" className={camp} value={f.limitIaDiari} onChange={(e) => setF({ ...f, limitIaDiari: Number(e.target.value) })} /></label>
        <label className="space-y-4"><span className="text-text-secondary">Límit diari d&apos;embeddings</span><input type="number" className={camp} value={f.limitEmbeddingsDiari} onChange={(e) => setF({ ...f, limitEmbeddingsDiari: Number(e.target.value) })} /></label>
        <label className="space-y-4"><span className="text-text-secondary">Llindar contracte menor (serveis/subministraments, € sense IVA)</span><input type="number" className={camp} value={f.llindarMenor} onChange={(e) => setF({ ...f, llindarMenor: Number(e.target.value) })} /></label>
        <label className="space-y-4"><span className="text-text-secondary">Llindar contracte menor d&apos;obres</span><input type="number" className={camp} value={f.llindarMenorObres} onChange={(e) => setF({ ...f, llindarMenorObres: Number(e.target.value) })} /></label>
        <label className="flex items-center gap-6 sm:col-span-2"><input type="checkbox" checked={f.autoAnalisi} onChange={(e) => setF({ ...f, autoAnalisi: e.target.checked })} /> Analitza automàticament amb IA les actes noves després del sync nocturn (dins el límit diari)</label>
        <label className="space-y-4 sm:col-span-2">
          <span className="text-text-secondary">Categories de despesa temàtica (una per línia: «Nom: paraula, paraula…»; sigles curtes en majúscules = coincidència exacta)</span>
          <textarea className="w-full min-h-[150px] rounded-card border border-border bg-surface p-10 text-[12px] font-mono" value={cats} onChange={(e) => setCats(e.target.value)} />
        </label>
      </div>
      <div className="mt-12"><Button onClick={guarda} loading={desa.isPending}>Desa la configuració</Button></div>
    </Card>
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

  const llancaTasca = (tipus: string, params: Record<string, unknown> = {}, confirma?: string) => {
    if (confirma && !window.confirm(confirma)) return;
    llanca.mutate({ tipus, params }, { onSuccess: () => toast.success("Tasca iniciada"), onError: (e) => toast.error(e instanceof Error ? e.message : "Error") });
  };

  if (!carregantPerms && !potEditar) {
    return (
      <PaginaInstitucions titol="Configuració d'Institucions">
        <Card>No tens permís per gestionar la configuració d&apos;Institucions (cal «institucions.configuracio»).</Card>
      </PaginaInstitucions>
    );
  }

  const institucions = (cfg?.institucions ?? []).filter((i) => (filtreTipus === "actives" ? i.actiu : filtreTipus === "totes" ? true : i.tipus === filtreTipus));

  return (
    <PaginaInstitucions ample titol="Configuració d'Institucions" descripcio="Sincronització de fonts, anàlisi massiva amb IA, embeddings i índex de cerca, límits diaris i institucions seguides. Totes les accions queden auditades.">
      {error && <Card className="text-red-700 text-[12px]">{(error as Error).message}</Card>}
      {enCurs && <BarraTasca t={enCurs} onCancel={() => cancel.mutate(enCurs.id)} />}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
        {ACCIONS.map((a) => {
          const info = cfg?.tipusTasca[a.tipus];
          return (
            <Card key={a.tipus} className={"principal" in a && a.principal ? "!border-brand/40" : ""}>
              <p className="text-[13px] font-bold flex items-center gap-6"><a.icon size={14} /> {info?.label ?? a.tipus}</p>
              <p className="text-[11px] text-text-tertiary mt-4 min-h-[30px]">{info?.descripcio}</p>
              {a.tipus === "ANALISI_IA" && (
                <div className="flex items-center gap-6 mt-6 text-[11px]">
                  <label>Màx. actes <input type="number" value={maxActes} min={1} max={2000} onChange={(e) => setMaxActes(Number(e.target.value))} className="w-[64px] h-[26px] rounded border border-border px-4 bg-surface" /></label>
                  <label className="flex items-center gap-4"><input type="checkbox" checked={refer} onChange={(e) => setRefer(e.target.checked)} /> refer</label>
                </div>
              )}
              <Button
                size="sm"
                variant={"principal" in a && a.principal ? "primary" : "secondary"}
                className="mt-10 w-full"
                disabled={!!enCurs || llanca.isPending}
                onClick={() => llancaTasca(a.tipus, a.tipus === "ANALISI_IA" ? { maxActes, refer } : {}, "confirma" in a ? a.confirma : undefined)}
              >
                {info?.label ?? a.tipus}
              </Button>
            </Card>
          );
        })}
      </div>

      {cfg && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <Card><p className="text-[11px] text-text-tertiary">IA avui</p><p className="text-[20px] font-bold tabular-nums">{cfg.us.ia} <span className="text-[12px] text-text-tertiary">/ {cfg.config.limitIaDiari}</span></p><p className="text-[11px] text-text-tertiary">{cfg.pendents.actesPerAnalitzar} actes i {cfg.pendents.alertesSenseRedaccio} alertes pendents</p></Card>
          <Card><p className="text-[11px] text-text-tertiary">Embeddings avui</p><p className="text-[20px] font-bold tabular-nums">{cfg.us.embeddings.toLocaleString("ca-ES")} <span className="text-[12px] text-text-tertiary">/ {cfg.config.limitEmbeddingsDiari.toLocaleString("ca-ES")}</span></p><p className="text-[11px] text-text-tertiary">{cfg.index.embeddingsDesats.toLocaleString("ca-ES")} vectors desats</p></Card>
          <Card><p className="text-[11px] text-text-tertiary">Índex de cerca</p><p className="text-[20px] font-bold tabular-nums">{cfg.index.disponible ? (cfg.index.documents ?? 0).toLocaleString("ca-ES") : "—"}</p><p className="text-[11px] text-text-tertiary">{cfg.index.disponible ? (cfg.index.vectors ? "Meilisearch amb vectors (híbrida)" : "Meilisearch només text") : "Meilisearch no disponible (recurs a Postgres)"}</p></Card>
          <Card><p className="text-[11px] text-text-tertiary">Actes sense text</p><p className="text-[20px] font-bold tabular-nums">{cfg.pendents.actesSenseText}</p><p className="text-[11px] text-text-tertiary">S&apos;extreuen per lots a cada sincronització</p></Card>
        </div>
      )}

      <Card className="!p-0">
        <div className="flex items-center gap-8 p-12 border-b border-border flex-wrap">
          <p className="text-[14px] font-bold flex-1">Institucions i salut de les fonts</p>
          <select value={filtreTipus} onChange={(e) => setFiltreTipus(e.target.value)} className="h-[30px] rounded border border-border px-6 bg-surface text-[12px]">
            <option value="actives">Actives</option>
            <option value="totes">Totes</option>
            {Object.entries(LABEL_TIPUS_INSTITUCIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {isLoading || !cfg ? (
          <p className="p-12 text-[12px]">Carregant…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-text-tertiary border-b border-border">
                  <th className="text-left p-8">Activa</th>
                  <th className="text-left p-8">Institució</th>
                  {cfg.datasets.map((d) => <th key={d.id} className="p-4 font-normal text-[10px]" title={`${d.label} (${d.font})`}>{d.id.slice(0, 4)}</th>)}
                  <th className="text-right p-8">Registres</th>
                  <th className="p-8" />
                </tr>
              </thead>
              <tbody>
                {institucions.map((i) => {
                  const fonts = fontsPerInst.get(i.id);
                  const total = (i._count.licitacions ?? 0) + (i._count.subvencions ?? 0) + (i._count.convenis ?? 0) + (i._count.actes ?? 0);
                  return (
                    <tr key={i.id} className="border-b border-border last:border-0 hover:bg-slate-50">
                      <td className="p-8"><input type="checkbox" checked={i.actiu} onChange={(e) => desa.mutate({ actives: { [i.slug]: e.target.checked } })} /></td>
                      <td className="p-8"><Link href={`/institucions/diputacions/${i.slug}/resum`} className="hover:underline font-medium">{i.nom}</Link><span className="text-text-tertiary"> · {i.codiEns}</span></td>
                      {cfg.datasets.map((d) => <td key={d.id} className="p-4 text-center"><ChipFont f={fonts?.get(d.id)} info={d} /></td>)}
                      <td className="p-8 text-right tabular-nums">{total.toLocaleString("ca-ES")}</td>
                      <td className="p-8 text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" disabled={!!enCurs} onClick={() => llancaTasca("SYNC", { slugs: [i.slug] })}><RefreshCw size={11} /></Button>
                        <Button size="sm" variant="ghost" disabled={!!enCurs} title="Càrrega completa" onClick={() => llancaTasca("SYNC_COMPLET", { slugs: [i.slug] }, `Càrrega completa de ${i.nom}?`)}><DatabaseZap size={11} /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-[11px] text-text-tertiary p-12">
              Llegenda: <CheckCircle2 size={10} className="inline text-green-700" /> correcta · <AlertTriangle size={10} className="inline text-red-700" /> error (passa el ratolí per veure&apos;l) · <CircleSlash size={10} className="inline" /> sense font o mai sincronitzada. Columnes: {cfg.datasets.map((d) => `${d.id.slice(0, 4)} = ${d.label}`).join(" · ")}.
            </p>
          </div>
        )}
      </Card>

      {cfg && <FormIA cfg={cfg} />}

      {!!cfg?.ultimsErrors.length && (
        <Card>
          <p className="text-[14px] font-bold">Darrers errors de sincronització</p>
          <div className="mt-8 space-y-4">
            {cfg.ultimsErrors.map((e) => (
              <p key={e.id} className="text-[12px]"><span className="text-text-tertiary">{data(e.startedAt)} · {e.diputacio?.nom} · {e.dataset}:</span> {e.error}</p>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <p className="text-[14px] font-bold">Historial de tasques</p>
        <div className="mt-8 divide-y divide-border">
          {(tasques?.recents ?? []).map((t) => (
            <details key={t.id} className="py-6">
              <summary className="flex items-center gap-8 text-[12px] cursor-pointer">
                <Badge label={LABEL_ESTAT[t.estat]?.label ?? t.estat} size="sm" color={LABEL_ESTAT[t.estat]?.color} />
                <span className="font-medium">{cfg?.tipusTasca[t.tipus]?.label ?? t.tipus}</span>
                <span className="flex-1 text-text-tertiary truncate">{t.missatge}</span>
                <span className="text-text-tertiary">{haFa(t.startedAt)}</span>
              </summary>
              <pre className="text-[10px] text-text-secondary whitespace-pre-wrap mt-6 max-h-[240px] overflow-auto">{JSON.stringify({ resultat: t.resultat, avisos: t.log }, null, 2)}</pre>
            </details>
          ))}
        </div>
      </Card>
    </PaginaInstitucions>
  );
}
