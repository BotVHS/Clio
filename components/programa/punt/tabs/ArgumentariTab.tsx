"use client";

import { cometes } from "@/lib/programa/constants";

/**
 * Pestanya "Argumentari i riscos": missatges i eslògans, Q&A per al debat
 * i matriu de riscos (probabilitat × impacte).
 */

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Megaphone, MessagesSquare, Plus, ShieldAlert, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { TIPUS_ARGUMENT, TIPUS_MISSATGE, TIPUS_RISC } from "@/lib/programa/tipus";
import type { ElementDTO } from "@/lib/programa/types";
import { CHIP, EmptyState, EstatElementChip, MarkdownView, OrigenBadge } from "../../ui";
import { BlocHeader, CharCounter, CopyButton, ElementAccions, ErrorBox, IABoto, ListSkeleton, ds, labelOpcio, useElementEditor } from "../shared";
import { missatgeError, usePuntCtx } from "../PuntContext";

const vius = (els: ElementDTO[]) => els.filter((e) => e.estat !== "DESCARTAT");

function Missatges() {
  const { elementsDe, potCrear } = usePuntCtx();
  const editor = useElementEditor();
  const missatges = vius(elementsDe("MISSATGE"));
  return (
    <Card>
      <BlocHeader icon={Megaphone} title="Missatges i eslògans" count={missatges.length}>
        <IABoto operacio="missatges" label="Missatges" variant="ghost" />
        {potCrear("MISSATGE") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("MISSATGE")}><Plus size={12} aria-hidden />Afegir</Button>}
      </BlocHeader>
      {missatges.length === 0 ? (
        <EmptyState icon={Megaphone} title="Encara no hi ha missatges">
          Prepara el missatge clau, eslògans i textos curts per a xarxes i porta a porta.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
          {missatges.map((m) => {
            const tipus = ds(m, "tipusMissatge");
            const max = tipus === "XARXES" ? 280 : tipus === "ESLOGAN" ? 60 : tipus === "TITULAR" ? 110 : 300;
            return (
              <div key={m.id} className="group border border-border rounded-card p-12 bg-surface flex flex-col">
                <div className="flex items-center gap-6 flex-wrap">
                  {tipus && <span className={`${CHIP} text-brand bg-brand-light border-brand/20`}>{labelOpcio(TIPUS_MISSATGE, tipus)}</span>}
                  <EstatElementChip tipus="MISSATGE" estat={m.estat} />
                  <OrigenBadge origen={m.origen} />
                  <span className="flex-1" />
                  <ElementAccions el={m} onEdit={() => editor.obrir("MISSATGE", m)} />
                </div>
                <p className="text-[15px] font-semibold text-text-primary leading-snug mt-8 flex-1">{m.titol}</p>
                <div className="flex items-center gap-8 mt-8 text-[11px] text-text-tertiary">
                  {[ds(m, "public"), ds(m, "canal")].filter(Boolean).join(" · ")}
                  <span className="flex-1" />
                  <CharCounter n={m.titol.length} max={max} />
                  <CopyButton text={m.titol} compact />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

function ArgumentItem({ a, onEdit }: { a: ElementDTO; onEdit: () => void }) {
  const { potModificar, mut } = usePuntCtx();
  const { success, error } = useToast();
  const [obert, setObert] = useState(false);
  const curta = ds(a, "respostaCurta");
  const qui = ds(a, "origen");
  const validar = () =>
    mut.actualitzar.mutate({ id: a.id, estat: "ACCEPTAT" }, { onSuccess: () => success("Argument validat"), onError: (e) => error(missatgeError(e)) });
  return (
    <li className="border border-border rounded-card bg-surface overflow-hidden">
      <button type="button" onClick={() => setObert((v) => !v)} className="w-full flex items-start gap-10 text-left px-12 py-10 hover:bg-background/60" aria-expanded={obert}>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-text-primary leading-snug"><span className="text-text-tertiary">Si ens diuen: </span><strong className="font-semibold">{cometes(a.titol)}</strong></p>
          <div className="flex items-center gap-6 mt-4 flex-wrap">
            {ds(a, "tipusArgument") && <span className={`${CHIP} text-slate-700 bg-slate-50 border-slate-200`}>{labelOpcio(TIPUS_ARGUMENT, ds(a, "tipusArgument"))}</span>}
            <EstatElementChip tipus="ARGUMENT" estat={a.estat} />
            <OrigenBadge origen={a.origen} />
          </div>
        </div>
        {obert ? <ChevronUp size={14} className="text-text-tertiary mt-[2px]" aria-hidden /> : <ChevronDown size={14} className="text-text-tertiary mt-[2px]" aria-hidden />}
      </button>
      {obert && (
        <div className="px-12 pb-12 space-y-10 border-t border-border pt-10">
          <div className="bg-brand-light rounded-small px-12 py-8">
            <div className="flex items-center gap-6">
              <span className="text-[10px] font-bold uppercase tracking-wider text-brand">Resposta curta</span>
              <span className="flex-1" />
              {curta && <CharCounter n={curta.length} max={280} />}
              {curta && <CopyButton text={curta} compact />}
            </div>
            <p className="text-[13px] text-text-primary mt-2">{curta ?? <span className="italic text-text-tertiary">Pendent de redactar</span>}</p>
          </div>
          {a.contingut && (
            <div>
              <div className="flex items-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary">Resposta desenvolupada</span>
                <span className="flex-1" />
                <CopyButton text={a.contingut} compact />
              </div>
              <MarkdownView text={a.contingut} className="mt-4" />
            </div>
          )}
          <div className="flex items-center gap-8 flex-wrap">
            {qui && <span className="text-[11px] text-text-secondary">Qui ens ho dirà: <strong className="text-text-primary">{qui}</strong></span>}
            <span className="flex-1" />
            {potModificar(a) && a.estat !== "ACCEPTAT" && (
              <Button size="sm" variant="secondary" onClick={validar}><CheckCircle2 size={12} className="text-green-600" aria-hidden />Validar</Button>
            )}
            <ElementAccions el={a} onEdit={onEdit} />
          </div>
        </div>
      )}
    </li>
  );
}

function QA() {
  const { elementsDe, potCrear } = usePuntCtx();
  const editor = useElementEditor();
  const args = vius(elementsDe("ARGUMENT")).slice().sort((a, b) => (a.estat === "ACCEPTAT" ? -1 : 0) - (b.estat === "ACCEPTAT" ? -1 : 0) || a.ordre - b.ordre);
  return (
    <Card>
      <BlocHeader icon={MessagesSquare} title="Q&A per al debat" count={args.length}>
        <IABoto operacio="argumentari" label="Preparar argumentari" variant="ghost" />
        {potCrear("ARGUMENT") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("ARGUMENT")}><Plus size={12} aria-hidden />Afegir</Button>}
      </BlocHeader>
      {args.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="Sense argumentari" action={<IABoto operacio="argumentari" label="Preparar-lo amb IA" />}>
          Anticipa les crítiques que ens faran i les preguntes de debat, amb una resposta curta (≤280) i una de desenvolupada.
        </EmptyState>
      ) : (
        <ul className="space-y-8">{args.map((a) => <ArgumentItem key={a.id} a={a} onEdit={() => editor.obrir("ARGUMENT", a)} />)}</ul>
      )}
      {editor.modal}
    </Card>
  );
}

const NIV: Record<string, number> = { BAIX: 1, MITJA: 2, ALT: 3 };
const NIV_LABEL = ["Baix", "Mitjà", "Alt"];
const NIV_KEY = ["BAIX", "MITJA", "ALT"];

function colorScore(s: number) {
  if (s >= 6) return "bg-red-100 text-red-800 border-red-200";
  if (s >= 3) return "bg-amber-100 text-amber-800 border-amber-200";
  return "bg-green-50 text-green-800 border-green-200";
}

function Riscos() {
  const { elementsDe, potCrear } = usePuntCtx();
  const editor = useElementEditor();
  const [cel, setCel] = useState<{ p: string; i: string } | null>(null);
  const riscos = vius(elementsDe("RISC"));
  const score = (r: ElementDTO) => (NIV[ds(r, "probabilitat") ?? ""] ?? 0) * (NIV[ds(r, "impacte") ?? ""] ?? 0);
  const ordenats = riscos.slice().sort((a, b) => score(b) - score(a));
  const filtrats = cel ? ordenats.filter((r) => ds(r, "probabilitat") === cel.p && ds(r, "impacte") === cel.i) : ordenats;
  const sense = riscos.filter((r) => !score(r)).length;

  return (
    <Card>
      <BlocHeader icon={ShieldAlert} title="Riscos" count={riscos.length}>
        {potCrear("RISC") && <Button size="sm" variant="secondary" onClick={() => editor.obrir("RISC")}><Plus size={12} aria-hidden />Afegir risc</Button>}
      </BlocHeader>
      {riscos.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="Riscos sense avaluar" action={<IABoto operacio="argumentari" label="Identificar-los amb IA" />}>
          Polítics, jurídics, econòmics, reputacionals o d&apos;execució: identifica&apos;ls i decideix com els mitigarem.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-16">
          <div>
            <div className="grid grid-cols-[20px_repeat(3,minmax(0,1fr))] gap-3" role="grid" aria-label="Matriu de riscos: probabilitat per impacte">
              {[2, 1, 0].map((pi) => (
                <div key={pi} className="contents" role="row">
                  <span className="text-[9px] text-text-tertiary flex items-center justify-center [writing-mode:vertical-rl] rotate-180" role="rowheader">{NIV_LABEL[pi]}</span>
                  {[0, 1, 2].map((ii) => {
                    const p = NIV_KEY[pi], i = NIV_KEY[ii];
                    const n = riscos.filter((r) => ds(r, "probabilitat") === p && ds(r, "impacte") === i).length;
                    const actiu = cel?.p === p && cel?.i === i;
                    return (
                      <button
                        key={ii}
                        type="button"
                        role="gridcell"
                        aria-selected={actiu}
                        aria-label={`Probabilitat ${NIV_LABEL[pi].toLowerCase()}, impacte ${NIV_LABEL[ii].toLowerCase()}: ${n} riscos`}
                        onClick={() => setCel(actiu ? null : { p, i })}
                        className={`h-[52px] rounded-small border text-[15px] font-bold tabular-nums transition-all ${colorScore((pi + 1) * (ii + 1))} ${n ? "" : "opacity-40"} ${actiu ? "ring-2 ring-brand" : "hover:brightness-95"}`}
                      >
                        {n || ""}
                      </button>
                    );
                  })}
                </div>
              ))}
              <span />
              {NIV_LABEL.map((l) => <span key={l} className="text-[9px] text-text-tertiary text-center">{l}</span>)}
            </div>
            <p className="text-[10px] text-text-tertiary text-center mt-4 ml-20">Impacte →</p>
            <p className="text-[10px] text-text-tertiary mt-2">↑ Probabilitat</p>
            {sense > 0 && <p className="text-[11px] text-amber-700 mt-6">{sense} sense probabilitat o impacte</p>}
          </div>
          <div className="space-y-8 min-w-0">
            {cel && (
              <button type="button" onClick={() => setCel(null)} className="inline-flex items-center gap-4 text-[11px] font-medium text-brand">
                <X size={11} aria-hidden />Treure filtre de la matriu
              </button>
            )}
            {filtrats.map((r) => {
              const s = score(r);
              return (
                <div key={r.id} className="border border-border rounded-card p-12 bg-surface">
                  <div className="flex items-start gap-8">
                    <span className={`w-[26px] h-[26px] rounded-small border flex items-center justify-center text-[11px] font-bold tabular-nums flex-shrink-0 ${s ? colorScore(s) : "bg-background border-border text-text-tertiary"}`} title="Puntuació (probabilitat × impacte)">{s || "?"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-text-primary">{r.titol}</p>
                      <div className="flex items-center gap-6 mt-2 text-[11px] text-text-secondary flex-wrap">
                        {ds(r, "tipusRisc") && <span>{labelOpcio(TIPUS_RISC, ds(r, "tipusRisc"))}</span>}
                        <span>· P: {ds(r, "probabilitat")?.toLowerCase() ?? "—"} · I: {ds(r, "impacte")?.toLowerCase() ?? "—"}</span>
                        <EstatElementChip tipus="RISC" estat={r.estat} />
                        <OrigenBadge origen={r.origen} />
                      </div>
                      {r.contingut && <p className="text-[12px] text-text-secondary mt-4">{r.contingut}</p>}
                      {ds(r, "mitigacio") && (
                        <p className="text-[12px] text-text-primary mt-6 bg-background border border-border rounded-small px-8 py-6">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-2">Mitigació</span>{ds(r, "mitigacio")}
                        </p>
                      )}
                    </div>
                    <ElementAccions el={r} onEdit={() => editor.obrir("RISC", r)} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {editor.modal}
    </Card>
  );
}

export function ArgumentariTab() {
  const { elementsLoading, elementsError, refetchElements } = usePuntCtx();
  if (elementsLoading) return <ListSkeleton rows={5} />;
  if (elementsError) return <ErrorBox onRetry={refetchElements} />;
  return (
    <div className="space-y-16">
      <div className="flex items-center gap-8 flex-wrap">
        <IABoto operacio="argumentari" label="Preparar argumentari" />
        <IABoto operacio="missatges" label="Missatges" />
      </div>
      <Missatges />
      <QA />
      <Riscos />
    </div>
  );
}
