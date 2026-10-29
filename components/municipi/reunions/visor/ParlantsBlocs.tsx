"use client";

/**
 * Pestanya «Parlants i blocs» de la reunió:
 *
 *  1. Veus detectades: una fila ampla per veu (mostra de 8 s, selector de
 *     participant i xips de bloc de la persona assignada).
 *  2. Blocs: tauler de columnes (arrossegar o «Mou a…»), colors de PALETA_BLOCS,
 *     «Suggereix blocs» (Nosaltres, Govern, Oposició, Externs) i temps per bloc.
 *     Els canvis són un esborrany fins que es desen (PUT /grups).
 *  3. Participants: tipus, bàndol, assistència i veus assignades.
 *
 * Exemple: 4 persones → 2 blocs de 2 («Govern» i «Nosaltres»).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRightLeft, Check, GripVertical, Layers, MoreHorizontal, Pencil, Plus, Sparkles, Trash2, UserCheck, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, IconButton, MenuItem, MenuLabel, Modal, Popover, controlCls } from "@/components/municipi/tauler/ui";
import { BarraProgres } from "@/components/municipi/plens/ui";
import { useGrups, useGrupsIndex, type GrupsIndex } from "@/components/municipi/plens/useGrups";
import { formatTemps } from "@/lib/municipi-plens";
import {
  ASSISTENCIES, BANDOL_COLOR, BANDOL_LABEL, PALETA_BLOCS, TIPUS_PARTICIPANT_LABEL, calcularEstadistiques, suggerirGrups, veusDetectades,
  type Bandol, type GravacioResum, type GrupParlants, type ParticipantInput, type ParticipantReunio,
} from "@/lib/municipi-reunions";
import { AvatarParticipant, COLOR_NEUTRE, subtitolParticipant } from "./AvatarParticipant";
import { ParlantFila, type ControlMostres } from "./IdentificacioPanel";
import type { ValorParticipant } from "./ParticipantPicker";
import { useMostraAudio } from "./ReproductorAudio";
import { missatgeError, useReunioApi, useTranscripcioMutacions, useTranscripcioReunio } from "./useTranscripcioReunio";

export interface ParlantsBlocsProps {
  slug: string;
  reunioId: string;
  participants: ParticipantReunio[];
  grups: GrupParlants[];
  potEditar: boolean;
  onCanvi?: () => void;
  /** Gravació (per a les veus detectades i les mostres d'àudio) */
  gravacio?: GravacioResum | null;
  dataReunio?: string | null;
}

interface BlocEsborrany {
  /** id del grup desat o clau temporal (n_xxxx) */
  key: string;
  id?: string;
  nom: string;
  color: string;
  bandol: Bandol | null;
}

interface Esborrany {
  blocs: BlocEsborrany[];
  /** participantId → key del bloc (null = sense bloc) */
  assignacio: Record<string, string | null>;
}

const MAX_BLOCS = 12;
const SENSE_BLOC = "__sense";

const ASSISTENCIA_LABEL: Record<(typeof ASSISTENCIES)[number], string> = {
  PRESENT: "Hi va assistir",
  PARCIAL: "Hi va ser una part",
  ABSENT: "No hi va assistir",
  DESCONEGUDA: "Sense indicar",
};

function novaClau() {
  return `n_${Math.random().toString(36).slice(2, 8)}`;
}

function colorLliure(blocs: BlocEsborrany[]): string {
  return PALETA_BLOCS.find((c) => !blocs.some((b) => b.color.toLowerCase() === c.toLowerCase())) ?? PALETA_BLOCS[blocs.length % PALETA_BLOCS.length];
}

function pctText(x: number): string {
  return `${String(Math.round(x)).replace(".", ",")} %`;
}

function esborranyDe(grups: GrupParlants[], participants: ParticipantReunio[]): Esborrany {
  const ordenats = [...grups].sort((a, b) => a.ordre - b.ordre);
  const ids = new Set(ordenats.map((g) => g.id));
  return {
    blocs: ordenats.map((g) => ({ key: g.id, id: g.id, nom: g.nom, color: g.color, bandol: g.bandol })),
    assignacio: Object.fromEntries(participants.map((p) => [p.id, p.grupParlantsId && ids.has(p.grupParlantsId) ? p.grupParlantsId : null])),
  };
}

