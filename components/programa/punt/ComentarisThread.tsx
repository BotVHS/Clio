"use client";

/**
 * Fil de comentaris del punt (o d'un element concret del punt).
 */

import { useState } from "react";
import { CheckCircle2, ClipboardCheck, MessageSquare, Pencil, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useComentariMutacions, useComentaris } from "@/lib/hooks-programa";
import type { ComentariDTO } from "@/lib/programa/types";
import { Avatar, EmptyState, MarkdownView, OrigenBadge, fa } from "../ui";
import { INPUT } from "../ElementForm";
import { DeleteInline, ErrorBox, IconBtn, ListSkeleton } from "./shared";
import { missatgeError, usePuntCtx } from "./PuntContext";

function ComentariItem({ c, titolElement }: { c: ComentariDTO; titolElement?: string | null }) {
  const { userId, punt, potContribuir, programaId } = usePuntCtx();
  const m = useComentariMutacions(punt.id, programaId);
  const { success, error } = useToast();
  const [editant, setEditant] = useState(false);
  const [text, setText] = useState(c.text);
  const meu = !!userId && c.autor?.id === userId;
  const potEliminar = meu || punt.capacitats.gestionar;

  const desa = async () => {
    if (!text.trim() || text === c.text) { setEditant(false); return; }
    try {
      await m.actualitzar.mutateAsync({ id: c.id, text: text.trim() });
      setEditant(false);
    } catch (e) { error(missatgeError(e)); }
  };
  const resol = () =>
    m.actualitzar.mutate({ id: c.id, resolt: !c.resolt }, {
      onSuccess: () => success(c.resolt ? "Comentari reobert" : "Comentari resolt"),
      onError: (e) => error(missatgeError(e)),
    });

  return (
    <li className={`group flex gap-10 rounded-card p-12 border ${c.esRevisio ? "bg-amber-50 border-amber-200" : "bg-surface border-border"} ${c.resolt ? "opacity-60" : ""}`}>
      <Avatar nom={c.autor?.name} size={28} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-6 flex-wrap">
          <span className="text-[12px] font-semibold text-text-primary">{c.autor?.name ?? "Sistema"}</span>
          <span className="text-[11px] text-text-tertiary" title={new Date(c.createdAt).toLocaleString("ca-ES")}>{fa(c.createdAt)}</span>
          {c.esRevisio && <span className="inline-flex items-center gap-3 text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-200 rounded-pill px-6 py-[1px]"><ClipboardCheck size={10} aria-hidden />Retorn de revisió</span>}
          <OrigenBadge origen={c.origen} />
          {c.resolt && <span className="inline-flex items-center gap-3 text-[10px] font-semibold text-green-700"><CheckCircle2 size={10} aria-hidden />Resolt</span>}
          {titolElement && <span className="text-[11px] text-text-tertiary truncate max-w-[240px]">· sobre «{titolElement}»</span>}
          <span className="flex-1" />
          <span className="flex items-center sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            {potContribuir && (
              <IconBtn label={c.resolt ? "Reobrir" : "Marcar com a resolt"} onClick={resol}>
                {c.resolt ? <RotateCcw size={12} /> : <CheckCircle2 size={12} />}
              </IconBtn>
            )}
            {meu && !editant && <IconBtn label="Editar" onClick={() => { setText(c.text); setEditant(true); }}><Pencil size={12} /></IconBtn>}
            {potEliminar && <DeleteInline loading={m.eliminar.isPending} onConfirm={() => m.eliminar.mutate(c.id, { onError: (e) => error(missatgeError(e)) })} />}
          </span>
        </div>
        {editant ? (
          <div className="mt-6 space-y-6">
            <textarea className={`${INPUT} min-h-[64px]`} value={text} autoFocus onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) desa(); if (e.key === "Escape") setEditant(false); }} aria-label="Editar comentari" />
            <div className="flex gap-6 justify-end">
              <Button size="sm" variant="ghost" onClick={() => setEditant(false)}>Cancel·lar</Button>
              <Button size="sm" onClick={desa} loading={m.actualitzar.isPending}>Desar</Button>
            </div>
          </div>
        ) : (
          <div className="mt-4"><MarkdownView text={c.text} /></div>
        )}
      </div>
    </li>
  );
}

export function ComentarisThread({ elementId, placeholder }: { elementId?: string | null; placeholder?: string }) {
  const { punt, programaId, potContribuir, elements } = usePuntCtx();
  const q = useComentaris(punt.id);
  const m = useComentariMutacions(punt.id, programaId);
  const { error } = useToast();
  const [text, setText] = useState("");
  const [mostrarResolts, setMostrarResolts] = useState(false);

  const totsFil = (q.data ?? []).filter((c) => (elementId ? c.elementId === elementId : true));
  const resolts = totsFil.filter((c) => c.resolt).length;
  const visibles = totsFil
    .filter((c) => mostrarResolts || !c.resolt)
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const titols = new Map(elements.map((e) => [e.id, e.titol]));

  const envia = async () => {
    const t = text.trim();
    if (!t) return;
    try {
      await m.crear.mutateAsync({ text: t, elementId: elementId ?? null });
      setText("");
    } catch (e) { error(missatgeError(e, "No s'ha pogut publicar el comentari")); }
  };

  return (
    <div className="space-y-10">
      {q.isLoading ? <ListSkeleton rows={2} /> : q.isError ? <ErrorBox onRetry={() => q.refetch()} /> : (
        <>
          {resolts > 0 && (
            <button type="button" onClick={() => setMostrarResolts((v) => !v)} className="text-[11px] font-medium text-text-secondary hover:text-text-primary">
              {mostrarResolts ? "Amagar" : "Mostrar"} {resolts} {resolts === 1 ? "resolt" : "resolts"}
            </button>
          )}
          {visibles.length === 0 ? (
            <EmptyState icon={MessageSquare} title={elementId ? "Sense comentaris" : "Encara no hi ha comentaris"}>
              {elementId ? "Comenteu aquí els dubtes o matisos d'aquest element." : "Feu servir el fil per coordinar-vos, demanar revisions o deixar constància de decisions."}
            </EmptyState>
          ) : (
            <ul className="space-y-8">
              {visibles.map((c) => <ComentariItem key={c.id} c={c} titolElement={!elementId && c.elementId ? titols.get(c.elementId) ?? "un element" : null} />)}
            </ul>
          )}
        </>
      )}
      {potContribuir && (
        <div className="space-y-6">
          <textarea
            className={`${INPUT} min-h-[64px] resize-y`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); envia(); } }}
            placeholder={placeholder ?? "Escriu un comentari… (Ctrl+Enter per enviar)"}
            aria-label="Nou comentari"
          />
          <div className="flex justify-end">
            <Button size="sm" onClick={envia} disabled={!text.trim()} loading={m.crear.isPending}><Send size={12} aria-hidden />Comentar</Button>
          </div>
        </div>
      )}
    </div>
  );
}
