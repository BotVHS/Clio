"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Landmark, Calendar, Hash, User, FileText, Tag, Target,
  Trash2, Sparkles, ChevronDown, ChevronUp, Search, Loader2, Flame,
  AlertTriangle, CircleAlert, CircleDot, Quote,
} from "lucide-react";
import { useMunicipiDecret, useDeleteMunicipiDecret } from "@/lib/hooks";
import type { AnalisiDecret, PreguntaAnalitzada } from "@/lib/municipi-analista";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { DecretTasques } from "@/components/municipi/DecretTasques";

interface EstructuraDecret {
  ajuntament: string | null;
  alcalde: string | null;
  numero: string | null;
  importEconomic: string | null;
  adjudicatari: string | null;
  basaLegal: string | null;
}

const OPORTUNITAT_CFG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  ALTA: { label: "Oportunitat alta", color: "text-red-700 bg-red-50 border-red-200", icon: Flame },
  MITJANA: { label: "Oportunitat mitjana", color: "text-amber-700 bg-amber-50 border-amber-200", icon: CircleAlert },
  BAIXA: { label: "Oportunitat baixa", color: "text-text-tertiary bg-background border-border", icon: CircleDot },
};

export default function MunicipiDecretPage() {
  const { can } = useMunicipi();
  if (!can("decrets")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els decrets d&apos;aquest municipi.</p>;
  }
  return <DecretDetall />;
}