export function ParlantsBlocs({ reunioId, participants: participantsProp, grups, potEditar, onCanvi, gravacio = null, dataReunio = null }: ParlantsBlocsProps) {
  const { success: toastOk, error: toastError } = useToast();
  const api = useReunioApi(reunioId);
  const grupsQ = useGrups();
  const index = useGrupsIndex(grupsQ.data);
  const dataRef = useMemo(() => (dataReunio ? new Date(dataReunio) : null), [dataReunio]);
  const transcrita = gravacio?.estat === "COMPLETAT";
  const tq = useTranscripcioReunio(reunioId, transcrita);
  const dades = tq.data ?? null;
  const { patch, creaParticipant, desaGrups, actualitzaParticipant } = useTranscripcioMutacions(reunioId);
  const mostra = useMostraAudio(transcrita && gravacio?.audioDisponible ? `${api}/audio` : null);
  const mostres: ControlMostres = useMemo(
    () => ({ clip: mostra.clip, temps: mostra.temps, play: mostra.playClip, stop: mostra.stop, disponible: !!gravacio?.audioDisponible && !mostra.error }),
    [mostra.clip, mostra.temps, mostra.playClip, mostra.stop, mostra.error, gravacio?.audioDisponible],
  );

  // Participants creats aquí: visibles abans que el pare torni a carregar
  const [extres, setExtres] = useState<ParticipantReunio[]>([]);
  const participants = useMemo(() => {
    const ids = new Set(participantsProp.map((p) => p.id));
    return [...participantsProp, ...extres.filter((p) => !ids.has(p.id))];
  }, [participantsProp, extres]);
  const perId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);

  // Esborrany dels blocs (null = el que hi ha desat)
  const [local, setLocal] = useState<Esborrany | null>(null);
  const [brut, setBrut] = useState(false);
  useEffect(() => {
    if (!brut) setLocal(null);
    // Quan el pare torna amb les dades desades, l'esborrany ja no cal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grups, participantsProp]);
  const desat = useMemo(() => esborranyDe(grups, participants), [grups, participants]);
  const actual = local ?? desat;
  const blocDe = (pid: string) => actual.assignacio[pid] ?? null;

  const [avis, setAvis] = useState("");
  const modifica = useCallback(
    (fn: (e: Esborrany) => Esborrany, missatge?: string) => {
      setLocal((l) => fn(l ?? desat));
      setBrut(true);
      if (missatge) setAvis(missatge);
    },
    [desat],
  );

  const mou = useCallback(
    (pid: string, key: string | null) => {
      const p = perId.get(pid);
      const b = key ? actual.blocs.find((x) => x.key === key) : null;
      modifica((e) => ({ ...e, assignacio: { ...e.assignacio, [pid]: key } }), p ? `${p.nom} mogut a ${b ? b.nom : "Sense bloc"}` : undefined);
    },
    [perId, actual.blocs, modifica],
  );

  const nouBloc = useCallback(
    (amb?: string) => {
      if (actual.blocs.length >= MAX_BLOCS) return;
      const key = novaClau();
      modifica(
        (e) => ({
          blocs: [...e.blocs, { key, nom: `Bloc ${e.blocs.length + 1}`, color: colorLliure(e.blocs), bandol: null }],
          assignacio: amb ? { ...e.assignacio, [amb]: key } : e.assignacio,
        }),
        "Bloc nou creat",
      );
      return key;
    },
    [actual.blocs.length, modifica],
  );

  // Estadístiques per participant (el temps no depèn dels blocs)
  const stats = useMemo(
    () => (dades?.transcripcio ? calcularEstadistiques(dades.transcripcio, dades.parlantsParticipants, dades.segmentsParticipants, participants) : null),
    [dades, participants],
  );
  const segonsDe = useMemo(() => new Map((stats?.perParticipant ?? []).map((e) => [e.participantId, e.segons])), [stats]);
  const totalParlat = stats?.segonsParlats ?? 0;
  const veus = useMemo(() => (dades?.transcripcio?.diaritzat ? veusDetectades(dades.transcripcio.segments) : []), [dades]);
  const veusPer = useMemo(() => {
    const m = new Map<string, number>();
    for (const pid of Object.values(dades?.parlantsParticipants ?? {})) m.set(pid, (m.get(pid) ?? 0) + 1);
    return m;
  }, [dades]);

  const creaPersona = useCallback(
    async (input: ParticipantInput) => {
      try {
        const p = await creaParticipant.mutateAsync(input);
        setExtres((xs) => [...xs.filter((x) => x.id !== p.id), p]);
        onCanvi?.();
        if (!participantsProp.some((x) => x.id === p.id)) toastOk(`${p.nom} s'ha afegit als participants`);
        return p;
      } catch (e) {
        toastError(missatgeError(e, "No s'ha pogut afegir la persona"));
        throw e;
      }
    },
    [creaParticipant, onCanvi, participantsProp, toastOk, toastError],
  );

  const assignaVeu = useCallback(
    async (speaker: string, v: ValorParticipant) => {
      const m = speaker.match(/(\d+)$/);
      const etiqueta = m ? `Parlant ${parseInt(m[1], 10) + 1}` : speaker;
      try {
        await patch.mutateAsync({ parlants: { [speaker]: v || null } });
        const p = v ? perId.get(v) : undefined;
        toastOk(p ? `${etiqueta} és ${p.nom}` : `${etiqueta} ja no té ningú assignat`);
      } catch (e) {
        toastError(missatgeError(e, "No s'ha pogut desar l'assignació"));
      }
    },
    [patch, perId, toastOk, toastError],
  );

  async function desa(e: Esborrany = actual, missatge = "Blocs desats") {
    try {
      const r = await desaGrups.mutateAsync({
        grups: e.blocs.map((b) => (b.id ? { id: b.id, nom: b.nom.trim() || "Bloc", color: b.color, bandol: b.bandol } : { clau: b.key, nom: b.nom.trim() || "Bloc", color: b.color, bandol: b.bandol })),
        assignacio: Object.fromEntries(participants.map((p) => [p.id, e.assignacio[p.id] ?? null])),
      });
      // Converteix les claus temporals als ids desats mentre el pare torna a carregar
      const idDe = new Map<string, string>();
      e.blocs.forEach((b, i) => {
        const g = r.grups.find((x) => x.id === b.id) ?? r.grups.find((x) => x.nom === (b.nom.trim() || "Bloc")) ?? r.grups[i];
        if (g) idDe.set(b.key, g.id);
      });
      setLocal({
        blocs: e.blocs.map((b) => ({ ...b, key: idDe.get(b.key) ?? b.key, id: idDe.get(b.key) ?? b.id })),
        assignacio: Object.fromEntries(Object.entries(e.assignacio).map(([pid, k]) => [pid, k ? idDe.get(k) ?? k : null])),
      });
      setBrut(false);
      onCanvi?.();
      toastOk(missatge);
    } catch (err) {
      toastError(missatgeError(err, "No s'han pogut desar els blocs"));
    }
  }

  function descarta() {
    setLocal(null);
    setBrut(false);
    setAvis("Canvis descartats");
  }

  // Assistència desada (fins que el pare torna a carregar els participants)
  const [assistencia, setAssistencia] = useState<Record<string, (typeof ASSISTENCIES)[number]>>({});
  useEffect(() => setAssistencia({}), [participantsProp]);

  const [suggereix, setSuggereix] = useState(false);
  const proposta = useMemo(() => suggerirGrups(participants), [participants]);

  async function aplicaSuggeriment() {
    const keyDe = new Map(proposta.grups.map((g) => [g.clau, novaClau()]));
    const e: Esborrany = {
      blocs: proposta.grups.map((g) => ({ key: keyDe.get(g.clau)!, nom: g.nom, color: g.color, bandol: g.bandol })),
      assignacio: Object.fromEntries(Object.entries(proposta.assignacio).map(([pid, c]) => [pid, c ? keyDe.get(c) ?? null : null])),
    };
    setLocal(e);
    setSuggereix(false);
    await desa(e, "Blocs suggerits aplicats");
  }

  const identificades = veus.filter((v) => perId.has(dades?.parlantsParticipants[v.speaker] ?? "")).length;

  return (
    <div className="space-y-16">
      <p className="sr-only" role="status" aria-live="polite">
        {avis}
      </p>

      {/* 1. Veus detectades */}
      {transcrita && (
        <section aria-labelledby="pb-veus-titol" className="bg-surface border border-border rounded-card shadow-card">
          <header className="flex flex-wrap items-center gap-x-12 gap-y-6 px-12 sm:px-16 py-12 border-b border-border">
            <UserCheck size={15} className="text-text-tertiary" aria-hidden />
            <h3 id="pb-veus-titol" className="text-[15px] font-semibold text-text-primary">
              Veus detectades <span className="text-[12px] font-semibold tabular-nums text-text-tertiary">· {veus.length}</span>
            </h3>
            {veus.length > 0 && (
              <div className="flex items-center gap-8 ml-auto w-full sm:w-[220px]">
                <span className={`text-[12px] font-semibold tabular-nums whitespace-nowrap ${identificades === veus.length ? "text-emerald-700" : "text-text-secondary"}`}>
                  {identificades} de {veus.length}
                </span>
                <BarraProgres value={veus.length ? (identificades / veus.length) * 100 : 0} label="Veus identificades" barCls="bg-emerald-500" height={6} />
              </div>
            )}
          </header>
          {tq.isLoading ? (
            <div className="p-16 space-y-8" aria-busy="true" aria-label="Carregant les veus">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[56px] rounded-small bg-slate-100 animate-pulse motion-reduce:animate-none" />
              ))}
            </div>
          ) : tq.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-8 px-16 py-12 text-[13px] text-red-800">
              <AlertTriangle size={14} aria-hidden /> No s&apos;han pogut carregar les veus.
              <ActionButton size="sm" variant="secondary" onClick={() => tq.refetch()} loading={tq.isFetching}>
                Torna-ho a provar
              </ActionButton>
            </div>
          ) : veus.length === 0 ? (
            <EmptyState compact icon={<Users size={16} />} title="La transcripció no té veus separades" text="Assigna els torns a cada persona des de la pestanya «Reunió» amb «Selecciona»." />
          ) : (
            <ul className="divide-y divide-border">
              {veus.map((v) => {
                const pid = dades?.parlantsParticipants[v.speaker];
                const p = pid ? perId.get(pid) ?? null : null;
                return (
                  <ParlantFila
                    key={v.speaker}
                    ampla
                    veu={v}
                    participant={p}
                    participants={participants}
                    index={index}
                    dataRef={dataRef}
                    mostres={mostres}
                    onAssigna={assignaVeu}
                    onCrea={creaPersona}
                    desant={patch.isPending}
                    potEditar={potEditar}
                    extra={
                      p && (actual.blocs.length > 0 || potEditar) ? (
                        <BlocChips participant={p} blocs={actual.blocs} valor={blocDe(p.id)} onTria={(k) => mou(p.id, k)} onNou={potEditar ? () => nouBloc(p.id) : undefined} disabled={!potEditar} />
                      ) : null
                    }
                  />
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* 2. Blocs */}
      <section aria-labelledby="pb-blocs-titol" className="bg-surface border border-border rounded-card shadow-card">
        <header className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-12 border-b border-border">
          <Layers size={15} className="text-text-tertiary" aria-hidden />
          <div className="mr-auto min-w-0">
            <h3 id="pb-blocs-titol" className="text-[15px] font-semibold text-text-primary">
              Blocs <span className="text-[12px] font-semibold tabular-nums text-text-tertiary">· {actual.blocs.length}</span>
            </h3>
            <p className="text-[12px] text-text-secondary">Agrupa les persones per comparar el temps i les posicions de cada bloc: per exemple, 4 persones en 2 blocs de 2.</p>
          </div>
          {potEditar && (
            <div className="flex flex-wrap items-center gap-6 w-full sm:w-auto">
              <ActionButton size="bar" variant="secondary" onClick={() => setSuggereix(true)} disabled={participants.length === 0 || desaGrups.isPending} className="flex-1 sm:flex-none">
                <Sparkles size={14} aria-hidden /> Suggereix blocs
              </ActionButton>
              <ActionButton size="bar" variant="secondary" onClick={() => nouBloc()} disabled={actual.blocs.length >= MAX_BLOCS} title={actual.blocs.length >= MAX_BLOCS ? `Màxim ${MAX_BLOCS} blocs` : undefined} className="flex-1 sm:flex-none">
                <Plus size={14} aria-hidden /> Nou bloc
              </ActionButton>
            </div>
          )}
        </header>

        <div className="p-12 sm:p-16 space-y-16">
          {participants.length === 0 ? (
            <EmptyState compact icon={<Users size={16} />} title="Encara no hi ha participants" text="Afegeix-los a la fitxa o identifica les veus de la transcripció per poder-los agrupar." />
          ) : (
            <TaulerBlocs
              blocs={actual.blocs}
              participants={participants}
              blocDe={blocDe}
              index={index}
              dataRef={dataRef}
              segonsDe={segonsDe}
              totalParlat={totalParlat}
              potEditar={potEditar}
              onMou={mou}
              onNouBloc={nouBloc}
              onCanviaBloc={(key, canvi) => modifica((e) => ({ ...e, blocs: e.blocs.map((b) => (b.key === key ? { ...b, ...canvi } : b)) }))}
              onEliminaBloc={(key) => {
                const b = actual.blocs.find((x) => x.key === key);
                modifica(
                  (e) => ({ blocs: e.blocs.filter((x) => x.key !== key), assignacio: Object.fromEntries(Object.entries(e.assignacio).map(([pid, k]) => [pid, k === key ? null : k])) }),
                  b ? `Bloc «${b.nom}» eliminat` : undefined,
                );
              }}
            />
          )}

          {stats && actual.blocs.length > 0 && <BarraBlocs blocs={actual.blocs} participants={participants} blocDe={blocDe} segonsDe={segonsDe} total={totalParlat} senseId={stats.noIdentificat.segons} />}

          {brut && potEditar && (
            <div className="sticky bottom-[76px] lg:bottom-16 z-20 flex flex-wrap items-center gap-8 rounded-card border border-amber-200 bg-amber-50 px-12 py-8 shadow-card-md">
              <span className="text-[13px] font-semibold text-amber-900 mr-auto">Tens canvis als blocs sense desar</span>
              <ActionButton size="sm" variant="ghost" onClick={descarta} disabled={desaGrups.isPending}>
                Descarta
              </ActionButton>
              <ActionButton size="sm" onClick={() => void desa()} loading={desaGrups.isPending}>
                {!desaGrups.isPending && <Check size={13} aria-hidden />} Desa els blocs
              </ActionButton>
            </div>
          )}
        </div>
      </section>

      {/* 3. Participants */}
      <section aria-labelledby="pb-participants-titol" className="bg-surface border border-border rounded-card shadow-card">
        <header className="flex items-center gap-8 px-12 sm:px-16 py-12 border-b border-border">
          <Users size={15} className="text-text-tertiary" aria-hidden />
          <h3 id="pb-participants-titol" className="text-[15px] font-semibold text-text-primary">
            Participants <span className="text-[12px] font-semibold tabular-nums text-text-tertiary">· {participants.length}</span>
          </h3>
        </header>
        {participants.length === 0 ? (
          <EmptyState compact icon={<Users size={16} />} title="Encara no hi ha participants" text="Afegeix-los a la fitxa de la reunió." />
        ) : (
          <ul className="divide-y divide-border">
            {participants.map((p) => {
              const nVeus = veusPer.get(p.id) ?? 0;
              const seg = segonsDe.get(p.id) ?? 0;
              return (
                <li key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-8 sm:gap-12 px-12 sm:px-16 py-10">
                  <div className="flex items-center gap-10 min-w-0 flex-1">
                    <AvatarParticipant participant={p} index={index} dataRef={dataRef} size={30} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-text-primary truncate">{p.nom}</span>
                      <span className="block text-[11px] text-text-secondary truncate">{subtitolParticipant(p, index, dataRef)}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-6 sm:justify-end">
                    <span className="inline-flex items-center h-[22px] px-8 rounded-pill border border-border bg-background text-[11px] font-medium text-text-secondary">{TIPUS_PARTICIPANT_LABEL[p.tipus]}</span>
                    <span className="inline-flex items-center gap-4 h-[22px] px-8 rounded-pill border border-border bg-surface text-[11px] font-semibold text-text-secondary">
                      <span className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: BANDOL_COLOR[p.bandol] }} aria-hidden />
                      {BANDOL_LABEL[p.bandol]}
                    </span>
                    {transcrita && (
                      <span className="text-[11px] text-text-secondary tabular-nums">
                        {nVeus === 0 ? "cap veu" : `${nVeus} ${nVeus === 1 ? "veu" : "veus"}`}
                        {seg > 0 && ` · ${formatTemps(seg)}`}
                      </span>
                    )}
                    {potEditar ? (
                      <label className="min-w-0">
                        <span className="sr-only">Assistència de {p.nom}</span>
                        <select
                          value={assistencia[p.id] ?? p.assistencia}
                          disabled={actualitzaParticipant.isPending}
                          onChange={async (e) => {
                            const valor = e.target.value as (typeof ASSISTENCIES)[number];
                            const abans = assistencia[p.id];
                            setAssistencia((a) => ({ ...a, [p.id]: valor }));
                            try {
                              await actualitzaParticipant.mutateAsync({ id: p.id, assistencia: valor });
                              onCanvi?.();
                            } catch (err) {
                              setAssistencia((a) => {
                                const n = { ...a };
                                if (abans) n[p.id] = abans;
                                else delete n[p.id];
                                return n;
                              });
                              toastError(missatgeError(err, "No s'ha pogut desar l'assistència"));
                            }
                          }}
                          className={`${controlCls} h-[32px] w-auto pr-24 text-[12px]`}
                        >
                          {ASSISTENCIES.map((a) => (
                            <option key={a} value={a}>
                              {ASSISTENCIA_LABEL[a]}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <span className="text-[11px] text-text-secondary">{ASSISTENCIA_LABEL[p.assistencia]}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Modal open={suggereix} onClose={() => setSuggereix(false)} title="Suggereix blocs" subtitle="A partir del bàndol de cada participant: Nosaltres, Govern, Oposició i Externs." width={480}>
        <div className="space-y-12">
          {proposta.grups.length === 0 ? (
            <p className="text-[13px] text-text-secondary">No hi ha participants per agrupar.</p>
          ) : (
            <ul className="space-y-8">
              {proposta.grups.map((g) => {
                const membres = participants.filter((p) => proposta.assignacio[p.id] === g.clau);
                return (
                  <li key={g.clau} className="flex items-start gap-8 rounded-small border border-border px-10 py-8" style={{ borderLeft: `3px solid ${g.color}` }}>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-text-primary">
                        {g.nom} <span className="font-normal text-text-tertiary tabular-nums">({membres.length})</span>
                      </span>
                      <span className="block text-[12px] text-text-secondary">{membres.map((m) => m.nom).join(", ")}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {actual.blocs.length > 0 && (
            <p className="flex items-start gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-8">
              <AlertTriangle size={13} className="mt-[1px] shrink-0" aria-hidden /> Substituirà els blocs actuals ({actual.blocs.map((b) => b.nom).join(", ")}).
            </p>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
            <ActionButton variant="secondary" onClick={() => setSuggereix(false)}>
              Cancel·la
            </ActionButton>
            <ActionButton onClick={() => void aplicaSuggeriment()} loading={desaGrups.isPending} disabled={proposta.grups.length === 0}>
              {!desaGrups.isPending && <Check size={14} aria-hidden />} Aplica-ho
            </ActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ─── Xips de bloc ────────────────────────────────────────────────────────────

/** Alternativa accessible i mòbil a arrossegar: un radiogroup de blocs per persona. */
export function BlocChips({
  participant,
  blocs,
  valor,
  onTria,
  onNou,
  disabled = false,
}: {
  participant: Pick<ParticipantReunio, "nom">;
  blocs: Array<Pick<BlocEsborrany, "key" | "nom" | "color">>;
  valor: string | null;
  onTria: (key: string | null) => void;
  onNou?: () => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const opcions: Array<{ key: string | null; nom: string; color: string | null }> = [{ key: null, nom: "Sense bloc", color: null }, ...blocs.map((b) => ({ key: b.key, nom: b.nom, color: b.color }))];
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const radios = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("[role='radio']") ?? []);
    const i = radios.findIndex((r) => r === document.activeElement);
    const seg = radios[(i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + radios.length) % radios.length];
    seg?.focus();
    seg?.click();
  };
  return (
    <div className="flex items-center gap-6 min-w-0">
      <span className="text-[11px] font-semibold text-text-secondary shrink-0">Bloc:</span>
      <div ref={ref} role="radiogroup" aria-label={`Bloc de ${participant.nom}`} onKeyDown={onKeyDown} className="flex items-center gap-6 overflow-x-auto -my-2 py-2 min-w-0">
        {opcions.map((o) => {
          const on = valor === o.key;
          return (
            <button
              key={o.key ?? SENSE_BLOC}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={disabled}
              onClick={() => !on && onTria(o.key)}
              style={on && o.color ? { borderColor: o.color, backgroundColor: `${o.color}1a` } : undefined}
              className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                on ? (o.color ? "font-semibold text-text-primary" : "border-slate-400 bg-slate-100 font-semibold text-text-primary") : "border-border bg-surface text-text-secondary hover:text-text-primary hover:border-slate-300"
              }`}
            >
              <span className={`w-[9px] h-[9px] rounded-[2px] shrink-0 ${o.color ? "" : "border border-dashed border-slate-400"}`} style={o.color ? { backgroundColor: o.color } : undefined} aria-hidden />
              {o.nom}
            </button>
          );
        })}
        {onNou && blocs.length < MAX_BLOCS && (
          <button
            type="button"
            onClick={onNou}
            aria-label={`Crea un bloc nou amb ${participant.nom}`}
            title="Bloc nou"
            className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-pill border border-dashed border-slate-300 text-text-tertiary hover:text-brand hover:border-brand/50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Plus size={14} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Tauler de blocs ─────────────────────────────────────────────────────────

function TaulerBlocs({
  blocs,
  participants,
  blocDe,
  index,
  dataRef,
  segonsDe,
  totalParlat,
  potEditar,
  onMou,
  onNouBloc,
  onCanviaBloc,
  onEliminaBloc,
}: {
  blocs: BlocEsborrany[];
  participants: ParticipantReunio[];
  blocDe: (pid: string) => string | null;
  index: GrupsIndex;
  dataRef: Date | null;
  segonsDe: Map<string, number>;
  totalParlat: number;
  potEditar: boolean;
  onMou: (pid: string, key: string | null) => void;
  onNouBloc: () => void;
  onCanviaBloc: (key: string, canvi: Partial<Pick<BlocEsborrany, "nom" | "color">>) => void;
  onEliminaBloc: (key: string) => void;
}) {
  const [sobre, setSobre] = useState<string | null>(null);
  const [aEliminar, setAEliminar] = useState<BlocEsborrany | null>(null);
  const columnes: Array<{ key: string | null; bloc: BlocEsborrany | null }> = [{ key: null, bloc: null }, ...blocs.map((b) => ({ key: b.key, bloc: b }))];
  const membresDe = (key: string | null) => participants.filter((p) => blocDe(p.id) === key);

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-10 sm:gap-12 sm:overflow-x-auto sm:pb-4 -mx-2 px-2">
        {columnes.map(({ key, bloc }) => {
          const membres = membresDe(key);
          const segons = membres.reduce((s, p) => s + (segonsDe.get(p.id) ?? 0), 0);
          const pct = totalParlat ? (segons / totalParlat) * 100 : 0;
          const clauCol = key ?? SENSE_BLOC;
          if (!bloc && membres.length === 0 && blocs.length > 0) return null; // «Sense bloc» buit: no cal la columna
          return (
            <div
              key={clauCol}
              role="group"
              aria-label={bloc ? `Bloc ${bloc.nom}` : "Sense bloc"}
              onDragOver={(e) => {
                if (!potEditar) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (sobre !== clauCol) setSobre(clauCol);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setSobre(null);
                const pid = e.dataTransfer.getData("text/x-clio-participant");
                if (pid && blocDe(pid) !== key) onMou(pid, key);
              }}
              className={`sm:w-[220px] sm:shrink-0 rounded-card border bg-background/60 p-8 transition-colors motion-reduce:transition-none ${
                sobre === clauCol ? "ring-2 ring-brand/30 bg-brand-light/40 border-brand/30" : bloc ? "border-border" : "border-dashed border-slate-300"
              }`}
              style={bloc ? { borderTop: `3px solid ${bloc.color}` } : undefined}
            >
              <CapcaleraBloc
                bloc={bloc}
                n={membres.length}
                pct={pct}
                ambTemps={totalParlat > 0}
                potEditar={potEditar}
                onCanvia={(c) => bloc && onCanviaBloc(bloc.key, c)}
                onElimina={() => bloc && (membresDe(bloc.key).length ? setAEliminar(bloc) : onEliminaBloc(bloc.key))}
              />
              <ul className="mt-6 space-y-6 min-h-[44px]">
                {membres.map((p) => (
                  <TargetaParticipant key={p.id} p={p} blocs={blocs} actual={key} index={index} dataRef={dataRef} potEditar={potEditar} onMou={onMou} />
                ))}
                {membres.length === 0 && (
                  <li className="flex items-center justify-center h-[44px] rounded-small border border-dashed border-slate-300 text-[11px] text-text-tertiary text-center px-8">
                    {potEditar ? <span className="hidden sm:inline">Arrossega-hi persones</span> : "Ningú"}
                    {potEditar && <span className="sm:hidden">Fes servir «Mou a…»</span>}
                  </li>
                )}
              </ul>
            </div>
          );
        })}
        {potEditar && blocs.length < MAX_BLOCS && (
          <button
            type="button"
            onClick={onNouBloc}
            className="hidden sm:flex sm:w-[160px] sm:shrink-0 flex-col items-center justify-center gap-6 min-h-[120px] rounded-card border border-dashed border-slate-300 text-[12px] font-semibold text-text-secondary hover:text-brand hover:border-brand/50 hover:bg-brand-light/30 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Plus size={16} aria-hidden /> Nou bloc
          </button>
        )}
      </div>
      {blocs.length === 0 && (
        <p className="text-[12px] text-text-secondary leading-relaxed">
          Encara no hi ha blocs. Prem <strong className="font-semibold text-text-primary">Suggereix blocs</strong> per agrupar-los per bàndol o crea&apos;n un amb <strong className="font-semibold text-text-primary">Nou bloc</strong>.
        </p>
      )}
      <Modal open={!!aEliminar} onClose={() => setAEliminar(null)} title={aEliminar ? `Eliminar el bloc «${aEliminar.nom}»?` : "Eliminar el bloc?"} width={420}>
        {aEliminar && (
          <>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              {(() => {
                const n = membresDe(aEliminar.key).length;
                return `${n === 1 ? "La persona del bloc passarà" : `Les ${n} persones del bloc passaran`} a «Sense bloc». No s'elimina cap participant.`;
              })()}
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-16">
              <ActionButton variant="secondary" onClick={() => setAEliminar(null)}>
                Cancel·la
              </ActionButton>
              <ActionButton
                variant="danger"
                onClick={() => {
                  onEliminaBloc(aEliminar.key);
                  setAEliminar(null);
                }}
              >
                <Trash2 size={14} aria-hidden /> Elimina&apos;l
              </ActionButton>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

function CapcaleraBloc({
  bloc,
  n,
  pct,
  ambTemps,
  potEditar,
  onCanvia,
  onElimina,
}: {
  bloc: BlocEsborrany | null;
  n: number;
  pct: number;
  ambTemps: boolean;
  potEditar: boolean;
  onCanvia: (c: Partial<Pick<BlocEsborrany, "nom" | "color">>) => void;
  onElimina: () => void;
}) {
  const [editant, setEditant] = useState(false);
  const [nom, setNom] = useState(bloc?.nom ?? "");
  const meta = `${n} ${n === 1 ? "persona" : "persones"}${ambTemps ? ` · ${pctText(pct)}` : ""}`;

  if (!bloc) {
    return (
      <div className="flex items-center gap-6 min-h-[32px] px-2">
        <span className="w-[12px] h-[12px] rounded-[3px] border border-dashed border-slate-400 shrink-0" aria-hidden />
        <span className="flex-1 text-[12px] font-semibold text-text-secondary">Sense bloc</span>
        <span className="text-[11px] tabular-nums text-text-secondary">{meta}</span>
      </div>
    );
  }

  const confirma = () => {
    const nou = nom.trim();
    if (nou && nou !== bloc.nom) onCanvia({ nom: nou.slice(0, 120) });
    setEditant(false);
  };

  return (
    <div className="flex items-center gap-6 min-h-[32px]">
      {potEditar ? (
        <Popover
          width={196}
          trigger={(open, toggle) => (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-label={`Color del bloc ${bloc.nom}`}
              className="w-[24px] h-[24px] inline-flex items-center justify-center rounded-small hover:bg-surface shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <span className="w-[12px] h-[12px] rounded-[3px]" style={{ backgroundColor: bloc.color }} aria-hidden />
            </button>
          )}
        >
          {(close) => (
            <div>
              <MenuLabel>Color del bloc</MenuLabel>
              <div className="grid grid-cols-5 gap-6 px-6 pb-6" role="radiogroup" aria-label={`Color del bloc ${bloc.nom}`}>
                {PALETA_BLOCS.map((c) => {
                  const on = c.toLowerCase() === bloc.color.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={c}
                      onClick={() => {
                        onCanvia({ color: c });
                        close();
                      }}
                      className={`w-[28px] h-[28px] rounded-small inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${on ? "ring-2 ring-offset-2 ring-slate-400" : ""}`}
                      style={{ backgroundColor: c }}
                    >
                      {on && <Check size={13} className="text-white" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </Popover>
      ) : (
        <span className="w-[12px] h-[12px] rounded-[3px] shrink-0 mx-6" style={{ backgroundColor: bloc.color }} aria-hidden />
      )}
      {editant ? (
        <form
          className="flex-1 flex items-center gap-4 min-w-0"
          onSubmit={(e) => {
            e.preventDefault();
            confirma();
          }}
        >
          <label className="flex-1 min-w-0">
            <span className="sr-only">Nom del bloc</span>
            <input
              autoFocus
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setEditant(false)}
              onBlur={confirma}
              maxLength={120}
              className={`${controlCls} h-[28px] text-[12px] px-6`}
            />
          </label>
          <IconButton label="Desa el nom" type="submit" size={28}>
            <Check size={13} />
          </IconButton>
        </form>
      ) : (
        <span className="flex-1 min-w-0">
          <span
            className="block text-[12px] font-semibold text-text-primary truncate"
            onDoubleClick={() => {
              if (!potEditar) return;
              setNom(bloc.nom);
              setEditant(true);
            }}
          >
            {bloc.nom}
          </span>
          <span className="block text-[11px] tabular-nums text-text-secondary">{meta}</span>
        </span>
      )}
      {potEditar && !editant && (
        <Popover
          align="right"
          width={200}
          trigger={(open, toggle) => (
            <IconButton label={`Accions del bloc ${bloc.nom}`} onClick={toggle} aria-expanded={open} aria-haspopup="menu" size={28}>
              <MoreHorizontal size={15} />
            </IconButton>
          )}
        >
          {(close) => (
            <div role="menu">
              <MenuItem
                role="menuitem"
                onClick={() => {
                  setNom(bloc.nom);
                  setEditant(true);
                  close();
                }}
              >
                <Pencil size={13} className="text-text-tertiary" aria-hidden /> Reanomena
              </MenuItem>
              <MenuItem
                role="menuitem"
                tone="danger"
                onClick={() => {
                  close();
                  onElimina();
                }}
              >
                <Trash2 size={13} aria-hidden /> Elimina el bloc
              </MenuItem>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

function TargetaParticipant({
  p,
  blocs,
  actual,
  index,
  dataRef,
  potEditar,
  onMou,
}: {
  p: ParticipantReunio;
  blocs: BlocEsborrany[];
  actual: string | null;
  index: GrupsIndex;
  dataRef: Date | null;
  potEditar: boolean;
  onMou: (pid: string, key: string | null) => void;
}) {
  const sub = subtitolParticipant(p, index, dataRef);
  return (
    <li
      draggable={potEditar}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-clio-participant", p.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={`flex items-center gap-6 rounded-small border border-border bg-surface pl-4 pr-2 py-4 shadow-card ${potEditar ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      {potEditar && <GripVertical size={13} className="text-text-tertiary shrink-0 hidden sm:block" aria-hidden />}
      <AvatarParticipant participant={p} index={index} dataRef={dataRef} size={24} />
      <span className="flex-1 min-w-0">
        <span className="block text-[12px] font-semibold text-text-primary truncate">{p.nom}</span>
        {sub && <span className="block text-[11px] text-text-tertiary truncate">{sub}</span>}
      </span>
      {potEditar && (
        <Popover
          align="right"
          width={220}
          trigger={(open, toggle) => (
            <IconButton label={`Mou ${p.nom} a un altre bloc`} onClick={toggle} aria-expanded={open} aria-haspopup="menu" size={32}>
              <ArrowRightLeft size={13} />
            </IconButton>
          )}
        >
          {(close) => (
            <div role="menu" className="max-h-[280px] overflow-y-auto">
              <MenuLabel>Mou a…</MenuLabel>
              {[{ key: null as string | null, nom: "Sense bloc", color: null as string | null }, ...blocs.map((b) => ({ key: b.key as string | null, nom: b.nom, color: b.color as string | null }))].map((o) => (
                <MenuItem
                  key={o.key ?? SENSE_BLOC}
                  role="menuitemradio"
                  aria-checked={actual === o.key}
                  selected={actual === o.key}
                  onClick={() => {
                    close();
                    if (actual !== o.key) onMou(p.id, o.key);
                  }}
                >
                  <span className={`w-[9px] h-[9px] rounded-[2px] shrink-0 ${o.color ? "" : "border border-dashed border-slate-400"}`} style={o.color ? { backgroundColor: o.color } : undefined} aria-hidden />
                  <span className="flex-1 truncate">{o.nom}</span>
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>
      )}
    </li>
  );
}

// ─── Temps per bloc ──────────────────────────────────────────────────────────

function BarraBlocs({
  blocs,
  participants,
  blocDe,
  segonsDe,
  total,
  senseId,
}: {
  blocs: BlocEsborrany[];
  participants: ParticipantReunio[];
  blocDe: (pid: string) => string | null;
  segonsDe: Map<string, number>;
  total: number;
  senseId: number;
}) {
  const trams = useMemo(() => {
    const per = new Map<string, number>();
    for (const p of participants) {
      const k = blocDe(p.id) ?? SENSE_BLOC;
      per.set(k, (per.get(k) ?? 0) + (segonsDe.get(p.id) ?? 0));
    }
    const out = blocs.map((b) => ({ key: b.key, nom: b.nom, color: b.color, segons: per.get(b.key) ?? 0, puntejat: false }));
    const sense = per.get(SENSE_BLOC) ?? 0;
    if (sense > 0) out.push({ key: SENSE_BLOC, nom: "Sense bloc", color: COLOR_NEUTRE, segons: sense, puntejat: false });
    if (senseId > 0) out.push({ key: "__noid", nom: "No identificat", color: "#e2e8f0", segons: senseId, puntejat: true });
    return out.filter((t) => t.segons > 0);
  }, [blocs, participants, blocDe, segonsDe, senseId]);

  if (!total || trams.length === 0) return null;
  const resum = trams.map((t) => `${t.nom} ${pctText((t.segons / total) * 100)}`).join(", ");

  return (
    <div className="space-y-8">
      <h4 className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Temps de paraula per bloc</h4>
      <div role="img" aria-label={`Temps de paraula per bloc: ${resum}`} className="flex w-full h-[12px] rounded-full overflow-hidden bg-slate-100">
        {trams.map((t) => (
          <span key={t.key} className="h-full transition-all duration-500 motion-reduce:transition-none" style={{ width: `${(t.segons / total) * 100}%`, backgroundColor: t.color }} title={`${t.nom}: ${formatTemps(t.segons)}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-14 gap-y-4" aria-hidden>
        {trams.map((t) => (
          <li key={t.key} className="inline-flex items-center gap-5 text-[12px] text-text-secondary">
            <span className={`w-[9px] h-[9px] rounded-[2px] ${t.puntejat ? "border border-slate-300" : ""}`} style={{ backgroundColor: t.color }} />
            <span className="font-semibold text-text-primary">{t.nom}</span>
            <span className="tabular-nums">
              {pctText((t.segons / total) * 100)} · {formatTemps(t.segons)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

