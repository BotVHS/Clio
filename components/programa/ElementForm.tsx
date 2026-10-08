"use client";

/**
 * Formulari genèric d'un element del programa, derivat del catàleg
 * (lib/programa/tipus.ts). Serveix per crear i editar qualsevol tipus.
 */

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "./ui";
import { TIPUS_CATALEG, getPath, setPath, type CampSpec, type TipusElementT } from "@/lib/programa/tipus";
import { ELEMENT_ESTATS, PRIORITATS, PRIORITAT_LABEL, type ElementEstatT, type PrioritatT } from "@/lib/programa/constants";
import type { ElementDTO } from "@/lib/programa/types";
import type { CrearElementBody } from "@/lib/hooks-programa";

export const INPUT = "w-full text-[13px] border border-border rounded-small px-10 py-7 focus:outline-none focus:ring-2 focus:ring-brand/20 focus:border-brand transition-colors text-text-primary placeholder:text-text-tertiary bg-surface";
export const LABEL = "text-[10px] font-bold uppercase tracking-wider text-text-secondary block mb-4";

export interface ElementFormValues {
  titol: string;
  contingut: string;
  dades: Record<string, unknown>;
  estat?: ElementEstatT;
  prioritat?: PrioritatT | null;
  data?: string | null;
  assignatId?: string | null;
  dataLimit?: string | null;
  confidencial?: boolean;
}

function valorsInicials(tipus: TipusElementT, el?: Partial<ElementDTO> | null): ElementFormValues {
  return {
    titol: el?.titol ?? "",
    contingut: el?.contingut ?? "",
    dades: (el?.dades as Record<string, unknown>) ?? {},
    estat: el?.estat ?? TIPUS_CATALEG[tipus].estatInicial,
    prioritat: el?.prioritat ?? null,
    data: el?.data ? el.data.slice(0, 10) : null,
    assignatId: el?.assignat?.id ?? null,
    dataLimit: el?.dataLimit ? el.dataLimit.slice(0, 10) : null,
    confidencial: el?.confidencial ?? false,
  };
}

function TagsInput({ value, onChange, placeholder, id }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft("");
  };
  return (
    <div className="space-y-6">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-4">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-4 text-[11px] px-8 py-[3px] rounded-pill border border-border bg-background text-text-secondary">
              {v}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Treure ${v}`} className="text-text-tertiary hover:text-red-500"><X size={10} /></button>
            </span>
          ))}
        </div>
      )}
      <input id={id} className={INPUT} value={draft} placeholder={placeholder ?? "Escriu i prem Enter"} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} onBlur={add} />
    </div>
  );
}

function Camp({ spec, dades, onChange, idBase }: { spec: CampSpec; dades: Record<string, unknown>; onChange: (d: Record<string, unknown>) => void; idBase: string }) {
  const id = `${idBase}-${spec.key}`;
  const v = getPath(dades, spec.key);
  const set = (val: unknown) => onChange(setPath(dades, spec.key, val));
  let control: React.ReactNode;
  switch (spec.type) {
    case "textarea":
      control = <textarea id={id} className={`${INPUT} min-h-[72px] resize-y`} value={(v as string) ?? ""} placeholder={spec.placeholder} onChange={(e) => set(e.target.value)} />;
      break;
    case "number":
      control = <input id={id} type="number" inputMode="decimal" className={INPUT} value={v == null ? "" : String(v)} placeholder={spec.placeholder} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} />;
      break;
    case "select":
      control = (
        <select id={id} className={INPUT} value={v == null ? "" : String(v)} onChange={(e) => set(e.target.value || null)}>
          <option value="">—</option>
          {spec.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case "boolean":
      control = (
        <label className="flex items-center gap-8 text-[13px] text-text-primary cursor-pointer py-6">
          <input id={id} type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} className="accent-[#0f4c81] w-[15px] h-[15px]" />
          Sí
        </label>
      );
      break;
    case "tags":
      control = <TagsInput id={id} value={Array.isArray(v) ? (v as string[]) : []} onChange={set} placeholder={spec.placeholder} />;
      break;
    case "date":
      control = <input id={id} type="date" className={INPUT} value={(v as string)?.slice(0, 10) ?? ""} onChange={(e) => set(e.target.value || null)} />;
      break;
    default:
      control = <input id={id} type={spec.type === "url" ? "url" : "text"} className={INPUT} value={(v as string) ?? ""} placeholder={spec.placeholder} onChange={(e) => set(e.target.value)} />;
  }
  return (
    <div className={spec.span === 2 ? "sm:col-span-2" : ""}>
      <label htmlFor={id} className={LABEL}>{spec.label}{spec.personal && <span className="ml-4 normal-case font-medium text-text-tertiary">· dada personal</span>}</label>
      {control}
      {spec.help && <p className="text-[11px] text-text-tertiary mt-3">{spec.help}</p>}
    </div>
  );
}

export function ElementFields({
  tipus, values, onChange, assignables, mostrarEstat = true,
}: {
  tipus: TipusElementT;
  values: ElementFormValues;
  onChange: (v: ElementFormValues) => void;
  assignables?: { id: string; name: string }[];
  mostrarEstat?: boolean;
}) {
  const spec = TIPUS_CATALEG[tipus];
  const idBase = `el-${tipus}`;
  const set = (p: Partial<ElementFormValues>) => onChange({ ...values, ...p });
  return (
    <div className="space-y-14">
      <div>
        <label htmlFor={`${idBase}-titol`} className={LABEL}>{spec.titolLabel} *</label>
        <input id={`${idBase}-titol`} data-autofocus className={INPUT} value={values.titol} maxLength={300} onChange={(e) => set({ titol: e.target.value })} required />
      </div>
      {spec.contingutLabel && (
        <div>
          <label htmlFor={`${idBase}-contingut`} className={LABEL}>{spec.contingutLabel}</label>
          <textarea id={`${idBase}-contingut`} className={`${INPUT} min-h-[96px] resize-y`} value={values.contingut} onChange={(e) => set({ contingut: e.target.value })} placeholder="Admet Markdown: **negreta**, llistes amb -, enllaços..." />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        {mostrarEstat && (
          <div>
            <label htmlFor={`${idBase}-estat`} className={LABEL}>Estat</label>
            <select id={`${idBase}-estat`} className={INPUT} value={values.estat} onChange={(e) => set({ estat: e.target.value as ElementEstatT })}>
              {ELEMENT_ESTATS.map((e) => <option key={e} value={e}>{spec.estats[e]}</option>)}
            </select>
          </div>
        )}
        {(spec.ambPrioritat || tipus === "MESURA") && (
          <div>
            <label htmlFor={`${idBase}-prioritat`} className={LABEL}>Prioritat</label>
            <select id={`${idBase}-prioritat`} className={INPUT} value={values.prioritat ?? ""} onChange={(e) => set({ prioritat: (e.target.value || null) as PrioritatT | null })}>
              <option value="">—</option>
              {PRIORITATS.map((p) => <option key={p} value={p}>{PRIORITAT_LABEL[p]}</option>)}
            </select>
          </div>
        )}
        {spec.ambData && (
          <div>
            <label htmlFor={`${idBase}-data`} className={LABEL}>{spec.ambData}</label>
            <input id={`${idBase}-data`} type="date" className={INPUT} value={values.data ?? ""} onChange={(e) => set({ data: e.target.value || null })} />
          </div>
        )}
        {spec.ambAssignacio && (
          <>
            <div>
              <label htmlFor={`${idBase}-assignat`} className={LABEL}>Responsable</label>
              <select id={`${idBase}-assignat`} className={INPUT} value={values.assignatId ?? ""} onChange={(e) => set({ assignatId: e.target.value || null })}>
                <option value="">Sense assignar</option>
                {assignables?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${idBase}-dataLimit`} className={LABEL}>Data límit</label>
              <input id={`${idBase}-dataLimit`} type="date" className={INPUT} value={values.dataLimit ?? ""} onChange={(e) => set({ dataLimit: e.target.value || null })} />
            </div>
          </>
        )}
        {spec.camps.map((c) => <Camp key={c.key} spec={c} dades={values.dades} onChange={(dades) => set({ dades })} idBase={idBase} />)}
      </div>
      <label className="flex items-start gap-8 text-[12px] text-text-secondary cursor-pointer">
        <input type="checkbox" checked={!!values.confidencial} onChange={(e) => set({ confidencial: e.target.checked })} className="accent-[#0f4c81] mt-[2px]" />
        <span><strong className="text-text-primary">Confidencial</strong> — no s&apos;envia a l&apos;assistent IA ni a clients MCP, i no s&apos;inclou a les exportacions.</span>
      </label>
    </div>
  );
}

