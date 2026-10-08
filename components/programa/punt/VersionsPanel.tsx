"use client";

/**
 * Historial de versions del text definitiu: llista, comparació entre dues
 * versions (diff per paraules) i restauració.
 */

import { useState } from "react";
import { GitCompare, History, Loader2, RotateCcw, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useRestaurarVersio, useVersio, useVersions } from "@/lib/hooks-programa";
import { CardLabel, EmptyState, Modal, OrigenBadge, fa, formatData } from "../ui";
import { diffText } from "./diff";
import { ErrorBox, ListSkeleton } from "./shared";
import { missatgeError, usePuntCtx } from "./PuntContext";

export function DiffView({ a, b, etiquetaA, etiquetaB }: { a: string; b: string; etiquetaA: string; etiquetaB: string }) {
  const { linies, afegides, eliminades } = diffText(a, b);
  const canvis = afegides + eliminades > 0;
  return (
    <div className="space-y-8">
      <div className="flex items-center gap-10 text-[11px] flex-wrap">
        <span className="text-text-secondary"><strong className="text-text-primary">{etiquetaA}</strong> → <strong className="text-text-primary">{etiquetaB}</strong></span>
        <span className="text-green-700 font-semibold tabular-nums">+{afegides} paraules</span>
        <span className="text-red-600 font-semibold tabular-nums">−{eliminades} paraules</span>
      </div>
      {!canvis ? (
        <p className="text-[12px] text-text-tertiary italic">Els dos textos són idèntics.</p>
      ) : (
        <div className="border border-border rounded-card p-14 bg-surface text-[13px] leading-relaxed max-h-[60vh] overflow-y-auto" aria-label="Diferències">
          {linies.map((l, i) => (
            <p key={i} className={`min-h-[1.2em] whitespace-pre-wrap ${l.tipus === "add" ? "bg-green-50 -mx-6 px-6" : l.tipus === "del" ? "bg-red-50 -mx-6 px-6" : ""}`}>
              {l.parts.map((p, j) =>
                p.t === "add" ? <ins key={j} className="bg-green-100 text-green-900 no-underline rounded-[2px]">{p.v}</ins>
                  : p.t === "del" ? <del key={j} className="bg-red-100 text-red-800 line-through rounded-[2px]">{p.v}</del>
                    : <span key={j}>{p.v}</span>
              )}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

function ComparacioModal({ puntId, numeros, textActual, onClose }: { puntId: string; numeros: number[]; textActual: string; onClose: () => void }) {
  const [x, y] = numeros.slice().sort((a, b) => a - b);
  const va = useVersio(puntId, x ?? null);
  const vb = useVersio(puntId, y ?? null);
  const ambEditor = y == null;
  const carregant = va.isLoading || (!ambEditor && vb.isLoading);
  const error = va.isError || vb.isError;
  return (
    <Modal open onClose={onClose} title="Comparar versions" subtitle="Afegits en verd, eliminats en vermell ratllat." width={880}>
      {carregant ? (
        <div className="flex items-center gap-8 text-[12px] text-text-secondary"><Loader2 size={13} className="animate-spin" aria-hidden />Carregant versions…</div>
      ) : error ? (
        <ErrorBox message="No s'han pogut carregar les versions." onRetry={() => { va.refetch(); vb.refetch(); }} />
      ) : (
        <DiffView
          a={va.data?.text ?? ""}
          b={ambEditor ? textActual : vb.data?.text ?? ""}
          etiquetaA={`v${x}`}
          etiquetaB={ambEditor ? "Text de l'editor" : `v${y}`}
        />
      )}
    </Modal>
  );
}

export function VersionsPanel({ textActual, onRestaurat }: { textActual: string; onRestaurat: () => void }) {
  const { punt, programaId, potEditar } = usePuntCtx();
  const q = useVersions(punt.id);
  const restaurar = useRestaurarVersio(punt.id, programaId);
  const { success, error } = useToast();
  const [sel, setSel] = useState<number[]>([]);
  const [comparar, setComparar] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);
  const potRestaurar = potEditar && !punt.bloquejat;
  const versions = (q.data ?? []).slice().sort((a, b) => b.numero - a.numero);

  const toggle = (n: number) => setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n].slice(-2)));
  const fesRestaurar = async (n: number) => {
    try {
      await restaurar.mutateAsync(n);
      success(`Restaurada la v${n} com a nova versió`);
      setConfirm(null);
      onRestaurat();
    } catch (e) { error(missatgeError(e, "No s'ha pogut restaurar")); }
  };

  return (
    <Card className="space-y-10">
      <div className="flex items-center gap-8">
        <CardLabel icon={History}>Versions</CardLabel>
        <span className="flex-1" />
        {sel.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setComparar(true)}>
            <GitCompare size={12} aria-hidden />{sel.length === 2 ? `Comparar v${Math.min(...sel)} i v${Math.max(...sel)}` : `Comparar v${sel[0]} amb l'editor`}
          </Button>
        )}
      </div>
      {q.isLoading ? <ListSkeleton rows={2} /> : q.isError ? <ErrorBox onRetry={() => q.refetch()} /> : versions.length === 0 ? (
        <EmptyState icon={History} title="Encara no hi ha versions">Cada vegada que desis el text definitiu se&apos;n guardarà una versió amb el motiu.</EmptyState>
      ) : (
        <>
          <p className="text-[11px] text-text-tertiary">Selecciona una versió per comparar-la amb l&apos;editor, o dues per comparar-les entre elles.</p>
          <ul className="divide-y divide-border border border-border rounded-card overflow-hidden max-h-[420px] overflow-y-auto">
            {versions.map((v) => {
              const vigent = v.numero === punt.versioDefinitiu;
              return (
                <li key={v.id} className={`flex items-start gap-10 px-12 py-8 ${sel.includes(v.numero) ? "bg-brand-light/50" : "bg-surface"}`}>
                  <input type="checkbox" className="accent-[#0f4c81] mt-[3px]" checked={sel.includes(v.numero)} onChange={() => toggle(v.numero)} aria-label={`Seleccionar la versió ${v.numero}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-6 flex-wrap">
                      <span className="font-mono text-[12px] font-bold text-text-primary">v{v.numero}</span>
                      {vigent && <span className="text-[9px] font-bold uppercase tracking-wider text-green-700 bg-green-50 border border-green-200 rounded px-4 py-[1px]">Vigent</span>}
                      <OrigenBadge origen={v.origen} />
                      <span className="text-[12px] text-text-primary truncate">{v.motiu ?? "Sense motiu"}</span>
                    </div>
                    <p className="text-[11px] text-text-tertiary mt-2" title={formatData(v.createdAt, { dateStyle: "full" } as Intl.DateTimeFormatOptions)}>
                      {v.autorNom ?? "—"} · {fa(v.createdAt)}
                    </p>
                  </div>
                  {potRestaurar && !vigent && (
                    confirm === v.numero ? (
                      <span className="inline-flex items-center gap-4">
                        <Button size="sm" onClick={() => fesRestaurar(v.numero)} loading={restaurar.isPending}>Restaurar</Button>
                        <button type="button" onClick={() => setConfirm(null)} className="p-4 text-text-tertiary hover:text-text-primary" aria-label="Cancel·lar"><X size={13} /></button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirm(v.numero)} className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary hover:text-brand px-6 py-3 rounded-small hover:bg-background" title="Restaurar aquesta versió">
                        <RotateCcw size={11} aria-hidden />Restaurar
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {comparar && sel.length > 0 && <ComparacioModal puntId={punt.id} numeros={sel} textActual={textActual} onClose={() => setComparar(false)} />}
    </Card>
  );
}
