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
import { Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { IA_ESTAT_LABEL, esActiu, esEstatIa, nomParlantIa } from "@/lib/parlament-transcripcio-ia-estats";
import { useParlament } from "../ParlamentContext";
import { ConfidenceChip, CorrectionDiff, Meter, Modal, StatusBadge, TranscripcioOrigen, deTrosDiff, type Tone } from "../ui";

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
        <p className="text-[13px] text-text-secondary">{q.isError ? (q.error as Error).message : "Carregant la proposta…"}</p>
      ) : (
        <div className="space-y-16 text-[13px]">
          <p className="text-[12px] text-text-secondary">
            {p.model} · {p.trossos} trossos{p.trossosFallits ? ` (${p.trossosFallits} sense resposta)` : ""} · {p.canvis.length} segments corregits · {p.parlants.length} veus identificades
            {p.segmentsParlant ? ` · ${p.segmentsParlant} segments reatribuïts` : ""}
            {p.rebutjades ? ` · ${p.rebutjades} suggeriments descartats per validació` : ""}. Desmarca el que no vulguis aplicar; la transcripció crua de WhisperX es conserva.
          </p>
          {p.parlants.length > 0 && (
            <div className="space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-tertiary">Parlants</p>
              <ul className="space-y-4">
                {p.parlants.map((x) => (
                  <li key={x.speaker} className="flex flex-wrap items-center gap-8 text-[12px]">
                    <input type="checkbox" aria-label={`Aplica ${nomParlantIa(x.speaker)}`} checked={!exclP.has(x.speaker)} onChange={() => toggle(exclP, x.speaker, setExclP)} />
                    <span className="w-[72px] text-text-tertiary">{nomParlantIa(x.speaker)}</span>
                    <span className="text-text-secondary line-through decoration-slate-300">{x.abans ?? "sense identificar"}</span>
                    <span aria-hidden>→</span>
                    <span className="font-medium text-text-primary">{x.despres ?? "?"}</span>
                    <ConfidenceChip valor={x.confianca} metode="QWEN" />
                    {x.motiu && <span className="text-text-tertiary truncate max-w-[320px]" title={x.motiu}>{x.motiu}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.canvis.length > 0 && (
            <div className="space-y-8">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-tertiary">Correccions de text</p>
              <ul className="space-y-10 max-h-[50vh] overflow-y-auto pr-4">
                {p.canvis.map((c) => (
                  <li key={c.i} className="space-y-4">
                    <label className="flex items-center gap-8 text-[11px] text-text-tertiary">
                      <input type="checkbox" checked={!excl.has(c.i)} onChange={() => toggle(excl, c.i, setExcl)} />
                      #{c.i} · {hhmmss(c.inici)} · {nomParlantIa(c.speaker)}
                    </label>
                    <CorrectionDiff original={c.abans} corregit={c.despres} ops={deTrosDiff(c.diff)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {p.avisos.length > 0 && <p className="text-[12px] text-amber-700">{p.avisos.join(" · ")}</p>}
          <div className="flex flex-wrap justify-end gap-8">
            <Button variant="ghost" size="sm" disabled={fent} onClick={() => envia({ accio: "descarta", transcripcioId }, "Proposta descartada")}>Descarta</Button>
            <Button
              size="sm"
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
            </Button>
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
    <div className="rounded-medium border border-border bg-surface p-12 space-y-10 text-[13px]">
      <div className="flex flex-wrap items-center gap-8">
        <Sparkles size={15} className="text-text-tertiary" aria-hidden />
        <span className="font-medium text-text-primary">Transcripció pròpia</span>
        {completats.length > 0 && <TranscripcioOrigen font="propia" estat={revisada ? "corregida" : "crua"} model={completats[0].model} />}
        <span className="text-[12px] text-text-secondary flex-1 min-w-[200px]">
          {d.candidats > 0
            ? `${d.candidats} vídeo${d.candidats === 1 ? "" : "s"} per transcriure amb WhisperX (substitueix la transcripció del Parlament al visor i al cercador).`
            : "Transcripció amb WhisperX; els oradors s'identifiquen amb el Canal, el DSPC, les mencions «té la paraula» i, si es revisa, amb Qwen."}
          {!d.disponible && d.motiu ? ` (${d.motiu})` : ""}
        </span>
        {potTranscriure && d.candidats > 0 && (
          <Button size="sm" loading={fent} onClick={() => post({ accio: "transcriu" }, "Transcripció amb IA encuada")}>
            Transcriu amb IA
          </Button>
        )}
        {potCorregir && completats.length > 0 && (
          <Button size="sm" variant="secondary" disabled={fent || !qwenOk} title={qwenOk ? undefined : d.qwen?.motiu ?? undefined} onClick={() => post({ accio: "revisa" }, "Revisió amb Qwen encuada")}>
            <Wand2 size={13} aria-hidden className="mr-6" /> Corregir i identificar parlants amb Qwen
          </Button>
        )}
      </div>
      {d.videos.map((v) => {
        const r = v.revisio;
        const revActiva = r.estat === "PENDENT" || r.estat === "EN_CURS";
        return (
          <div key={v.id} className="space-y-6 border-t border-border pt-8">
            <div className="flex flex-wrap items-center gap-8">
              <span className="text-text-primary truncate flex-1 min-w-0">{v.titol}</span>
              {v.audioHores !== null && <span className="text-[12px] text-text-tertiary tabular-nums">{v.audioHores} h</span>}
              <StatusBadge tone={TO[v.estat] ?? "progress"} dot={esActiu(v.estat)}>{esEstatIa(v.estat) ? IA_ESTAT_LABEL[v.estat] : v.estat}</StatusBadge>
              {r.estat && <StatusBadge tone={REV_TO[r.estat] ?? "progress"} dot={revActiva}>{REV_LABEL[r.estat] ?? r.estat}{r.estat === "APLICADA" ? ` · v${r.versio}` : ""}</StatusBadge>}
              {potTranscriure && esActiu(v.estat) && (
                <Button size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "cancella", transcripcioId: v.id }, "Cancel·lada")}>Cancel·la</Button>
              )}
              {potTranscriure && (v.estat === "COMPLETAT" || v.estat === "ERROR" || v.estat === "CANCELLAT") && (
                <Button size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "transcriu", forca: true }, "Es tornarà a transcriure")}>Refés</Button>
              )}
              {potCorregir && revActiva && (
                <Button size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "cancella-revisio", transcripcioId: v.id }, "Revisió cancel·lada")}>Atura la revisió</Button>
              )}
              {potCorregir && r.estat === "PROPOSTA" && (
                <Button size="sm" disabled={fent} onClick={() => setPrevi(v.id)}>Revisa la proposta</Button>
              )}
              {potCorregir && v.estat === "COMPLETAT" && !revActiva && r.estat !== "PROPOSTA" && qwenOk && (
                <Button size="sm" variant="ghost" disabled={fent} onClick={() => post({ accio: "revisa", transcripcioId: v.id }, "Revisió amb Qwen encuada")}>
                  {r.versio > 0 ? "Torna a revisar amb Qwen" : "Revisa amb Qwen"}
                </Button>
              )}
              {potCorregir && v.versions.length > 0 && (
                <select
                  aria-label={`Versió vigent de ${v.titol}`}
                  className="border border-border rounded-small bg-surface px-6 py-3 text-[12px]"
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
            </div>
            {esActiu(v.estat) && (
              <div className="space-y-4">
                <Meter value={v.progres} label={`Progrés de la transcripció de ${v.titol}`} />
                {v.fase && <p className="text-[12px] text-text-secondary">{v.fase}</p>}
              </div>
            )}
            {revActiva && (
              <div className="space-y-4">
                <Meter value={r.progres} label={`Progrés de la revisió amb Qwen de ${v.titol}`} />
                {r.fase && <p className="text-[12px] text-text-secondary">{r.fase}</p>}
              </div>
            )}
            {v.estat === "ERROR" && v.error && <p className="text-[12px] text-red-700">{v.error}</p>}
            {r.error && <p className="text-[12px] text-amber-700">{r.error}</p>}
            {v.parlants.length > 0 && (
              <details>
                <summary className="cursor-pointer text-[12px] text-text-secondary">Oradors identificats ({v.parlants.filter((p) => p.nom).length}/{v.parlants.length})</summary>
                <ul className="mt-6 space-y-4">
                  {v.parlants.map((p) => (
                    <li key={p.speaker} className="flex flex-wrap items-center gap-8 text-[12px]">
                      <span className="w-[80px] text-text-tertiary">{nomParlantIa(p.speaker)}</span>
                      {potCorregir ? (
                        <select
                          aria-label={`Orador de ${nomParlantIa(p.speaker)}`}
                          className="border border-border rounded-small bg-surface px-6 py-3 max-w-[260px]"
                          value={p.manual ? p.codi ?? "" : ""}
                          disabled={fent}
                          onChange={(e) => crida({ method: "PATCH", body: JSON.stringify({ transcripcioId: v.id, speaker: p.speaker, codi: e.target.value || null }) }, "Orador corregit")}
                        >
                          <option value="">{p.manual ? "Treu la correcció" : p.nom ? `Automàtic: ${p.nom}` : "Sense identificar"}</option>
                          {d.persones.map((x) => <option key={x.codi} value={x.codi}>{x.nom}</option>)}
                        </select>
                      ) : (
                        <span className="text-text-primary">{p.nom ?? "Sense identificar"}</span>
                      )}
                      {p.nom && <ConfidenceChip valor={p.confianca} manual={p.manual} metode={p.metode} />}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        );
      })}
      {previ && <PrevisualitzacioModal url={url} transcripcioId={previ} onClose={() => setPrevi(null)} onFet={refresca} />}
    </div>
  );
}
