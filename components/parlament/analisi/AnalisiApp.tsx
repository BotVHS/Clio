"use client";

/**
 * Anàlisi IA de l'espai parlamentari: propostes en quarantena (totes les
 * fases), compromisos del Govern amb el seu seguiment i l'anàlisi
 * transversal vigent amb els indicadors calculats per Clio.
 */

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Handshake, Inbox, Layers, Sparkles, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  enllacMoment, ESTAT_COMPROMIS, ESTAT_COMPROMIS_LABEL, FASE_LABEL, formatSegons, PRIORITAT_LABEL, TIPUS_OPORTUNITAT_LABEL, rutaSessioRel,
  type Compromis, type EstatCompromis, type MultiResponse, type PropostaDetall, type PropostaResum,
} from "@/lib/parlament-plens-ia";
import { useParlament } from "../ParlamentContext";
import {
  ActionButton, ConfirmDialog, EmptyState, ErrorState, FilterSelect, PageHeader, SectionCard, SegmentedControl, SkeletonRows, StatGrid, StatTile, StatusBadge, controlCls, textareaCls, type Tone,
} from "../ui";

async function json<T>(res: Response, fallback: string): Promise<T> {
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((d as { error?: string }).error || fallback);
  return d as T;
}

type Pestanya = "propostes" | "compromisos" | "transversal";

const ESTAT_TONE: Record<EstatCompromis, Tone> = {
  PENDENT_VERIFICACIO: "neutral", EN_CURS: "info", COMPLERT: "success", PARCIAL: "warning", INCOMPLERT: "danger", DESCARTAT: "neutral",
};

function nomSessio(s: { organNom: string; numSessio: string | null; data: string } | null): string {
  if (!s) return "Espai";
  return `${s.organNom}${s.numSessio ? ` · sessió ${s.numSessio}` : ""} · ${new Date(s.data).toLocaleDateString("ca-ES")}`;
}

export function AnalisiApp() {
  const [tab, setTab] = useState<Pestanya>("propostes");
  return (
    <div className="max-w-[1200px] space-y-16">
      <PageHeader
        icon={<Sparkles size={20} />}
        title="Anàlisi IA"
        subtitle="Anàlisis de les sessions fetes a partir de la transcripció pròpia: propostes per revisar, compromisos del Govern i anàlisi transversal."
      />
      <SegmentedControl<Pestanya>
        label="Secció"
        value={tab}
        onChange={setTab}
        options={[
          { value: "propostes", label: "Propostes", icon: <Inbox size={13} aria-hidden /> },
          { value: "compromisos", label: "Compromisos", icon: <Handshake size={13} aria-hidden /> },
          { value: "transversal", label: "Transversal", icon: <Layers size={13} aria-hidden /> },
        ]}
      />
      {tab === "propostes" && <Propostes />}
      {tab === "compromisos" && <Compromisos />}
      {tab === "transversal" && <Transversal />}
    </div>
  );
}

// ─── Propostes ────────────────────────────────────────────────────────────────

