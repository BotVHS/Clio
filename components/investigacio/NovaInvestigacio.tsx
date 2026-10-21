"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, Loader2, Search, User, X } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Modal, Segmented, Slider, Toggle } from "@/components/organigrama/editor/controls";
import { PARAMETRES_DEFECTE, type ParametresInvestigacio } from "@/lib/investigacio/parametres";
import { api, type Suggeriment } from "./api";

/** Cercador d'empreses i persones a datoscif (autocompletat) */
export function CercaDatoscif({ onTria, placeholder, autoFocus }: { onTria: (s: Suggeriment) => void; placeholder?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Suggeriment[] | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actiu, setActiu] = useState(0);
  const darrera = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) {
      setRes(null);
      setError(null);
      return;
    }
    const n = ++darrera.current;
    setCarregant(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<Suggeriment[]>(`/cerca?q=${encodeURIComponent(text)}`);
        if (n === darrera.current) {
          setRes(r);
          setError(null);
          setActiu(0);
        }
      } catch (e) {
        if (n === darrera.current) setError((e as Error).message);
      } finally {
        if (n === darrera.current) setCarregant(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="relative">
      <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
      <input
        className={`${INPUT} pl-30 h-[38px]`}
        value={q}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "Cerca una empresa o persona…"}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!res?.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActiu((a) => Math.min(res.length - 1, a + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActiu((a) => Math.max(0, a - 1)); }
          if (e.key === "Enter") { e.preventDefault(); onTria(res[actiu]); setQ(""); }
        }}
        role="combobox"
        aria-expanded={!!res?.length}
        aria-controls="inv-cerca-llista"
      />
      {carregant && <Loader2 size={14} className="absolute right-10 top-1/2 -translate-y-1/2 animate-spin text-text-tertiary" />}
      {(res || error) && q.trim().length >= 3 && (
        <div id="inv-cerca-llista" role="listbox" className="absolute z-20 mt-4 w-full max-h-[280px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-hover">
          {error && <p className="px-12 py-10 text-[12px] text-red-700">{error}</p>}
          {res && !res.length && !error && <p className="px-12 py-10 text-[12px] text-text-tertiary">Cap coincidència a datoscif</p>}
          {res?.map((s, i) => (
            <button
              key={s.slug}
              type="button"
              role="option"
              aria-selected={i === actiu}
              onMouseDown={(e) => { e.preventDefault(); onTria(s); setQ(""); }}
              onMouseEnter={() => setActiu(i)}
              className={`w-full flex items-center gap-10 px-12 py-8 text-left ${i === actiu ? "bg-background" : ""}`}
            >
              <span className="w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0" style={{ background: s.tipus === "EMPRESA" ? "#f59e0b" : "#0f4c81" }}>
                {s.tipus === "EMPRESA" ? <Building2 size={12} className="text-white" /> : <User size={12} className="text-white" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] text-text-primary truncate">{s.nom}</span>
                <span className="block text-[11px] text-text-tertiary truncate">{s.tipus === "EMPRESA" ? "Empresa" : "Persona"}{s.nomNou ? ` · ara «${s.nomNou}»` : ""}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Controls dels paràmetres del rastreig (compartits amb «Amplia els paràmetres») */
export function ControlsParametres({ p, onChange }: { p: ParametresInvestigacio; onChange: (p: ParametresInvestigacio) => void }) {
  const set = (k: Partial<ParametresInvestigacio>) => onChange({ ...p, ...k });
  const profs = ["1", "2", "3", "4", "6", "∞"] as const;
  const profActual = p.profunditat === null ? "∞" : String(p.profunditat);
  return (
    <div className="space-y-14">
      <Field label="Vigència dels càrrecs">
        <Segmented value={String(p.activo) as "1" | "0" | "2"} onChange={(v) => set({ activo: Number(v) as 0 | 1 | 2 })}
          options={[{ value: "1", label: "Actuals" }, { value: "2", label: "Totes" }, { value: "0", label: "Només antigues" }]} />
      </Field>
      <Field label="Tipus de vinculació">
        <Segmented value={String(p.vinculacion) as "1" | "0" | "2"} onChange={(v) => set({ vinculacion: Number(v) as 0 | 1 | 2 })}
          options={[{ value: "1", label: "Consellers i administradors" }, { value: "2", label: "Qualsevol" }, { value: "0", label: "Només apoderats" }]} />
      </Field>
      <Field label="Nivells de profunditat">
        <Segmented value={(profs as readonly string[]).includes(profActual) ? profActual : "∞"} onChange={(v) => set({ profunditat: v === "∞" ? null : Number(v) })}
          options={profs.map((v) => ({ value: v, label: v }))} />
      </Field>
      {p.profunditat === null && <p className="text-[12px] text-amber-700 -mt-8">Sense límit: l&apos;exploració s&apos;atura en arribar al màxim de nodes.</p>}
      {p.profunditat !== null && p.profunditat >= 4 && <p className="text-[12px] text-text-tertiary -mt-8">Cada nivell pot multiplicar els nodes; el límit de nodes atura l&apos;exploració.</p>}
      <Field label="Màxim de nodes">
        <Slider value={p.maxNodes} min={50} max={5000} step={50} onChange={(v) => set({ maxNodes: v })} label="Màxim de nodes" />
      </Field>
      <div className="space-y-8">
        <Toggle checked={p.fitxes} onChange={(v) => set({ fitxes: v })} label="Fitxa de cada empresa (CIF, domicili, capital, actes recents)" />
        <Toggle checked={p.carrecsComplets} onChange={(v) => set({ carrecsComplets: v })} label="Historial complet de càrrecs amb dates (més lent)" />
        <Toggle checked={p.fitxesPersones} onChange={(v) => set({ fitxesPersones: v })} label="Fitxa de cada persona (més lent)" />
      </div>
      <p className="text-[11px] text-text-tertiary leading-snug">
        Les consultes es fan a datoscif.es a un ritme pausat (~1 petició per segon). Amb molts nodes, el rastreig pot trigar minuts; continua encara que tanquis la pàgina.
      </p>
    </div>
  );
}

export function NovaInvestigacio({ onClose, onCreada }: { onClose: () => void; onCreada: (id: string) => void }) {
  const [origen, setOrigen] = useState<Suggeriment | null>(null);
  const [nom, setNom] = useState("");
  const [p, setP] = useState<ParametresInvestigacio>(PARAMETRES_DEFECTE);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function crea() {
    if (!origen) return;
    setEnviant(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("", { body: { nom: nom || null, origen: { slug: origen.slug, nom: origen.nom, tipus: origen.tipus }, parametres: p } });
      onCreada(r.id);
    } catch (e) {
      setError((e as Error).message);
      setEnviant(false);
    }
  }

  return (
    <Modal
      title="Nova investigació"
      onClose={onClose}
      width={600}
      footer={<>
        <button type="button" className={BTN_SECONDARY} onClick={onClose}>Cancel·la</button>
        <button type="button" className={BTN_PRIMARY} disabled={!origen || enviant} onClick={crea}>
          {enviant && <Loader2 size={14} className="animate-spin" />} Comença l&apos;exploració
        </button>
      </>}
    >
      <div className="space-y-16">
        <Field label="Empresa o persona d'origen" group>
          {origen ? (
            <div className="flex items-center gap-10 h-[38px] px-10 rounded-small border border-brand bg-brand-light">
              <span className="w-[10px] h-[10px] rounded-full bg-red-600 shrink-0" />
              <span className="text-[13px] font-medium text-text-primary truncate flex-1">{origen.nom}</span>
              <span className="text-[11px] text-text-tertiary">{origen.tipus === "EMPRESA" ? "Empresa" : "Persona"}</span>
              <button type="button" className="text-text-tertiary hover:text-text-primary" onClick={() => setOrigen(null)} aria-label="Treu l'origen"><X size={14} /></button>
            </div>
          ) : (
            <CercaDatoscif autoFocus onTria={(s) => { setOrigen(s); if (!nom) setNom(s.nom); }} />
          )}
        </Field>
        <Field label="Nom de la investigació">
          <input className={INPUT} value={nom} onChange={(e) => setNom(e.target.value)} placeholder={origen?.nom ?? "Opcional"} maxLength={200} />
        </Field>
        <ControlsParametres p={p} onChange={setP} />
        {error && <p className="text-[12px] text-red-700 bg-red-50 rounded-small px-10 py-8">{error}</p>}
      </div>
    </Modal>
  );
}