/** Converteix els valors del formulari al body de l'API. */
export function valorsABody(tipus: TipusElementT, v: ElementFormValues): Omit<CrearElementBody, "tipus"> {
  const spec = TIPUS_CATALEG[tipus];
  return {
    titol: v.titol.trim(),
    contingut: spec.contingutLabel ? v.contingut.trim() || null : null,
    dades: v.dades,
    estat: v.estat,
    prioritat: v.prioritat ?? null,
    data: v.data || null,
    assignatId: spec.ambAssignacio ? v.assignatId || null : undefined,
    dataLimit: spec.ambAssignacio ? v.dataLimit || null : undefined,
    confidencial: !!v.confidencial,
  };
}

/** Modal de creació/edició d'un element de qualsevol tipus. */
export function ElementModal({
  open, onClose, tipus, element, onSubmit, loading, assignables, titol,
}: {
  open: boolean;
  onClose: () => void;
  tipus: TipusElementT;
  element?: Partial<ElementDTO> | null;
  onSubmit: (body: Omit<CrearElementBody, "tipus">) => void | Promise<void>;
  loading?: boolean;
  assignables?: { id: string; name: string }[];
  titol?: string;
}) {
  const [values, setValues] = useState<ElementFormValues>(() => valorsInicials(tipus, element));
  const [key, setKey] = useState(`${tipus}-${element?.id ?? "nou"}`);
  const k = `${tipus}-${element?.id ?? "nou"}-${open}`;
  if (k !== key) { setKey(k); setValues(valorsInicials(tipus, element)); }
  const spec = TIPUS_CATALEG[tipus];
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!values.titol.trim()) return;
    await onSubmit(valorsABody(tipus, values));
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titol ?? (element?.id ? `Editar ${spec.label.toLowerCase()}` : `Nou: ${spec.label.toLowerCase()}`)}
      subtitle={spec.descripcio}
      width={tipus === "MESURA" || tipus === "ACTA" || tipus === "ENTITAT" ? 680 : 560}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button size="sm" onClick={() => submit()} loading={loading} disabled={!values.titol.trim()}>{element?.id ? "Desar canvis" : "Afegir"}</Button>
        </>
      }
    >
      <form onSubmit={submit} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(); }}>
        <ElementFields tipus={tipus} values={values} onChange={setValues} assignables={assignables} />
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
