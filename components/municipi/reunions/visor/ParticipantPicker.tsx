"use client";

/**
 * Selector de participant d'una reunió (mateix aspecte que RegidorPicker).
 *
 *   [Cerca per nom, càrrec, grup o organització...]
 *   ⊘ No identificat · ↺ Treu l'assignació              (especials)
 *   EN AQUESTA REUNIÓ, agrupats per bàndol               (participants)
 *   + Regidor del consistori…   → RegidorPicker (crea el participant REGIDOR)
 *   + Algú del nostre equip…    → formulari nom/càrrec (o un membre de l'espai)
 *   + Persona externa…          → formulari nom/càrrec/organització (nota RGPD)
 *
 * Valor triat: id de participant, "" = no identificat, null = treu l'assignació.
 */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Ban, Check, ChevronDown, Landmark, RotateCcw, Search, ShieldCheck, UserPlus, UserRound, Users } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, Popover, controlCls, fieldCls } from "@/components/municipi/tauler/ui";
import { RegidorPicker, type OpcioEspecial } from "@/components/municipi/plens/regidors-ui";
import type { GrupsIndex } from "@/components/municipi/plens/useGrups";
import { BANDOL_COLOR, BANDOL_LABEL, BANDOLS, type ParticipantInput, type ParticipantReunio } from "@/lib/municipi-reunions";
import { AvatarParticipant, grupDeParticipant, subtitolParticipant } from "./AvatarParticipant";

export type ValorParticipant = string | null;

type Mode = "llista" | "regidor" | "equip" | "extern";

interface MembreEspai {
  id: string;
  user: { id: string; name: string | null };
}