function Propostes() {
  const { apiBase, basePath } = useParlament();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const [estat, setEstat] = useState("PENDENT");
  const key = ["parlament-analisi-propostes", apiBase, estat];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => json<{ items: Array<PropostaResum & { potRevisar: boolean }> }>(await fetch(`${apiBase}/analisi-ia/propostes?estat=${estat}`, { cache: "no-store" }), "No s'han pogut carregar les propostes"),
  });
  const [rebutja, setRebutja] = useState<string | null>(null);
  const [motiu, setMotiu] = useState("");
  const [fent, setFent] = useState<string | null>(null);
  const [detall, setDetall] = useState<string | null>(null);

  async function envia(id: string, body: Record<string, unknown>, ok: string) {
    setFent(id);
    try {
      await json(await fetch(`${apiBase}/analisi-ia/propostes/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), "No s'ha pogut fer");
      toastOk(ok);
      setRebutja(null);
      setMotiu("");
      await qc.invalidateQueries({ queryKey: ["parlament-analisi-propostes", apiBase] });
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setFent(null);
    }
  }

  return (
    <SectionCard
      title="Propostes d'anàlisi"
      icon={<Inbox size={15} />}
      description="Res no s'aplica fins que algú amb el permís «Analitzar amb IA» ho accepta. Les de sessió es revisen millor des de la pàgina de la sessió (amb el vídeo)."
      actions={
        <FilterSelect label="Estat" value={estat} onChange={setEstat}>
          <option value="PENDENT">Pendents</option>
          <option value="ACCEPTADA">Acceptades</option>
          <option value="REBUTJADA">Rebutjades</option>
          <option value="SUBSTITUIDA">Substituïdes</option>
        </FilterSelect>
      }
      padded={false}
    >
      {q.isError ? (
        <ErrorState title="No s'han pogut carregar les propostes" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="p-16"><SkeletonRows rows={3} avatar={false} /></div>
      ) : q.data.items.length === 0 ? (
        <EmptyState compact bordered={false} icon={<Inbox size={18} />} title="No hi ha propostes" />
      ) : (
        <ul className="divide-y divide-border">
          {q.data.items.map((p) => (
            <li key={p.id} className="px-16 sm:px-20 py-12 space-y-6">
              <div className="flex flex-wrap items-center gap-6">
                <StatusBadge size="xs" tone={p.fase === "SESSIO" ? "brand" : "info"}>{FASE_LABEL[p.fase]}</StatusBadge>
                {p.sessio ? (
                  <Link href={`${basePath}${rutaSessioRel(p.sessio)}`} className="text-[13px] font-semibold text-text-primary hover:underline">{nomSessio(p.sessio)}</Link>
                ) : (
                  <span className="text-[13px] font-semibold">Tot l&apos;espai</span>
                )}
                <span className="text-[11.5px] text-text-tertiary">
                  {p.origen === "AUTO" ? "automàtica" : p.origen === "MCP" ? "via MCP" : "a mà"}
                  {p.model ? ` · ${p.model}` : ""} · {new Date(p.createdAt).toLocaleString("ca-ES")}
                </span>
                {p.avisos.length > 0 && <StatusBadge size="xs" tone="warning">{p.avisos.length} avisos</StatusBadge>}
              </div>
              <p className="text-[11.5px] text-text-secondary">{Object.entries(p.recompte).map(([k, n]) => `${k}: ${n}`).join(" · ")}</p>
              {p.motiuRebuig && <p className="text-[12px] text-red-700">Motiu: {p.motiuRebuig}</p>}
              <div className="flex flex-wrap gap-6">
                <ActionButton size="sm" variant="secondary" onClick={() => setDetall(detall === p.id ? null : p.id)}>{detall === p.id ? "Amaga" : "Detall"}</ActionButton>
                {p.estat === "PENDENT" && p.potRevisar && (
                  <>
                    <ActionButton size="sm" variant="success" loading={fent === p.id} onClick={() => envia(p.id, { accio: "acceptar" }, "Proposta acceptada")}>
                      <Check size={12} aria-hidden /> Accepta
                    </ActionButton>
                    <ActionButton size="sm" variant="ghost" className="!text-red-700" disabled={fent === p.id} onClick={() => setRebutja(p.id)}>
                      <X size={12} aria-hidden /> Rebutja
                    </ActionButton>
                  </>
                )}
              </div>
              {detall === p.id && <DetallProposta id={p.id} />}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!rebutja} onClose={() => setRebutja(null)} onConfirm={() => rebutja && envia(rebutja, { accio: "rebutjar", motiu }, "Proposta rebutjada")} title="Rebutjar la proposta" confirmLabel="Rebutja" tone="danger" loading={!!fent}>
        <label className="block space-y-4">
          <span className="text-[12px] text-text-secondary">Motiu (opcional)</span>
          <textarea className={textareaCls} rows={3} value={motiu} onChange={(e) => setMotiu(e.target.value)} maxLength={2000} />
        </label>
      </ConfirmDialog>
    </SectionCard>
  );
}

function DetallProposta({ id }: { id: string }) {
  const { apiBase } = useParlament();
  const q = useQuery({
    queryKey: ["parlament-analisi-proposta", apiBase, id],
    queryFn: async () => json<PropostaDetall>(await fetch(`${apiBase}/analisi-ia/propostes/${id}`, { cache: "no-store" }), "No s'ha pogut carregar la proposta"),
  });
  if (!q.data) return <SkeletonRows rows={2} avatar={false} />;
  const d = q.data;
  return (
    <div className="space-y-8">
      {d.avisos.length > 0 && (
        <ul className="list-disc pl-16 text-[11.5px] text-amber-900 bg-amber-50 rounded-small py-6">{d.avisos.slice(0, 30).map((a, i) => <li key={i}>{a}</li>)}</ul>
      )}
      {d.compromisosAfectats && d.compromisosAfectats.length > 0 && (
        <div>
          <p className="text-[12px] font-semibold mb-4">Compromisos que canviaran en acceptar-la</p>
          <ul className="space-y-3 text-[12px]">
            {d.compromisosAfectats.map((c) => (
              <li key={c.id}>
                #{String(c.numero).padStart(3, "0")} {c.text.slice(0, 120)} — {ESTAT_COMPROMIS_LABEL[c.estatActual]} → <span className="font-semibold">{ESTAT_COMPROMIS_LABEL[c.estatNou]}</span>
                {c.conflicteManual && <span className="text-amber-700"> (actualitzat a mà després: només a l&apos;historial)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <pre className="text-[11px] bg-slate-50 border border-border rounded-small p-10 max-h-[420px] overflow-auto whitespace-pre-wrap">{JSON.stringify(d.contingut, null, 2)}</pre>
    </div>
  );
}

// ─── Compromisos ──────────────────────────────────────────────────────────────

function Compromisos() {
  const { apiBase, basePath } = useParlament();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();
  const [estat, setEstat] = useState("");
  const key = ["parlament-analisi-compromisos", apiBase, estat];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => json<{ items: Array<Compromis & { potEditar: boolean }> }>(await fetch(`${apiBase}/analisi-ia/compromisos${estat ? `?estat=${estat}` : ""}`, { cache: "no-store" }), "No s'han pogut carregar els compromisos"),
  });
  const [fent, setFent] = useState<string | null>(null);
  async function canvia(id: string, nou: string) {
    setFent(id);
    try {
      await json(await fetch(`${apiBase}/analisi-ia/compromisos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estat: nou, nota: "Actualitzat a mà" }) }), "No s'ha pogut actualitzar");
      toastOk("Compromís actualitzat");
      await qc.invalidateQueries({ queryKey: ["parlament-analisi-compromisos", apiBase] });
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setFent(null);
    }
  }
  return (
    <SectionCard
      title="Compromisos i anuncis del Govern"
      icon={<Handshake size={15} />}
      description="Detectats a les anàlisis acceptades. El seguiment (IA o manual) en queda a l'historial."
      actions={
        <FilterSelect label="Estat" value={estat} onChange={setEstat} active={!!estat}>
          <option value="">Tots</option>
          {ESTAT_COMPROMIS.map((e) => <option key={e} value={e}>{ESTAT_COMPROMIS_LABEL[e]}</option>)}
        </FilterSelect>
      }
      padded={false}
    >
      {q.isError ? (
        <ErrorState title="No s'han pogut carregar els compromisos" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <div className="p-16"><SkeletonRows rows={3} avatar={false} /></div>
      ) : q.data.items.length === 0 ? (
        <EmptyState compact bordered={false} icon={<Handshake size={18} />} title="Encara no hi ha compromisos" text="Es registren en acceptar l'anàlisi IA d'una sessió." />
      ) : (
        <ul className="divide-y divide-border">
          {q.data.items.map((c) => (
            <li key={c.id} className="px-16 sm:px-20 py-12 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-x-16 gap-y-6">
              <div className="min-w-0 space-y-3">
                <p className="text-[13px] text-text-primary">
                  <span className="font-semibold tabular-nums text-text-tertiary mr-6">#{String(c.numero).padStart(3, "0")}</span>
                  {c.text}
                </p>
                <p className="text-[11.5px] text-text-secondary">
                  {[c.autorNom, c.carrec, c.departament].filter(Boolean).join(" · ")}
                  {c.termini && <> · termini: {c.termini}</>}
                  {c.dataPrevista && <> ({c.dataPrevista})</>}
                </p>
                <p className="text-[11.5px]">
                  <Link href={enllacMoment(basePath, c.sessio, { t: c.inici, font: c.fontId })} className="inline-flex items-center gap-3 text-brand hover:underline">
                    <Clock size={11} aria-hidden /> {nomSessio(c.sessio)}{typeof c.inici === "number" ? ` · ${formatSegons(c.inici)}` : ""}
                  </Link>
                </p>
                {c.cita && <q className="block text-[12px] italic text-text-secondary">{c.cita}</q>}
                {c.seguiment.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-[11.5px] text-brand">Historial ({c.seguiment.length})</summary>
                    <ul className="mt-4 space-y-3 text-[11.5px] text-text-secondary">
                      {c.seguiment.map((e, i) => (
                        <li key={i}>{new Date(e.data).toLocaleDateString("ca-ES")} · {ESTAT_COMPROMIS_LABEL[e.estat]} · {e.origen === "IA" ? "IA" : "manual"}{e.nota ? ` — ${e.nota}` : ""}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              <div className="flex md:justify-end items-start gap-6">
                {c.potEditar ? (
                  <select aria-label="Estat del compromís" className={`${controlCls} h-[30px] text-[12px]`} value={c.estat} disabled={fent === c.id} onChange={(e) => canvia(c.id, e.target.value)}>
                    {ESTAT_COMPROMIS.map((e) => <option key={e} value={e}>{ESTAT_COMPROMIS_LABEL[e]}</option>)}
                  </select>
                ) : (
                  <StatusBadge size="xs" tone={ESTAT_TONE[c.estat]}>{ESTAT_COMPROMIS_LABEL[c.estat]}</StatusBadge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

// ─── Transversal ──────────────────────────────────────────────────────────────

function Transversal() {
  const { apiBase, pot } = useParlament();
  const q = useQuery({
    queryKey: ["parlament-analisi-multi", apiBase],
    queryFn: async () => json<MultiResponse>(await fetch(`${apiBase}/analisi-ia/multi`, { cache: "no-store" }), "No s'ha pogut carregar la transversal"),
    enabled: pot("plens.veure"),
  });
  if (!pot("plens.veure")) return <EmptyState compact icon={<Layers size={18} />} title="Cal el permís de veure els plens" />;
  if (q.isError) return <ErrorState title="No s'ha pogut carregar la transversal" message={(q.error as Error).message} onRetry={() => q.refetch()} />;
  if (!q.data) return <SkeletonRows rows={3} avatar={false} />;
  const { vigent, calcul } = q.data;
  const totalComp = calcul.compromisos.total;
  return (
    <div className="space-y-14">
      <StatGrid cols={4}>
        <StatTile label="Sessions analitzades" value={q.data.sessionsAnalitzades} />
        <StatTile label="Compromisos registrats" value={totalComp} />
        <StatTile label="Compromisos vençuts" value={calcul.compromisos.vencuts} />
        <StatTile label="Atacs al grup propi" value={calcul.atacs.total} />
      </StatGrid>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 items-start">
        <SectionCard title="Temps de paraula per grup" description="Suma de totes les sessions analitzades (calculat per Clio)">
          {calcul.tempsPerGrup.length === 0 ? <p className="text-[12px] text-text-secondary">Sense dades.</p> : (
            <ul className="space-y-4 text-[12px]">
              {calcul.tempsPerGrup.map((g) => <li key={g.grupCodi} className="flex justify-between gap-8"><span>{g.nom}</span><span className="tabular-nums text-text-secondary">{formatSegons(g.segons)} · {g.intervencions} int.</span></li>)}
            </ul>
          )}
        </SectionCard>
        <SectionCard title="Coincidència de vot entre grups" description="% de votacions amb el mateix sentit">
          {calcul.coincidencia.length === 0 ? <p className="text-[12px] text-text-secondary">Sense votacions per grup.</p> : (
            <ul className="space-y-4 text-[12px]">
              {calcul.coincidencia.slice(0, 15).map((c) => <li key={`${c.grupA}-${c.grupB}`} className="flex justify-between gap-8"><span>{c.grupA} · {c.grupB}</span><span className="tabular-nums text-text-secondary">{c.percent}% ({c.n})</span></li>)}
            </ul>
          )}
        </SectionCard>
      </div>
      {vigent ? (
        <SectionCard title={vigent.analisi.titular ?? "Anàlisi transversal vigent"} icon={<Layers size={15} />} description={`${vigent.analisi.sessioIds.length} sessions${vigent.model ? ` · ${vigent.model}` : ""}${vigent.acceptadaAt ? ` · acceptada el ${new Date(vigent.acceptadaAt).toLocaleDateString("ca-ES")}` : ""}`}>
          <p className="text-[13px] leading-relaxed whitespace-pre-line">{vigent.analisi.resum}</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-14 mt-14">
            <Bloc titol="Evolució de posicions" items={vigent.analisi.evolucioPosicions.map((x) => `${x.grupCodi ? `[${x.grupCodi}] ` : ""}${x.tema}: ${x.descripcio}`)} />
            <Bloc titol="Aliances" items={vigent.analisi.aliances.map((x) => `${x.grupCodis.join(" + ")} (${x.tipus.toLowerCase()}${x.forca !== undefined ? `, ${Math.round(x.forca)}` : ""}): ${x.temes.join(", ")}${x.nota ? ` — ${x.nota}` : ""}`)} />
            <Bloc titol="Compromisos incomplerts" items={vigent.analisi.compromisosIncomplerts.map((x) => x.descripcio)} />
            <Bloc titol="Temes recurrents" items={vigent.analisi.temesRecurrents.map((x) => `${x.tema}: ${x.descripcio}`)} />
            <Bloc titol="Contradiccions" items={vigent.analisi.contradiccions.map((x) => `${x.tema}: ${x.descripcio}`)} />
            <Bloc titol="Oportunitats" items={vigent.analisi.oportunitats.map((x) => `[${PRIORITAT_LABEL[x.prioritat]}] ${TIPUS_OPORTUNITAT_LABEL[x.tipus]} — ${x.titol}: ${x.descripcio}`)} />
            <Bloc titol="Alertes" items={vigent.analisi.alertes.map((x) => `[${PRIORITAT_LABEL[x.nivell]}] ${x.text}`)} />
          </div>
        </SectionCard>
      ) : (
        <EmptyState compact icon={<Layers size={18} />} title="Encara no hi ha cap anàlisi transversal acceptada" text="Llança-la des de Configuració → Anàlisi IA (calen almenys dues sessions amb l'anàlisi acceptada) o via MCP." />
      )}
    </div>
  );
}

function Bloc({ titol, items }: { titol: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="text-[12.5px] font-semibold mb-4">{titol}</p>
      <ul className="list-disc pl-16 space-y-3 text-[12.5px] text-text-secondary">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  );
}
