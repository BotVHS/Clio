"use client";

/**
 * Participants de la reunió, agrupats per bàndol (Nosaltres, Govern, Oposició,
 * Externs, Mixt): regidors del consistori, gent del nostre equip i persones
 * externes (només nom, càrrec, entitat i rol). Per a cadascú: bàndol,
 * assistència, ordre i treure'l.
 */

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Landmark, ShieldCheck, UserPlus, Users, X } from "lucide-react";
import { ActionButton, IconButton, Popover } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { Confirmacio } from "@/components/municipi/preparacio/ui";
import { useGrups, useGrupsIndex } from "@/components/municipi/plens/useGrups";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import {
  ASSISTENCIES,
  BANDOLS,
  BANDOL_COLOR,
  BANDOL_LABEL,
  ROLS_EXTERN,
  ROL_EXTERN_LABEL,
  type Bandol,
  type ParticipantInput,
  type ParticipantReunio,
  type ReunioDetall,
} from "@/lib/municipi-reunions";
import { AvatarParticipant, subtitolParticipant } from "./visor/AvatarParticipant";
import { ParticipantPicker } from "./visor/ParticipantPicker";
import { errorText, useParticipantsMutacions } from "./useReunions";
import { diesFins } from "./ui";

const ASSISTENCIA_LABEL: Record<(typeof ASSISTENCIES)[number], string> = {
  PRESENT: "Hi va assistir",
  PARCIAL: "Una part",
  ABSENT: "No hi va anar",
  DESCONEGUDA: "Sense indicar",
};