function plega(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const ESPECIALS_PER_DEFECTE: OpcioEspecial[] = [{ valor: "", label: "No identificat", hint: "Soroll, algú de pas o qui no interessa" }];

export function ParticipantPicker({
  participants,
  index,
  dataRef = null,
  valor,
  especials = ESPECIALS_PER_DEFECTE,
  onTria,
  onCrea,
  modeInicial = "llista",
}: {
  participants: ParticipantReunio[];
  index: GrupsIndex;
  dataRef?: Date | null;
  /** Valor actual (per marcar-lo); undefined = cap */
  valor?: ValorParticipant;
  especials?: OpcioEspecial[];
  onTria: (v: ValorParticipant) => void;
  /** Crea un participant nou (sense: no es mostren les opcions «+ …») */
  onCrea?: (input: ParticipantInput) => Promise<ParticipantReunio>;
  modeInicial?: Mode;
}) {
  const [mode, setMode] = useState<Mode>(modeInicial);
  const [q, setQ] = useState("");
  const qq = plega(q.trim());

  const seccions = useMemo(() => {
    const coincideix = (p: ParticipantReunio) => {
      if (!qq) return true;
      const g = grupDeParticipant(p, index, dataRef);
      return plega(`${p.nom} ${p.carrec ?? ""} ${p.entitat ?? ""} ${g?.nom ?? ""} ${g?.sigles ?? ""} ${BANDOL_LABEL[p.bandol]}`).includes(qq);
    };
    return BANDOLS.map((b) => ({ bandol: b, items: participants.filter((p) => p.bandol === b && coincideix(p)) })).filter((s) => s.items.length > 0);
  }, [participants, qq, index, dataRef]);

  const esp = especials.filter((e) => !qq || plega(e.label).includes(qq));
  const primer = seccions[0]?.items[0];

  if (mode === "regidor") {
    return (
      <div className="space-y-4">
        <TornaLlista onClick={() => setMode("llista")} titol="Regidor del consistori" />
        <RegidorPicker
          index={index}
          data={dataRef}
          onTria={async (rid) => {
            if (!rid) return;
            const ja = participants.find((p) => p.regidorId === rid);
            if (ja) return onTria(ja.id);
            if (!onCrea) return;
            try {
              const nou = await onCrea({ tipus: "REGIDOR", regidorId: rid, previst: false, assistencia: "PRESENT" });
              onTria(nou.id);
            } catch {
              /* l'error ja l'ha notificat qui crea */
            }
          }}
        />
      </div>
    );
  }

  if (mode === "equip" || mode === "extern") {
    return <FormPersona tipus={mode === "equip" ? "EQUIP" : "EXTERN"} nomInicial={q.trim()} onCancel={() => setMode("llista")} onCrea={onCrea} onTria={onTria} />;
  }

  return (
    <div className="space-y-4">
      <span className="relative flex items-center">
        <Search size={13} className="absolute left-8 text-text-tertiary pointer-events-none" aria-hidden />
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && primer) {
              e.preventDefault();
              onTria(primer.id);
            }
          }}
          placeholder="Cerca per nom, càrrec, grup o organització..."
          aria-label="Cerca un participant"
          className={`${fieldCls} h-[32px] pl-28 text-[12px] [&::-webkit-search-cancel-button]:hidden`}
        />
      </span>
      <div className="max-h-[min(340px,50vh)] overflow-y-auto overscroll-contain -mx-2 px-2" role="listbox" aria-label="Participants">
        {esp.length > 0 && (
          <div className="pb-4 mb-4 border-b border-border">
            {esp.map((e) => {
              const on = valor === e.valor;
              return (
                <button
                  key={String(e.valor)}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => onTria(e.valor)}
                  className={`w-full flex items-center gap-8 min-h-[32px] px-8 py-4 rounded-small text-left text-[13px] transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
                >
                  <span className="w-[22px] h-[22px] rounded-full bg-background border border-dashed border-slate-300 flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                    {e.valor === null ? <RotateCcw size={11} /> : <Ban size={11} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-text-primary">{e.label}</span>
                    {e.hint && <span className="block text-[11px] text-text-tertiary leading-snug">{e.hint}</span>}
                  </span>
                  {on && <Check size={13} className="text-brand shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        )}
        {seccions.length > 0 && (
          <div role="group" aria-label="En aquesta reunió">
            <p className="flex items-center gap-6 px-8 pt-4 pb-2 text-[11px] font-semibold text-text-secondary">En aquesta reunió</p>
            {seccions.map((s) => (
              <div key={s.bandol} role="group" aria-label={BANDOL_LABEL[s.bandol]}>
                <p className="flex items-center gap-6 px-8 pt-6 pb-3 text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary">
                  <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: BANDOL_COLOR[s.bandol] }} aria-hidden />
                  {BANDOL_LABEL[s.bandol]}
                </p>
                {s.items.map((p) => {
                  const on = valor === p.id;
                  const sub = subtitolParticipant(p, index, dataRef);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={on}
                      onClick={() => onTria(p.id)}
                      className={`w-full flex items-center gap-8 min-h-[36px] px-8 py-4 rounded-small text-left transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
                    >
                      <AvatarParticipant participant={p} index={index} dataRef={dataRef} size={22} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] text-text-primary truncate">{p.nom}</span>
                        {sub && <span className="block text-[11px] text-text-tertiary truncate leading-snug">{sub}</span>}
                      </span>
                      {on && <Check size={13} className="text-brand shrink-0" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        {seccions.length === 0 && esp.length === 0 && (
          <p className="px-8 py-12 text-center text-[12px] text-text-tertiary">{participants.length ? "Cap participant coincideix" : "Encara no hi ha participants"}</p>
        )}
      </div>
      {onCrea && (
        <div className="pt-4 border-t border-border">
          <AccioNova icon={<Landmark size={13} />} onClick={() => setMode("regidor")} disabled={index.regidors.length === 0} hint={index.regidors.length === 0 ? "Encara no hi ha regidors donats d'alta" : undefined}>
            Regidor del consistori…
          </AccioNova>
          <AccioNova icon={<Users size={13} />} onClick={() => setMode("equip")}>
            Algú del nostre equip…
          </AccioNova>
          <AccioNova icon={<UserPlus size={13} />} onClick={() => setMode("extern")}>
            Persona externa…
          </AccioNova>
        </div>
      )}
    </div>
  );
}

function AccioNova({ icon, children, onClick, disabled, hint }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; disabled?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className="w-full flex items-center gap-8 min-h-[32px] px-8 py-4 rounded-small text-left text-[13px] font-medium text-brand hover:bg-brand-light disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
    >
      <span className="w-[22px] h-[22px] rounded-full border border-dashed border-brand/40 flex items-center justify-center shrink-0" aria-hidden>
        {icon}
      </span>
      <span className="flex-1">+ {children}</span>
    </button>
  );
}

function TornaLlista({ onClick, titol }: { onClick: () => void; titol: string }) {
  return (
    <div className="flex items-center gap-6 pb-4 mb-2 border-b border-border">
      <button
        type="button"
        onClick={onClick}
        aria-label="Torna a la llista de participants"
        className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
      >
        <ArrowLeft size={14} aria-hidden />
      </button>
      <p className="text-[12px] font-semibold text-text-primary">{titol}</p>
    </div>
  );
}

/** Formulari inline per afegir algú de l'equip o una persona externa (només dades mínimes). */
function FormPersona({
  tipus,
  nomInicial,
  onCancel,
  onCrea,
  onTria,
}: {
  tipus: "EQUIP" | "EXTERN";
  nomInicial: string;
  onCancel: () => void;
  onCrea?: (input: ParticipantInput) => Promise<ParticipantReunio>;
  onTria: (v: ValorParticipant) => void;
}) {
  const { apiBase, can } = useMunicipi();
  const [nom, setNom] = useState(nomInicial);
  const [carrec, setCarrec] = useState("");
  const [entitat, setEntitat] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [desant, setDesant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const extern = tipus === "EXTERN";

  // Membres de l'espai (només si el rol els pot veure): accés ràpid per a «el nostre equip»
  const membresQ = useQuery({
    queryKey: ["municipi-membres-picker", apiBase],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/membres`);
      if (!r.ok) return [] as MembreEspai[];
      return (await r.json()) as MembreEspai[];
    },
    enabled: !extern && can("membres"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const membres = (membresQ.data ?? []).filter((m) => m.user?.name);

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    const n = nom.trim();
    if (!n) {
      setError("Escriu el nom de la persona.");
      return;
    }
    if (!onCrea) return;
    setDesant(true);
    setError(null);
    try {
      const nou = await onCrea({
        tipus,
        nom: n,
        carrec: carrec.trim() || null,
        entitat: extern ? entitat.trim() || null : null,
        userId: extern ? null : userId,
        previst: false,
        assistencia: "PRESENT",
      });
      onTria(nou.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut afegir");
    } finally {
      setDesant(false);
    }
  }

  return (
    <form onSubmit={desa} className="space-y-10" aria-label={extern ? "Afegeix una persona externa" : "Afegeix algú del nostre equip"}>
      <TornaLlista onClick={onCancel} titol={extern ? "Persona externa" : "Algú del nostre equip"} />
      {!extern && membres.length > 0 && (
        <div className="space-y-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary px-2">Membres de l&apos;espai</p>
          <div className="flex flex-wrap gap-4 max-h-[96px] overflow-y-auto">
            {membres.map((m) => {
              const on = userId === m.user.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setUserId(on ? null : m.user.id);
                    if (!on) setNom(m.user.name ?? "");
                  }}
                  className={`inline-flex items-center gap-4 h-[28px] px-8 rounded-pill border text-[12px] transition-colors ${
                    on ? "border-brand/40 bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <UserRound size={11} aria-hidden /> {m.user.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Field label="Nom">
        <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} required className={`${controlCls} h-[34px]`} placeholder={extern ? "Anna Vila" : "Laia Serra"} />
      </Field>
      <Field label="Càrrec o rol">
        <input
          value={carrec}
          onChange={(e) => setCarrec(e.target.value)}
          maxLength={200}
          className={`${controlCls} h-[34px]`}
          placeholder={extern ? "Interventora, tècnic de Serveis Econòmics..." : "Assessora, portaveu..."}
        />
      </Field>
      {extern && (
        <Field label="Organització (opcional)">
          <input value={entitat} onChange={(e) => setEntitat(e.target.value)} maxLength={200} className={`${controlCls} h-[34px]`} placeholder="Ajuntament, AV Barri Nord..." />
        </Field>
      )}
      {extern && (
        <p className="flex items-start gap-6 text-[11px] text-text-secondary leading-snug">
          <ShieldCheck size={12} className="mt-[1px] shrink-0 text-text-tertiary" aria-hidden />
          Només el nom i el càrrec. No hi afegeixis cap altra dada personal de particulars.
        </p>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-8 py-6">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-6">
        <ActionButton variant="ghost" size="sm" onClick={onCancel}>
          Cancel·la
        </ActionButton>
        <ActionButton type="submit" size="sm" loading={desant} disabled={!onCrea}>
          {!desant && <Check size={13} aria-hidden />} Afegeix i assigna
        </ActionButton>
      </div>
    </form>
  );
}

/** Botó que obre el selector (com RegidorPickerButton): mostra el participant triat o una crida. */
export function ParticipantPickerButton({
  participants,
  index,
  dataRef,
  valor,
  especials,
  onTria,
  onCrea,
  placeholder = "Qui és?",
  label,
  align = "left",
  side = "bottom",
  disabled,
  block,
  width = 320,
}: {
  participants: ParticipantReunio[];
  index: GrupsIndex;
  dataRef?: Date | null;
  valor: ValorParticipant | undefined;
  especials?: OpcioEspecial[];
  onTria: (v: ValorParticipant) => void;
  onCrea?: (input: ParticipantInput) => Promise<ParticipantReunio>;
  placeholder?: string;
  /** Etiqueta accessible del botó */
  label: string;
  align?: "left" | "right";
  side?: "top" | "bottom";
  disabled?: boolean;
  block?: boolean;
  width?: number;
}) {
  const p = valor ? participants.find((x) => x.id === valor) : undefined;
  return (
    <Popover
      align={align}
      side={side}
      block={block}
      width={width}
      trigger={(open, toggle) => (
        <button
          type="button"
          onClick={toggle}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${p ? p.nom : valor === "" ? "no identificat" : "sense assignar"}`}
          className={`inline-flex items-center gap-6 h-[32px] pl-4 pr-6 rounded-small border text-[12px] font-medium max-w-full transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
            block ? "w-full" : ""
          } ${
            p
              ? "border-border bg-surface text-text-primary hover:border-slate-300"
              : "border-dashed border-slate-300 bg-background text-text-secondary hover:border-brand/50 hover:text-brand"
          } ${open ? "ring-[3px] ring-brand/15 border-brand/60" : ""}`}
        >
          {p ? (
            <AvatarParticipant participant={p} index={index} dataRef={dataRef} size={22} />
          ) : (
            <span className="w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0" aria-hidden>
              <UserRound size={13} />
            </span>
          )}
          <span className="truncate flex-1 text-left">{p ? p.nom : valor === "" ? "No identificat" : placeholder}</span>
          <ChevronDown size={13} className="text-text-tertiary shrink-0" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <ParticipantPicker
          participants={participants}
          index={index}
          dataRef={dataRef}
          valor={valor}
          especials={especials}
          onCrea={onCrea}
          onTria={(v) => {
            close();
            onTria(v);
          }}
        />
      )}
    </Popover>
  );
}
