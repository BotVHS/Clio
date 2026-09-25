"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, FileCheck, Clock, CheckCircle, XCircle, FileText, Tag,
  Trash2, Brain, Building2, User, Calendar, Hash, Sparkles, Scroll,
  Target, ChevronDown, ChevronUp, Layers, ChevronRight,
} from "lucide-react";
import Link from "next/link";
import { usePropostaResolucio, useDeletePropostaResolucio } from "@/lib/hooks";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { RelatedFilesCard } from "@/components/drive/RelatedFilesCard";
import type { PropostaEstructura, SubProposta } from "@/lib/propostes-grups";
import type { PropostaGrup } from "@/lib/types";

const ESTAT_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  PRESENTADA: { label: "Presentada", icon: Clock,       color: "text-amber-600 bg-amber-50 border-amber-200" },
  APROVADA:   { label: "Aprovada",   icon: CheckCircle, color: "text-green-600 bg-green-50 border-green-200" },
  REBUTJADA:  { label: "Rebutjada",  icon: XCircle,     color: "text-red-600 bg-red-50 border-red-200" },
  PENDENT:    { label: "Pendent",    icon: FileCheck,   color: "text-blue-600 bg-blue-50 border-blue-200" },
};

export default function PropostaResolucioPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { data: pr, isLoading } = usePropostaResolucio(id);
  const deletePR = useDeletePropostaResolucio();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto px-16 py-24 space-y-16">
        <div className="h-8 w-32 bg-border rounded animate-pulse" />
        <div className="h-32 bg-surface border border-border rounded-card animate-pulse" />
        <div className="h-64 bg-surface border border-border rounded-card animate-pulse" />
      </div>
    );
  }

  if (!pr) {
    return (
      <div className="max-w-3xl mx-auto px-16 py-24 text-center space-y-8">
        <p className="text-[15px] text-text-secondary">Proposta no trobada</p>
        <Link href="/intervencions?view=propostes" className="text-brand text-[13px] underline">Tornar</Link>
      </div>
    );
  }

  const estatCfg = ESTAT_CONFIG[pr.estat] || ESTAT_CONFIG.PRESENTADA;
  const EstatIcon = estatCfg.icon;
  const estructura = (pr.estructura as unknown as PropostaEstructura | null) ?? null;
  const grup = pr.grup as PropostaGrup | null;
  const isProcessed = !!estructura && !!pr.processedAt;
  // Compatibilitat amb propostes processades amb el format antic (subpropostes[] niuades),
  // encara no reprocessades amb el nou model de propostes independents.
  const legacySubpropostes = (estructura as unknown as { subpropostes?: SubProposta[] } | null)?.subpropostes;
  const isLegacy = Array.isArray(legacySubpropostes) && legacySubpropostes.length > 0;

  async function handleDelete() {
    await deletePR.mutateAsync(id);
    router.push("/intervencions?view=propostes");
  }

  return (
    <div className="max-w-4xl mx-auto px-16 py-24 space-y-20">
      {/* Back */}
      <Link href="/intervencions?view=propostes" className="flex items-center gap-6 text-[13px] text-text-tertiary hover:text-text-primary transition-colors w-fit">
        <ArrowLeft size={14} />
        Propostes de Resolució
      </Link>

      {/* ─── Hero header ──────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-violet-600 via-violet-700 to-purple-800 px-28 py-24 shadow-card-md">
        <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute -bottom-12 -left-12 w-[120px] h-[120px] rounded-full bg-white/5 pointer-events-none" />

        <div className="relative space-y-14">
          <div className="flex items-center gap-8 flex-wrap">
            <span className="flex items-center gap-5 text-[11px] font-bold px-10 py-[4px] rounded-pill bg-white/15 backdrop-blur-sm text-white border border-white/20">
              <FileCheck size={11} />
              Proposta de Resolució
            </span>
            <span className={`flex items-center gap-5 text-[11px] font-semibold px-10 py-[4px] rounded-pill border ${estatCfg.color}`}>
              <EstatIcon size={11} />
              {estatCfg.label}
            </span>
            {pr.numero && (
              <span className="text-[11px] text-white/80 font-mono bg-white/10 backdrop-blur-sm px-8 py-[3px] rounded border border-white/15">
                {pr.numero}
              </span>
            )}
            {grup && grup.total > 1 && (
              <span className="flex items-center gap-4 text-[10px] font-semibold text-white/85 bg-white/10 backdrop-blur-sm border border-white/15 px-8 py-[3px] rounded-pill">
                <Layers size={10} />
                Proposta {pr.grupOrdre ?? "?"} de {grup.total}
              </span>
            )}
            {isProcessed && (
              <span className="flex items-center gap-4 text-[10px] text-white/80 bg-white/10 backdrop-blur-sm border border-white/15 px-8 py-[3px] rounded-pill">
                <Sparkles size={10} />
                Estructurada
              </span>
            )}
          </div>

          <h1 className="text-[22px] font-bold text-white leading-tight">{pr.titol}</h1>

          {/* Metadata grid */}
          {estructura && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-20 gap-y-8 text-[12px] text-white/80">
              {estructura.presentador && (
                <MetaRow icon={User} label="Presentat per">
                  {estructura.presentador}{estructura.carrec && <span className="text-white/60"> — {estructura.carrec}</span>}
                </MetaRow>
              )}
              {estructura.comissio && (
                <MetaRow icon={Building2} label="Comissió">{estructura.comissio}</MetaRow>
              )}
              <MetaRow icon={Calendar} label="Data">
                {new Date(pr.data).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}
              </MetaRow>
              {estructura.articles && (
                <MetaRow icon={Scroll} label="Articles">Art. {estructura.articles}</MetaRow>
              )}
              {estructura.tramRelacionat && (
                <MetaRow icon={Hash} label="Tram">{estructura.tramRelacionat}</MetaRow>
              )}
              {pr.fitxerNom && (
                <MetaRow icon={FileText} label="Fitxer">{pr.fitxerNom}</MetaRow>
              )}
            </div>
          )}

          {!estructura && (
            <div className="flex items-center gap-16 text-[12px] text-white/70 flex-wrap">
              <span className="flex items-center gap-5">
                <Calendar size={11} />
                {new Date(pr.data).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}
              </span>
              {pr.fitxerNom && (
                <span className="flex items-center gap-5">
                  <FileText size={11} />
                  {pr.fitxerNom}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── Agrupació ──────────────────────────────────────────────────────── */}
      {grup && grup.total > 1 && (
        <GrupCard grup={grup} currentId={id} titolPrincipal={estructura?.titolPrincipal ?? grup.titol} />
      )}

      {/* Avís processament IA pendent */}
      {!isProcessed && pr.contingut && (
        <div className="flex items-start gap-12 bg-amber-50 border border-amber-200 rounded-card p-14">
          <div className="w-[26px] h-[26px] rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
            <Brain size={13} className="text-amber-600" />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-semibold text-amber-800 mb-2">Aquesta proposta encara no s&apos;ha processat amb IA</p>
            <p className="text-[12px] text-amber-700">
              Per veure-la estructurada (exposició de motius, acords numerats...) i, si el document en conté diverses, dividida en propostes, executa &quot;Processar amb IA&quot; al panell d&apos;administració.
            </p>
          </div>
        </div>
      )}

      {/* Resum */}
      {(estructura?.resum || pr.resum) && (
        <Card>
          <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
            <Sparkles size={11} className="text-violet-500" />
            Resum
          </p>
          <p className="text-[14px] text-text-primary leading-relaxed">{estructura?.resum || pr.resum}</p>
        </Card>
      )}

      {/* Temes i etiquetes */}
      {((pr.temesPrincipals && pr.temesPrincipals.length > 0) || (pr.tags && pr.tags.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
          {pr.temesPrincipals?.length > 0 && (
            <Card>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
                <Target size={11} className="text-violet-500" />
                Temes principals
              </p>
              <div className="flex flex-wrap gap-6">
                {pr.temesPrincipals.map((t) => <Badge key={t} label={t} size="sm" />)}
              </div>
            </Card>
          )}
          {pr.tags?.length > 0 && (
            <Card>
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
                <Tag size={11} className="text-violet-500" />
                Etiquetes
              </p>
              <div className="flex flex-wrap gap-6">
                {pr.tags.map((t) => (
                  <span key={t} className="px-8 py-[3px] rounded-pill text-[11px] border border-border text-text-secondary bg-background">{t}</span>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ─── Contingut de la proposta ───────────────────────────────────────── */}
      {isLegacy ? (
        <div className="space-y-14">
          {legacySubpropostes!.length > 1 && (
            <p className="text-[11px] text-text-tertiary italic">
              Aquest document conté {legacySubpropostes!.length} propostes en el format antic. Reprocessa&apos;l amb IA per dividir-lo en propostes independents.
            </p>
          )}
          {legacySubpropostes!.map((sp, i) => (
            <ContingutBlock
              key={i}
              titol={legacySubpropostes!.length > 1 ? (sp.titol || `Proposta ${i + 1}`) : null}
              exposicioMotius={sp.exposicioMotius}
              acords={sp.acords}
              destinatari={sp.destinatari}
            />
          ))}
        </div>
      ) : (
        estructura && ((estructura.exposicioMotius?.length ?? 0) > 0 || (estructura.acords?.length ?? 0) > 0) && (
          <ContingutBlock
            titol={null}
            exposicioMotius={estructura.exposicioMotius}
            acords={estructura.acords}
            destinatari={estructura.destinatari}
          />
        )
      )}

      {/* ─── Text complet (col·lapsable) ────────────────────────────────────── */}
      {pr.contingut && (
        <div className="space-y-8">
          <button
            onClick={() => setShowRaw((v) => !v)}
            className="w-full flex items-center justify-between gap-8 px-14 py-10 rounded-card border border-border bg-surface hover:bg-background text-[12px] font-medium text-text-secondary hover:text-text-primary transition-all"
          >
            <span className="flex items-center gap-8">
              <FileText size={12} />
              {isProcessed ? "Veure text original" + (grup && grup.total > 1 ? " del document" : " complet") : "Text del document"}
            </span>
            {showRaw ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {showRaw && (
            <Card>
              <div className="text-[12px] text-text-primary leading-relaxed whitespace-pre-wrap font-mono max-h-[500px] overflow-y-auto">
                {pr.contingut}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ─── Signatura ─────────────────────────────────────────────────────── */}
      {estructura?.signatari && (
        <div className="bg-violet-50/40 border border-violet-100 rounded-card p-16 text-center space-y-4">
          <p className="text-[12px] text-text-tertiary uppercase tracking-wider font-semibold">Signat per</p>
          <p className="text-[14px] font-semibold text-text-primary">{estructura.signatari}</p>
          {estructura.carrec && <p className="text-[12px] text-text-secondary">{estructura.carrec}</p>}
        </div>
      )}

      {/* ─── Arxius del Drive vinculats ────────────────────────────────────── */}
      <RelatedFilesCard entitatTipus="PROPOSTA_RESOLUCIO" entitatId={pr.id} />

      {/* ─── Actions ───────────────────────────────────────────────────────── */}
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
            <button onClick={handleDelete} disabled={deletePR.isPending}
              className="px-10 py-6 rounded-card bg-red-500 text-white text-[12px] font-medium hover:bg-red-600 disabled:opacity-50">
              Sí, eliminar
            </button>
            <button onClick={() => setConfirmDelete(false)} className="px-10 py-6 text-[12px] text-text-secondary hover:text-text-primary">
              Cancel·lar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Subcomponents ─────────────────────────────────────────────────────────────

function MetaRow({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-8">
      <Icon size={12} className="text-white/50 mt-[3px] flex-shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider font-semibold text-white/40 mb-1">{label}</p>
        <p className="text-[12px] text-white/90 leading-snug">{children}</p>
      </div>
    </div>
  );
}

/** Mostra el document/grup al qual pertany la proposta i els seus germans. */
function GrupCard({ grup, currentId, titolPrincipal }: { grup: PropostaGrup; currentId: string; titolPrincipal: string | null }) {
  return (
    <Card className="border-l-[3px] border-l-violet-400">
      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-4 flex items-center gap-6">
        <Layers size={11} className="text-violet-500" />
        Agrupat al document
      </p>
      {titolPrincipal && (
        <p className="text-[14px] font-semibold text-text-primary leading-snug mb-10">{titolPrincipal}</p>
      )}
      <p className="text-[11px] text-text-tertiary mb-8">
        Aquest document conté {grup.total} propostes. Aquesta n&apos;és una:
      </p>
      <div className="space-y-4">
        {grup.membres.map((m) => {
          const isCurrent = m.id === currentId;
          const cfg = ESTAT_CONFIG[m.estat] || ESTAT_CONFIG.PRESENTADA;
          const inner = (
            <div className={`flex items-center gap-10 px-10 py-8 rounded-card border transition-colors ${
              isCurrent
                ? "border-violet-300 bg-violet-50"
                : "border-border bg-background hover:border-violet-200 hover:bg-violet-50/40"
            }`}>
              <div className={`w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${
                isCurrent ? "bg-violet-600 text-white" : "bg-surface border border-border text-text-tertiary"
              }`}>
                {m.grupOrdre ?? "·"}
              </div>
              <p className={`text-[13px] leading-snug flex-1 min-w-0 truncate ${isCurrent ? "font-semibold text-violet-900" : "text-text-primary"}`}>
                {m.titol}
              </p>
              <span className={`text-[10px] font-semibold px-6 py-[2px] rounded-pill border shrink-0 ${cfg.color}`}>{cfg.label}</span>
              {!isCurrent && <ChevronRight size={13} className="text-text-tertiary shrink-0" />}
            </div>
          );
          return isCurrent ? (
            <div key={m.id}>{inner}</div>
          ) : (
            <Link key={m.id} href={`/propostes-resolucio/${m.id}`} className="block">{inner}</Link>
          );
        })}
      </div>
    </Card>
  );
}

/** Renderitza l'exposició de motius i els acords (format nou o antic). */
function ContingutBlock({
  titol,
  exposicioMotius,
  acords,
  destinatari,
}: {
  titol: string | null;
  exposicioMotius: string[];
  acords: { numero: string; text: string }[];
  destinatari: string | null;
}) {
  return (
    <div className="bg-surface border border-border rounded-card overflow-hidden shadow-card">
      {titol && (
        <div className="px-16 py-12 border-b border-border bg-gradient-to-r from-violet-50 to-purple-50">
          <h3 className="text-[14px] font-bold text-violet-900 leading-snug">{titol}</h3>
        </div>
      )}
      <div className="p-16 space-y-16">
        {exposicioMotius?.length > 0 && (
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
              <Scroll size={10} className="text-violet-500" />
              Exposició de motius
            </p>
            <div className="space-y-8 text-[13px] text-text-primary leading-relaxed">
              {exposicioMotius.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>
        )}

        {acords?.length > 0 && (
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
              <Target size={10} className="text-violet-500" />
              {destinatari ? `S'insta ${destinatari} a:` : "Acords"}
            </p>
            <ol className="space-y-10">
              {acords.map((ac, i) => (
                <li key={i} className="flex gap-12">
                  <div className="flex-shrink-0 w-[24px] h-[24px] rounded-full bg-violet-100 text-violet-700 flex items-center justify-center text-[11px] font-bold mt-[2px]">
                    {ac.numero || i + 1}
                  </div>
                  <p className="text-[13px] text-text-primary leading-relaxed flex-1">{ac.text}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