export function ParticipantsPanel({ r, potEditar }: { r: ReunioDetall; potEditar: boolean }) {
  const { can } = useMunicipi();
  const toast = useToast();
  const m = useParticipantsMutacions(r.id);
  const grupsQ = useGrups();
  const index = useGrupsIndex(can("plens") ? grupsQ.data : undefined);
  const dataRef = useMemo(() => (r.dataInici ? new Date(r.dataInici) : null), [r.dataInici]);
  const [treu, setTreu] = useState<ParticipantReunio | null>(null);
  const celebrada = (diesFins(r.dataInici) ?? 1) <= 0 || ["CELEBRADA", "TANCADA"].includes(r.estat);

  const ordenats = useMemo(() => [...r.participants].sort((a, b) => a.ordre - b.ordre), [r.participants]);
  const seccions = BANDOLS.map((b) => ({ bandol: b, items: ordenats.filter((p) => p.bandol === b) })).filter((s) => s.items.length);
  const hiHaExterns = r.participants.some((p) => p.tipus === "EXTERN");

  const crea = (input: ParticipantInput) =>
    m.afegeix.mutateAsync({ ...input, previst: true, assistencia: celebrada ? "PRESENT" : "DESCONEGUDA" }).then(
      (p) => {
        toast.success(`${p.nom} s'ha afegit als participants`);
        return p;
      },
      (e) => {
        toast.error(`No s'ha pogut afegir: ${errorText(e)}`);
        throw e;
      }
    );

  const desa = (pid: string, c: Omit<Parameters<typeof m.actualitza.mutate>[0], "pid">) =>
    m.actualitza.mutate({ pid, ...c }, { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) });

  const mou = (p: ParticipantReunio, d: -1 | 1) => {
    const ids = ordenats.map((x) => x.id);
    const i = ids.indexOf(p.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    m.ordena.mutate(ids, { onError: (e) => toast.error(errorText(e)) });
  };

  const botoAfegir = (mode: "regidor" | "equip" | "extern", label: string, icon: React.ReactNode, disabled = false) => (
    <Popover
      width={320}
      trigger={(o, toggle) => (
        <ActionButton size="sm" variant="secondary" onClick={toggle} aria-expanded={o} disabled={disabled}>
          {icon} {label}
        </ActionButton>
      )}
    >
      {(close) => <ParticipantPicker participants={r.participants} index={index} dataRef={dataRef} modeInicial={mode} onCrea={crea} onTria={() => close()} especials={[]} />}
    </Popover>
  );

  return (
    <Seccio
      id="fitxa-participants"
      titol="Participants"
      icon={<Users size={14} />}
      n={r.participants.length}
      subtitol={celebrada ? "Marca qui hi va assistir: ajuda a separar i identificar les veus." : "Qui hi serà previsiblement. Després podràs marcar l'assistència."}
    >
      {r.participants.length === 0 ? (
        <p className="text-[12px] text-text-secondary mb-12">Encara no hi ha participants. Afegeix-hi els interlocutors i la gent de l&apos;equip que hi anirà.</p>
      ) : (
        <div className="space-y-12 mb-12">
          {seccions.map((s) => (
            <div key={s.bandol}>
              <p className="flex items-center gap-6 mb-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                <span className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: BANDOL_COLOR[s.bandol] }} aria-hidden />
                {BANDOL_LABEL[s.bandol]}
              </p>
              <ul className="divide-y divide-border rounded-small border border-border">
                {s.items.map((p) => {
                  const sub = subtitolParticipant(p, index, dataRef);
                  const pos = ordenats.indexOf(p);
                  return (
                    <li key={p.id} className="px-10 py-8 space-y-6">
                      <div className="flex items-center gap-8">
                        <AvatarParticipant participant={p} index={index} dataRef={dataRef} size={26} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-semibold text-text-primary truncate">{p.nom}</p>
                          {sub && <p className="text-[11px] text-text-secondary truncate">{sub}</p>}
                        </div>
                        {potEditar && (
                          <span className="flex items-center shrink-0">
                            <IconButton label={`Puja ${p.nom}`} size={32} onClick={() => mou(p, -1)} disabled={pos === 0} className="hidden sm:inline-flex">
                              <ArrowUp size={13} />
                            </IconButton>
                            <IconButton label={`Baixa ${p.nom}`} size={32} onClick={() => mou(p, 1)} disabled={pos === ordenats.length - 1} className="hidden sm:inline-flex">
                              <ArrowDown size={13} />
                            </IconButton>
                            <IconButton label={`Treu ${p.nom}`} tone="danger" size={32} onClick={() => setTreu(p)}>
                              <X size={14} />
                            </IconButton>
                          </span>
                        )}
                      </div>
                      {potEditar ? (
                        <div className="flex flex-wrap items-center gap-6 pl-[34px]">
                          <select
                            aria-label={`Bàndol de ${p.nom}`}
                            value={p.bandol}
                            onChange={(e) => desa(p.id, { bandol: e.target.value as Bandol })}
                            className="h-[32px] px-8 rounded-small border border-border bg-surface text-[12px]"
                          >
                            {BANDOLS.map((b) => (
                              <option key={b} value={b}>
                                {BANDOL_LABEL[b]}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={`Assistència de ${p.nom}`}
                            value={p.assistencia}
                            onChange={(e) => desa(p.id, { assistencia: e.target.value as ParticipantReunio["assistencia"] })}
                            className={`h-[32px] px-8 rounded-small border text-[12px] ${
                              p.assistencia === "PRESENT"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : p.assistencia === "ABSENT"
                                  ? "border-slate-200 bg-slate-50 text-slate-700"
                                  : "border-border bg-surface"
                            }`}
                          >
                            {ASSISTENCIES.map((a) => (
                              <option key={a} value={a}>
                                {ASSISTENCIA_LABEL[a]}
                              </option>
                            ))}
                          </select>
                          {p.tipus === "EXTERN" && (
                            <select
                              aria-label={`Rol de ${p.nom}`}
                              value={p.rolExtern ?? ""}
                              onChange={(e) => desa(p.id, { rolExtern: (e.target.value || null) as ParticipantInput["rolExtern"] })}
                              className="h-[32px] px-8 rounded-small border border-border bg-surface text-[12px]"
                            >
                              <option value="">Rol…</option>
                              {ROLS_EXTERN.map((x) => (
                                <option key={x} value={x}>
                                  {ROL_EXTERN_LABEL[x]}
                                </option>
                              ))}
                            </select>
                          )}
                          {!p.previst && <span className="text-[11px] text-text-secondary">No previst</span>}
                        </div>
                      ) : (
                        <p className="pl-[34px] text-[11px] text-text-secondary">
                          {ASSISTENCIA_LABEL[p.assistencia]}
                          {p.tipus === "EXTERN" && p.rolExtern ? ` · ${ROL_EXTERN_LABEL[p.rolExtern as (typeof ROLS_EXTERN)[number]] ?? p.rolExtern}` : ""}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {potEditar && (
        <div className="flex flex-wrap gap-6">
          {can("plens") && botoAfegir("regidor", "Regidor/a", <Landmark size={12} aria-hidden />, index.regidors.length === 0)}
          {botoAfegir("equip", "Algú de l'equip", <Users size={12} aria-hidden />)}
          {botoAfegir("extern", "Persona externa", <UserPlus size={12} aria-hidden />)}
        </div>
      )}
      {(hiHaExterns || potEditar) && (
        <p className="mt-10 flex items-start gap-6 text-[11px] text-text-secondary leading-snug">
          <ShieldCheck size={12} className="mt-[1px] shrink-0 text-text-tertiary" aria-hidden />
          Protecció de dades: de les persones externes només en desem el nom, el càrrec, l&apos;entitat i el rol. No hi afegeixis cap altra dada personal.
        </p>
      )}

      <Confirmacio
        open={!!treu}
        onClose={() => setTreu(null)}
        titol={`Treure ${treu?.nom ?? ""}?`}
        text="Deixarà de ser participant de la reunió. Si tenia veus assignades a la transcripció, quedaran sense identificar."
        accio="Treu-lo"
        loading={m.elimina.isPending}
        onConfirm={() =>
          treu &&
          m.elimina.mutate(treu.id, {
            onSuccess: () => setTreu(null),
            onError: (e) => toast.error(`No s'ha pogut treure: ${errorText(e)}`),
          })
        }
      />
    </Seccio>
  );
}