function DecretDetall() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { slug, basePath, can } = useMunicipi();
  const { data: decret, isLoading } = useMunicipiDecret(slug, id);
  const deleteDecret = useDeleteMunicipiDecret(slug);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  if (isLoading) {
    return (
      <div className="max-w-4xl space-y-16">
        <div className="h-8 w-32 bg-border rounded animate-pulse" />
        <div className="h-32 bg-surface border border-border rounded-card animate-pulse" />
        <div className="h-64 bg-surface border border-border rounded-card animate-pulse" />
      </div>
    );
  }

  if (!decret) {
    return (
      <div className="max-w-4xl py-40 text-center space-y-8 rounded-card border border-dashed border-border bg-surface">
        <p className="text-[15px] text-text-secondary">Decret no trobat</p>
        <Link href={`${basePath}/decrets`} className="text-brand text-[13px] underline">Tornar</Link>
      </div>
    );
  }

  // Camps JSON de Prisma: es tipen a l'ús
  const estructura = decret.estructura as unknown as EstructuraDecret | null;
  const isProcessed = !!decret.processedAt;
  const analisiInicial = decret.analisi as unknown as AnalisiDecret | null;

  async function handleDelete() {
    await deleteDecret.mutateAsync(id);
    router.push(`${basePath}/decrets`);
  }

  return (
    <div className="max-w-4xl space-y-20">
      <Link href={`${basePath}/decrets`} className="flex items-center gap-6 text-[13px] font-medium text-text-secondary hover:text-text-primary transition-colors w-fit">
        <ArrowLeft size={14} />
        Decrets d&apos;Alcaldia
      </Link>

      {/* ─── Hero header ──────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-20 sm:px-28 py-24 shadow-card-md">
        <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute -bottom-12 -left-12 w-[120px] h-[120px] rounded-full bg-white/5 pointer-events-none" />

        <div className="relative space-y-14">
          <div className="flex items-center gap-8 flex-wrap">
            <span className="flex items-center gap-5 text-[11px] font-bold px-10 py-[4px] rounded-pill bg-white/15 backdrop-blur-sm text-white border border-white/20">
              <Landmark size={11} />
              Decret d&apos;Alcaldia
            </span>
            {decret.numero && (
              <span className="text-[11px] text-white/80 font-mono bg-white/10 backdrop-blur-sm px-8 py-[3px] rounded border border-white/15">
                {decret.numero}
              </span>
            )}
            {isProcessed && (
              <span className="flex items-center gap-4 text-[10px] text-white/80 bg-white/10 backdrop-blur-sm border border-white/15 px-8 py-[3px] rounded-pill">
                <Sparkles size={10} />
                Estructurat
              </span>
            )}
          </div>

          <h1 className="text-[20px] sm:text-[22px] font-bold text-white leading-tight break-words">{decret.titol}</h1>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-20 gap-y-8 text-[12px] text-white/80">
            {decret.ajuntament && <MetaRow icon={Landmark} label="Ajuntament">{decret.ajuntament}</MetaRow>}
            {decret.alcalde && <MetaRow icon={User} label="Alcalde/alcaldessa">{decret.alcalde}</MetaRow>}
            <MetaRow icon={Calendar} label="Data">
              {new Date(decret.data).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}
            </MetaRow>
            {estructura?.importEconomic && <MetaRow icon={Hash} label="Import">{estructura.importEconomic}</MetaRow>}
            {estructura?.adjudicatari && <MetaRow icon={User} label="Adjudicatari">{estructura.adjudicatari}</MetaRow>}
            {estructura?.basaLegal && <MetaRow icon={FileText} label="Base legal">{estructura.basaLegal}</MetaRow>}
            {decret.fitxerNom && <MetaRow icon={FileText} label="Fitxer">{decret.fitxerNom}</MetaRow>}
          </div>
        </div>
      </div>

      {/* Avís processament IA pendent */}
      {!isProcessed && decret.contingut && (
        <div className="flex items-start gap-12 bg-amber-50 border border-amber-200 rounded-card p-14">
          <div className="w-[26px] h-[26px] rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
            <Sparkles size={13} className="text-amber-600" />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-semibold text-amber-800 mb-2">Aquest decret encara no s&apos;ha processat amb IA</p>
            <p className="text-[12px] text-amber-700">
              Torna al llistat de Decrets d&apos;Alcaldia i executa &quot;Processar pendents&quot; per extreure&apos;n l&apos;estructura.
            </p>
          </div>
        </div>
      )}

      <DecretTasques decretId={decret.id} decretTitol={decret.titol} />

      {/* Resum */}
      {decret.resum && (
        <Card>
          <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
            <Sparkles size={11} className="text-slate-500" />
            Resum
          </p>
          <p className="text-[14px] text-text-primary leading-relaxed">{decret.resum}</p>
        </Card>
      )}

      {/* Temes i etiquetes */}
      {((decret.temesPrincipals?.length ?? 0) > 0 || (decret.tags?.length ?? 0) > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          {decret.temesPrincipals?.length > 0 && (
            <Card>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
                <Target size={11} className="text-slate-500" />
                Temes principals
              </p>
              <div className="flex flex-wrap gap-6">
                {decret.temesPrincipals.map((t) => <Badge key={t} label={t} size="sm" />)}
              </div>
            </Card>
          )}
          {decret.tags?.length > 0 && (
            <Card>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
                <Tag size={11} className="text-slate-500" />
                Etiquetes
              </p>
              <div className="flex flex-wrap gap-6">
                {decret.tags.map((t) => (
                  <span key={t} className="px-8 py-[3px] rounded-pill text-[11px] border border-border text-text-secondary bg-background">{t}</span>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ─── Analista del partit ─────────────────────────────────────────────── */}
      {(can("decrets.analisi", "EDIT") || analisiInicial) && (
        <AnalistaSection decretId={id} isProcessed={isProcessed} initialAnalisi={analisiInicial} />
      )}

      {/* ─── Text complet (col·lapsable) ────────────────────────────────────── */}
      {decret.contingut && (
        <div className="space-y-8">
          <button
            onClick={() => setShowRaw((v) => !v)}
            className="w-full flex items-center justify-between gap-8 px-14 py-10 rounded-card border border-border bg-surface hover:bg-background text-[12px] font-medium text-text-secondary hover:text-text-primary transition-all"
          >
            <span className="flex items-center gap-8">
              <FileText size={12} />
              Text del decret
            </span>
            {showRaw ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {showRaw && (
            <Card>
              <div className="text-[12px] text-text-primary leading-relaxed whitespace-pre-wrap font-mono max-h-[500px] overflow-y-auto">
                {decret.contingut}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ─── Actions ───────────────────────────────────────────────────────── */}
      {can("decrets.eliminar", "EDIT") && (
      <div className="flex items-center gap-10 pt-8 border-t border-border">
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-6 px-12 py-8 rounded-card border border-red-200 text-red-500 text-[12px] font-medium hover:bg-red-50 transition-colors"
          >
            <Trash2 size={12} />
            Eliminar
          </button>
        ) : (
          <div className="flex items-center gap-8">
            <p className="text-[12px] text-text-secondary">Segur?</p>
            <button onClick={handleDelete} disabled={deleteDecret.isPending}
              className="px-10 py-6 rounded-card bg-red-500 text-white text-[12px] font-medium hover:bg-red-600 disabled:opacity-50">
              Sí, eliminar
            </button>
            <button onClick={() => setConfirmDelete(false)} className="px-10 py-6 text-[12px] text-text-secondary hover:text-text-primary">
              Cancel·lar
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

// ─── Subcomponents ─────────────────────────────────────────────────────────────

function MetaRow({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-8">
      <Icon size={12} className="text-white/60 mt-[3px] flex-shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider font-semibold text-white/60 mb-1">{label}</p>
        <p className="text-[12px] text-white/90 leading-snug">{children}</p>
      </div>
    </div>
  );
}

interface AnalisiProgress {
  step?: string;
  msg?: string;
  done?: number;
  total?: number;
  currentPregunta?: string;
  status?: string;
}

function AnalistaSection({
  decretId,
  isProcessed,
  initialAnalisi,
}: {
  decretId: string;
  isProcessed: boolean;
  initialAnalisi: AnalisiDecret | null;
}) {
  const { slug, apiBase, can, clioUser } = useMunicipi();
  const { success: toastSuccess, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<AnalisiProgress | null>(null);
  const [analisi, setAnalisi] = useState<AnalisiDecret | null>(initialAnalisi);

  async function handleAnalitzar() {
    setRunning(true);
    setProgress(null);
    try {
      const res = await fetch(`${apiBase}/decrets/${decretId}/analitzar`, { method: "POST" });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "step") setProgress({ step: msg.step, msg: msg.msg });
            else if (msg.type === "questions") setProgress({ step: "analysing", total: msg.total, done: 0 });
            else if (msg.type === "progress") setProgress({ step: "analysing", done: msg.done, total: msg.total, currentPregunta: msg.currentPregunta, status: msg.status });
            else if (msg.type === "done") {
              setAnalisi(msg.analisi);
              setProgress(null);
              toastSuccess("Anàlisi completada");
              queryClient.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] });
              queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] });
            } else if (msg.type === "error") {
              throw new Error(msg.error);
            }
          } catch (e) {
            if (e instanceof SyntaxError) continue; // línia parcial
            throw e;
          }
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error executant l'anàlisi");
    } finally {
      setRunning(false);
    }
  }

  const oportunitatCfg = analisi ? OPORTUNITAT_CFG[analisi.oportunitatGlobal] : null;
  const OportunitatIcon = oportunitatCfg?.icon;

  return (
    <div className="space-y-14">
      <div className="flex items-center gap-10">
        <div className="w-[26px] h-[26px] rounded-card bg-red-100 text-red-700 flex items-center justify-center">
          <Search size={12} />
        </div>
        <h2 className="text-[14px] font-bold text-text-primary">Analista del partit</h2>
        <div className="flex-1 h-[1px] bg-border" />
        {!running && can("decrets.analisi", "EDIT") && clioUser && (
          <Button size="sm" variant={analisi ? "secondary" : "primary"} onClick={handleAnalitzar} disabled={!isProcessed}>
            <Search size={12} />
            {analisi ? "Reanalitzar" : "Analitzar amb IA"}
          </Button>
        )}
      </div>

      {!isProcessed && !analisi && (
        <p className="text-[12px] text-text-tertiary">Processa el decret amb IA abans de poder-lo analitzar.</p>
      )}

      {/* Progrés en directe */}
      {running && (
        <Card className="space-y-10">
          <div className="flex items-center gap-8 text-[12px] text-text-secondary">
            <Loader2 size={13} className="animate-spin text-red-500" />
            {progress?.step === "questions" && "Generant preguntes d'investigació..."}
            {progress?.step === "synthesis" && "Sintetitzant veredicte global..."}
            {progress?.step === "analysing" && progress?.total !== undefined && (
              <span>Analitzant pregunta {Math.min((progress.done ?? 0) + 1, progress.total)} de {progress.total}...</span>
            )}
            {!progress?.step && "Preparant anàlisi..."}
          </div>
          {progress?.currentPregunta && (
            <p className="text-[11px] text-text-tertiary italic truncate">&quot;{progress.currentPregunta}&quot;</p>
          )}
          {progress?.total !== undefined && (
            <div className="w-full h-[5px] bg-border rounded-full overflow-hidden">
              <div className="h-full bg-red-500 transition-all duration-300" style={{ width: `${Math.round(((progress.done ?? 0) / progress.total) * 100)}%` }} />
            </div>
          )}
        </Card>
      )}

      {/* Resultat */}
      {analisi && !running && (
        <div className="space-y-14">
          {/* Veredicte global */}
          <div className={`rounded-card border p-16 space-y-8 ${oportunitatCfg?.color ?? ""}`}>
            <div className="flex items-center gap-8">
              {OportunitatIcon && <OportunitatIcon size={16} />}
              <span className="text-[13px] font-bold">{oportunitatCfg?.label}</span>
            </div>
            {analisi.titularSuggerit && (
              <p className="text-[15px] font-semibold leading-snug">&quot;{analisi.titularSuggerit}&quot;</p>
            )}
            <p className="text-[13px] leading-relaxed opacity-90">{analisi.resumExecutiu}</p>
          </div>

          {/* Preguntes */}
          <div className="space-y-10">
            {analisi.preguntes.map((p, i) => <PreguntaCard key={i} pregunta={p} />)}
          </div>
        </div>
      )}
    </div>
  );
}

function PreguntaCard({ pregunta }: { pregunta: PreguntaAnalitzada }) {
  const { clioUser } = useMunicipi();
  const [expanded, setExpanded] = useState(false);
  const cfg = OPORTUNITAT_CFG[pregunta.oportunitat] ?? OPORTUNITAT_CFG.BAIXA;
  const Icon = cfg.icon;

  return (
    <Card className="space-y-10">
      <button onClick={() => setExpanded((v) => !v)} className="w-full flex items-start justify-between gap-12 text-left">
        <div className="flex items-start gap-10 flex-1 min-w-0">
          <div className={`w-[24px] h-[24px] rounded-full flex items-center justify-center flex-shrink-0 border ${cfg.color}`}>
            <Icon size={11} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-text-primary leading-snug">{pregunta.pregunta}</p>
            <span className={`inline-flex items-center gap-4 text-[10px] font-semibold mt-4 px-6 py-[2px] rounded-pill border ${cfg.color}`}>
              {cfg.label}
            </span>
          </div>
        </div>
        {expanded ? <ChevronUp size={14} className="text-text-tertiary flex-shrink-0 mt-2" /> : <ChevronDown size={14} className="text-text-tertiary flex-shrink-0 mt-2" />}
      </button>

      {expanded && (
        <div className="pt-10 border-t border-border space-y-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-4 flex items-center gap-6">
              <AlertTriangle size={10} className="text-red-500" />
              Angle d&apos;atac
            </p>
            <p className="text-[13px] text-text-primary leading-relaxed">{pregunta.angleAtac}</p>
          </div>

          {pregunta.connexioPropia && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-4">Connexió amb la nostra posició</p>
              <p className="text-[13px] text-text-secondary leading-relaxed">{pregunta.connexioPropia}</p>
            </div>
          )}

          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-4 flex items-center gap-6">
              <Quote size={10} className="text-slate-500" />
              El nostre corpus
            </p>
            {pregunta.respostaPartit ? (
              <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-wrap">{pregunta.respostaPartit}</p>
            ) : (
              <p className="text-[12px] text-text-tertiary italic">Només visible per als usuaris amb accés al corpus de Clio.</p>
            )}
          </div>

          {pregunta.cites.length > 0 && (
            <div className="flex flex-wrap gap-6">
              {pregunta.cites.map((c) =>
                // Els comptes exclusius de municipi no tenen accés a les fitxes de Clio
                clioUser ? (
                  <Link
                    key={c.id}
                    href={c.docType === "proposta_resolucio" ? `/propostes-resolucio/${c.id}` : `/intervencio/${c.id}`}
                    className="text-[11px] px-8 py-[3px] rounded-pill border border-border text-text-tertiary hover:text-slate-700 hover:border-slate-300 transition-colors"
                  >
                    {c.titol || c.politic || "Document"}
                  </Link>
                ) : (
                  <span key={c.id} className="text-[11px] px-8 py-[3px] rounded-pill border border-border text-text-tertiary">
                    {c.titol || c.politic || "Document"}
                  </span>
                )
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
