"use client";

/**
 * Transcripció pròpia amb IA dels vídeos d'una sessió (API
 * .../sessions/{id}/transcripcio-ia; lib/parlament-transcripcio-ia.ts i
 * lib/parlament-transcripcio-revisio.ts): estat per vídeo, «Transcriu amb IA» /
 * «Refés», «Corregir i identificar parlants amb Qwen» amb previsualització de la
 * proposta (diff per segment i parlants) abans d'aplicar-la, versions (la crua de
 * WhisperX es pot restaurar) i correcció manual de l'orador de cada veu.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines, ChevronRight, CircleX, RotateCcw, Sparkles, TriangleAlert, UserRoundSearch, Wand2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { IA_ESTAT_LABEL, esActiu, esEstatIa, nomParlantIa } from "@/lib/parlament-transcripcio-ia-estats";
import { useParlament } from "../ParlamentContext";
import {
  ActionButton, ConfidenceChip, CorrectionDiff, ErrorState, JobPhases, JobProgress, Modal, PersonAvatar, SectionLabel, Skeleton, StatusBadge, TranscripcioOrigen, controlCls, deTrosDiff, fasesTranscripcio, type Tone,
} from "../ui";

interface VideoIa {
  id: string;
  titol: string;
  estat: string;
  progres: number;
  fase: string | null;
  error: string | null;
  model: string | null;
  audioHores: number | null;
  ambTornsCanal: boolean;
  parlants: Array<{ speaker: string; codi: string | null; nom: string | null; confianca: number; metode: string | null; manual: boolean }>;
  revisio: { estat: string | null; progres: number; fase: string | null; error: string | null; versio: number; teProposta: boolean; at: string | null; auto: boolean };
  versions: Array<{ versio: number; origen: string; model: string | null; createdAt: string }>;
}

interface EstatSessioIa {
  disponible: boolean;
  motiu: string | null;
  candidats: number;
  persones: Array<{ codi: string; nom: string }>;
  videos: VideoIa[];
  qwen?: { disponible: boolean; motiu: string | null };
}

interface Previsualitzacio {
  transcripcioId: string;
  model: string;
  trossos: number;
  trossosFallits: number;
  rebutjades: number;
  avisos: string[];
  canvis: Array<{ i: number; inici: number; speaker: string | null; abans: string; despres: string; diff: Array<{ tipus: "=" | "-" | "+"; text: string }> }>;
  parlants: Array<{ speaker: string; abans: string | null; despres: string | null; codi: string | null; confianca: number; motiu: string | null }>;
  segmentsParlant: number;
}

const TO: Record<string, Tone> = { COMPLETAT: "success", ERROR: "danger", CANCELLAT: "neutral" };
const REV_LABEL: Record<string, string> = {
  PENDENT: "Revisió a la cua",
  EN_CURS: "Revisant amb Qwen",
  PROPOSTA: "Proposta per revisar",
  APLICADA: "Revisada amb Qwen",
  ERROR: "Error de la revisió",
  CANCELLAT: "Revisió cancel·lada",
};
const REV_TO: Record<string, Tone> = { PROPOSTA: "warning", APLICADA: "success", ERROR: "danger", CANCELLAT: "neutral" };

const hhmmss = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
};

function PrevisualitzacioModal({ url, transcripcioId, onClose, onFet }: { url: string; transcripcioId: string; onClose: () => void; onFet: () => void }) {
  const { success, error } = useToast();
  const [fent, setFent] = useState(false);
  const [excl, setExcl] = useState<Set<number>>(new Set());
  const [exclP, setExclP] = useState<Set<string>>(new Set());
  const q = useQuery({
    queryKey: ["parlament-revisio-previsualitza", url, transcripcioId],
    queryFn: async (): Promise<Previsualitzacio> => {
      const r = await fetch(`${url}?previsualitza=${encodeURIComponent(transcripcioId)}`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
  });
  const p = q.data;
  async function envia(body: Record<string, unknown>, ok: string) {
    setFent(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      success(ok);
      onFet();
      onClose();
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(false);
    }
  }
  const toggle = <T,>(set: Set<T>, v: T, f: (s: Set<T>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    f(n);
  };
  return (
    <Modal open onClose={onClose} title="Proposta de Qwen: correccions i parlants" width={880}>
      {!p ? (
        q.isError ? (
          <ErrorState compact title="No s'ha pogut carregar la proposta" message={(q.error as Error).message} onRetry={() => void q.refetch()} />
        ) : (
          <div className="space-y-10" aria-busy="true" aria-label="Carregant la proposta">
            <Skeleton className="h-[14px] w-[70%]" />
            <Skeleton className="h-[80px]" />
            <Skeleton className="h-[80px]" />
          </div>
        )
      ) : (
        <div className="space-y-18 text-[13px]">
          <div className="space-y-8">
            <div className="flex flex-wrap gap-6">
              {[
                p.model,
                `${p.trossos} trossos${p.trossosFallits ? ` (${p.trossosFallits} sense resposta)` : ""}`,
                `${p.canvis.length} segments corregits`,
                `${p.parlants.length} veus identificades`,
                p.segmentsParlant ? `${p.segmentsParlant} segments reatribuïts` : null,
                p.rebutjades ? `${p.rebutjades} suggeriments descartats per validació` : null,
              ]
                .filter(Boolean)
                .map((t, i) => (
                  <span key={i} className={`inline-flex items-center h-[22px] px-8 rounded-pill border text-[11px] font-medium ${i === 0 ? "border-violet-200 bg-violet-50 text-violet-800" : "border-border bg-background text-text-secondary"}`}>
                    {i === 0 && <Sparkles size={11} className="mr-4" aria-hidden />}
                    {t}
                  </span>
                ))}
            </div>
            <p className="text-[12px] text-text-secondary">Desmarca el que no vulguis aplicar; la transcripció crua de WhisperX es conserva i es pot restaurar.</p>
          </div>
          {p.parlants.length > 0 && (
            <div className="space-y-8">
              <SectionLabel>Parlants</SectionLabel>
              <ul className="rounded-small border border-border divide-y divide-border">
                {p.parlants.map((x) => (
                  <li key={x.speaker}>
                    <label className={`flex flex-wrap items-center gap-x-10 gap-y-4 px-10 py-8 text-[12px] cursor-pointer ${exclP.has(x.speaker) ? "opacity-55" : ""}`}>
                      <input type="checkbox" className="w-[15px] h-[15px] accent-[#0f4c81]" aria-label={`Aplica ${nomParlantIa(x.speaker)}`} checked={!exclP.has(x.speaker)} onChange={() => toggle(exclP, x.speaker, setExclP)} />
                      <span className="w-[72px] text-text-tertiary tabular-nums">{nomParlantIa(x.speaker)}</span>
                      <span className="text-text-secondary line-through decoration-slate-300">{x.abans ?? "sense identificar"}</span>
                      <span aria-hidden className="text-text-tertiary">→</span>
                      <span className="font-semibold text-text-primary">{x.despres ?? "?"}</span>
                      <ConfidenceChip valor={x.confianca} metode="QWEN" />
                      {x.motiu && <span className="basis-full sm:basis-auto text-[11px] text-text-tertiary truncate sm:max-w-[320px]" title={x.motiu}>{x.motiu}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.canvis.length > 0 && (
            <div className="space-y-8">
              <SectionLabel>Correccions de text</SectionLabel>
              <ul className="space-y-12 max-h-[50vh] overflow-y-auto pr-4">
                {p.canvis.map((c) => (
                  <li key={c.i} className={`space-y-6 ${excl.has(c.i) ? "opacity-55" : ""}`}>
                    <label className="flex items-center gap-8 text-[11px] text-text-secondary cursor-pointer tabular-nums">
                      <input type="checkbox" className="w-[15px] h-[15px] accent-[#0f4c81]" checked={!excl.has(c.i)} onChange={() => toggle(excl, c.i, setExcl)} />
                      <span className="font-semibold text-text-primary">#{c.i}</span> · {hhmmss(c.inici)} · {nomParlantIa(c.speaker)}
                    </label>
                    <CorrectionDiff original={c.abans} corregit={c.despres} ops={deTrosDiff(c.diff)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.avisos.length > 0 && (
            <p className="flex items-start gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-900">
              <TriangleAlert size={13} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden /> {p.avisos.join(" · ")}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-8 pt-12 border-t border-border">
            <ActionButton variant="ghost" size="md" disabled={fent} onClick={() => envia({ accio: "descarta", transcripcioId }, "Proposta descartada")}>Descarta la proposta</ActionButton>
            <ActionButton
              size="md"
              loading={fent}
              onClick={() =>
                envia(
                  {
                    accio: "aplica",
                    transcripcioId,
                    canvis: excl.size ? p.canvis.filter((c) => !excl.has(c.i)).map((c) => c.i) : null,
                    parlants: exclP.size ? p.parlants.filter((x) => !exclP.has(x.speaker)).map((x) => x.speaker) : null,
                  },
                  "Revisió aplicada: nova versió vigent"
                )
              }
            >
              Aplica ({p.canvis.length - excl.size} correccions, {p.parlants.length - exclP.size} parlants)
            </ActionButton>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function TranscripcioIaSessio({ apiBase, sessioId }: { apiBase: string; sessioId: string }) {
  const { can, pot } = useParlament();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [fent, setFent] = useState(false);
  const [previ, setPrevi] = useState<string | null>(null);
  const url = `${apiBase}/sessions/${encodeURIComponent(sessioId)}/transcripcio-ia`;
  const q = useQuery({
    queryKey: ["parlament-transcripcio-ia", url],
    queryFn: async (): Promise<EstatSessioIa> => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
    refetchInterval: (x) => (x.state.data?.videos.some((v) => esActiu(v.estat) || v.revisio.estat === "PENDENT" || v.revisio.estat === "EN_CURS") ? 10_000 : false),
  });
  const d = q.data;
  if (!d || (d.videos.length === 0 && d.candidats === 0)) return null;
  const gestiona = pot("configuracio.transcripcio_ia");
  const potTranscriure = (can("sincronitzacio", "EDIT") || gestiona) && d.disponible;
  const potCorregir = can("plens", "EDIT") || can("comissions", "EDIT") || gestiona;
  const qwenOk = d.qwen?.disponible ?? false;
  const completats = d.videos.filter((v) => v.estat === "COMPLETAT");

  const refresca = () => {
    qc.invalidateQueries({ queryKey: ["parlament-transcripcio-ia", url] });
    qc.invalidateQueries({ queryKey: ["parlament-ple-visor", apiBase, sessioId] });
  };
  async function crida(init: RequestInit, ok: string) {
    setFent(true);
    try {
      const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      success(ok);
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(false);
      refresca();
    }
  }
  const post = (body: Record<string, unknown>, ok: string) => crida({ method: "POST", body: JSON.stringify(body) }, ok);
  const revisada = completats.some((v) => v.revisio.versio > 0);

  return (
    <section aria-label="Transcripció pròpia" className="rounded-card border border-border bg-surface shadow-card text-[13px] min-w-0">
      <div className="flex flex-wrap items-start gap-x-12 gap-y-10 px-14 sm:px-16 pt-14 pb-12">
        <span className="w-[32px] h-[32px] rounded-small bg-violet-50 text-violet-700 flex items-center justify-center shrink-0" aria-hidden>
          <AudioLines size={16} />
        </span>
        <div className="flex-1 min-w-[200px]">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            <h3 className="text-[14px] font-semibold text-text-primary">Transcripció pròpia</h3>
            {completats.length > 0 && <TranscripcioOrigen font="propia" estat={revisada ? "corregida" : "crua"} model={completats[0].model} />}
          </div>
          <p className="text-[12px] text-text-secondary mt-3 leading-relaxed max-w-[640px]">
            {d.candidats > 0
              ? `${d.candidats} vídeo${d.candidats === 1 ? "" : "s"} per transcriure amb WhisperX (substitueix la transcripció del Parlament al visor i al cercador).`
              : "Transcripció amb WhisperX; els oradors s'identifiquen amb el Canal, el DSPC, les mencions «té la paraula» i, si es revisa, amb Qwen."}
            {!d.disponible && d.motiu ? ` (${d.motiu})` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6 w-full sm:w-auto">
          {potCorregir && completats.length > 0 && (
            <ActionButton
              size="sm"
              variant="secondary"
              disabled={fent || !qwenOk}
              title={qwenOk ? undefined : d.qwen?.motiu ?? undefined}
              onClick={() => post({ accio: "revisa" }, "Revisió amb Qwen encuada")}
              className="!whitespace-normal !h-auto min-h-[30px] py-5 text-left"
            >
              <Wand2 size={12} aria-hidden className="text-violet-600 shrink-0" /> Corregir i identificar parlants amb Qwen
            </ActionButton>
          )}
          {potTranscriure && d.candidats > 0 && (
            <ActionButton size="sm" loading={fent} onClick={() => post({ accio: "transcriu" }, "Transcripció amb IA encuada")}>
              {!fent && <Sparkles size={12} aria-hidden />} Transcriu amb IA
            </ActionButton>
          )}
        </div>
      </div>
      {d.videos.length > 0 && (
        <ul className="border-t border-border divide-y divide-border" aria-live="polite">
          {d.videos.map((v) => {
            const r = v.revisio;
            const revActiva = r.estat === "PENDENT" || r.estat === "EN_CURS";
            const actiu = esActiu(v.estat);
            const identificats = v.parlants.filter((p) => p.nom).length;
            return (
              <li key={v.id} className="px-14 sm:px-16 py-12 space-y-10 min-w-0">
                <div className="flex flex-wrap items-center gap-x-8 gap-y-6">
                  <span className="text-[13px] font-medium text-text-primary truncate flex-1 min-w-[160px]" title={v.titol}>{v.titol}</span>
                  {v.audioHores !== null && <span className="text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">{v.audioHores} h d&apos;àudio</span>}
                  <StatusBadge size="xs" tone={TO[v.estat] ?? "progress"} dot={actiu}>{esEstatIa(v.estat) ? IA_ESTAT_LABEL[v.estat] : v.estat}</StatusBadge>
                  {r.estat && (
                    <StatusBadge size="xs" tone={REV_TO[r.estat] ?? "progress"} dot={revActiva}>
                      {REV_LABEL[r.estat] ?? r.estat}
                      {r.estat === "APLICADA" ? ` · v${r.versio}` : ""}
                    </StatusBadge>
                  )}
                </div>
                {(actiu || revActiva) && (
                  <div className="rounded-small border border-indigo-100 bg-indigo-50/30 px-12 py-10 space-y-12">
                    {actiu ? (
                      <JobProgress percentatge estat="running" fet={v.progres} total={100} fase={v.fase} label={`Progrés de la transcripció de ${v.titol}`} />
                    ) : (
                      <JobProgress percentatge estat="running" fet={r.progres} total={100} fase={r.fase ?? "Revisant amb Qwen"} label={`Progrés de la revisió amb Qwen de ${v.titol}`} />
                    )}
                    <JobPhases fases={fasesTranscripcio(v.estat, { revisio: r.estat })} label={`Fases de ${v.titol}`} />
                  </div>
                )}
                {v.estat === "ERROR" && v.error && (
                  <p role="alert" className="flex items-start gap-6 rounded-small border border-red-200 bg-red-50 px-10 py-8 text-[12px] text-red-800 break-words">
                    <CircleX size={13} className="text-red-600 shrink-0 mt-[1px]" aria-hidden /> {v.error}
                  </p>
                )}
                {r.error && (
                  <p className="flex items-start gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-900 break-words">
                    <TriangleAlert size={13} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden /> {r.error}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-6">
                  {potCorregir && r.estat === "PROPOSTA" && (
                    <ActionButton size="sm" disabled={fent} onClick={() => setPrevi(v.id)}>
                      <Wand2 size={12} aria-hidden /> Revisa la proposta
                    </ActionButton>
                  )}
                  {potCorregir && v.estat === "COMPLETAT" && !revActiva && r.estat !== "PROPOSTA" && qwenOk && (
                    <ActionButton size="sm" variant="secondary" disabled={fent} onClick={() => post({ accio: "revisa", transcripcioId: v.id }, "Revisió amb Qwen encuada")}>
                      <Wand2 size={12} aria-hidden className="text-violet-600" /> {r.versio > 0 ? "Torna a revisar amb Qwen" : "Revisa amb Qwen"}
                    </ActionButton>
                  )}
                  {potCorregir && v.versions.length > 0 && (
                    <select
                      aria-label={`Versió vigent de ${v.titol}`}
                      className={`${controlCls} !h-[28px] !w-auto max-w-full text-[12px]`}
                      value={r.versio}
                      disabled={fent}
                      onChange={(e) => post({ accio: "versio", transcripcioId: v.id, versio: Number(e.target.value) }, "Versió restaurada")}
                    >
                      <option value={0}>v0 · WhisperX (crua)</option>
                      {v.versions.map((x) => (
                        <option key={x.versio} value={x.versio}>
                          v{x.versio} · {x.origen === "WHISPERX_QWEN" ? "Qwen" : x.origen} · {new Date(x.createdAt).toLocaleDateString("ca-ES")}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="ml-auto flex flex-wrap items-center gap-4">
                    {potCorregir && revActiva && (
                      <ActionButton size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "cancella-revisio", transcripcioId: v.id }, "Revisió cancel·lada")}>
                        Atura la revisió
                      </ActionButton>
                    )}
                    {potTranscriure && actiu && (
                      <ActionButton size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "cancella", transcripcioId: v.id }, "Cancel·lada")} className="!text-red-700 hover:!bg-red-50">
                        Cancel·la
                      </ActionButton>
                    )}
                    {potTranscriure && (v.estat === "COMPLETAT" || v.estat === "ERROR" || v.estat === "CANCELLAT") && (
                      <ActionButton size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "transcriu", forca: true }, "Es tornarà a transcriure")}>
                        <RotateCcw size={12} aria-hidden /> Refés
                      </ActionButton>
                    )}
                  </span>
                </div>
                {v.parlants.length > 0 && (
                  <details className="group rounded-small border border-border">
                    <summary className="flex items-center gap-8 min-h-[36px] px-10 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[12px] text-text-secondary hover:text-text-primary">
                      <ChevronRight size={13} className="text-text-tertiary transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
                      <span className="font-medium text-text-primary">Oradors identificats</span>
                      <span className="tabular-nums">
                        {identificats} de {v.parlants.length}
                      </span>
                      <span className="flex-1 max-w-[120px] h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                        <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(identificats / v.parlants.length) * 100}%` }} />
                      </span>
                    </summary>
                    <ul className="border-t border-border divide-y divide-border">
                      {v.parlants.map((p) => (
                        <li key={p.speaker} className="flex flex-wrap items-center gap-x-10 gap-y-6 px-10 py-8 text-[12px]">
                          <span className="flex items-center gap-8 w-[180px] max-w-full min-w-0">
                            {p.nom ? (
                              <PersonAvatar nom={p.nom} size={26} ring="none" color="#64748b" />
                            ) : (
                              <span className="w-[26px] h-[26px] rounded-full border border-dashed border-slate-300 flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                                <UserRoundSearch size={13} />
                              </span>
                            )}
                            <span className="min-w-0">
                              <span className={`block truncate font-medium ${p.nom ? "text-text-primary" : "text-amber-800"}`}>{p.nom ?? "Sense identificar"}</span>
                              <span className="block text-[11px] text-text-tertiary">{nomParlantIa(p.speaker)}</span>
                            </span>
                          </span>
                          {p.nom && <ConfidenceChip valor={p.confianca} manual={p.manual} metode={p.metode} />}
                          {potCorregir && (
                            <select
                              aria-label={`Orador de ${nomParlantIa(p.speaker)}`}
                              className={`${controlCls} !h-[30px] sm:!w-[260px] sm:ml-auto text-[12px]`}
                              value={p.manual ? p.codi ?? "" : ""}
                              disabled={fent}
                              onChange={(e) => crida({ method: "PATCH", body: JSON.stringify({ transcripcioId: v.id, speaker: p.speaker, codi: e.target.value || null }) }, "Orador corregit")}
                            >
                              <option value="">{p.manual ? "Treu la correcció" : p.nom ? `Automàtic: ${p.nom}` : "Tria qui parla…"}</option>
                              {d.persones.map((x) => <option key={x.codi} value={x.codi}>{x.nom}</option>)}
                            </select>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {previ && <PrevisualitzacioModal url={url} transcripcioId={previ} onClose={() => setPrevi(null)} onFet={refresca} />}
    </section>
  );
}
