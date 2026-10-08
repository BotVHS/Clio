"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowDown, ArrowUp, Building2, Check, ClipboardList, Flag, Layers, Plus, Save, Settings2, Trash2, X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import {
  ApiError, useActualitzarPrograma, useCanviarEstatPrograma, useEixosMutacions, useEliminarPrograma,
} from "@/lib/hooks-programa";
import { EIX_COLORS, PROGRAMA_ESTAT_LABEL, PUNT_ESTAT_LABEL, type ProgramaEstatT, type PuntEstatT } from "@/lib/programa/constants";
import type { DadesMunicipi, EixDTO, ProgramaConfiguracio } from "@/lib/programa/types";
import { formatEuros } from "@/lib/programa/tipus";
import { EstatProgramaChip, EstatPuntChip, formatData } from "../ui";
import { INPUT, INPUT_SM, LABEL, TagsField, missatgeError, useRutesPrograma } from "./shared";
import type { ProgramaCtx } from "./ProgramaWorkspace";

// ─── Utilitats ───────────────────────────────────────────────────────────────

function Seccio({ icon, titol, descripcio, children, accio }: { icon: typeof Layers; titol: string; descripcio?: string; children: ReactNode; accio?: ReactNode }) {
  const I = icon;
  return (
    <Card className="p-20 space-y-16">
      <div className="flex items-start gap-10">
        <div className="w-[30px] h-[30px] rounded-card bg-slate-100 text-slate-700 flex items-center justify-center flex-shrink-0"><I size={14} aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-bold text-text-primary">{titol}</h2>
          {descripcio && <p className="text-[12px] text-text-secondary mt-2">{descripcio}</p>}
        </div>
        {accio}
      </div>
      {children}
    </Card>
  );
}

function BarraDesar({ brut, loading, onDesar, onDesfer }: { brut: boolean; loading: boolean; onDesar: () => void; onDesfer: () => void }) {
  return (
    <div className="flex items-center justify-end gap-8 pt-12 border-t border-border">
      {brut && <span className="text-[11px] text-amber-700 mr-auto">Hi ha canvis sense desar</span>}
      <Button variant="ghost" size="sm" onClick={onDesfer} disabled={!brut}>Desfer</Button>
      <Button size="sm" onClick={onDesar} loading={loading} disabled={!brut}><Save size={12} aria-hidden /> Desar</Button>
    </div>
  );
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ─── Dades del programa ──────────────────────────────────────────────────────

function DadesPrograma({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const toast = useToast();
  const act = useActualitzarPrograma(programa.id);
  const inicial = { titol: programa.titol, lema: programa.lema ?? "", capLlistaNom: programa.capLlistaNom ?? "", dataEleccions: programa.dataEleccions?.slice(0, 10) ?? "" };
  const [v, setV] = useState(inicial);
  const clau = JSON.stringify(inicial);
  useEffect(() => { setV(JSON.parse(clau)); }, [clau]);
  const brut = !igual(v, inicial);

  const desa = async () => {
    if (v.titol.trim().length < 3) { toast.error("El títol ha de tenir almenys 3 caràcters"); return; }
    try {
      await act.mutateAsync({ titol: v.titol.trim(), lema: v.lema.trim() || null, capLlistaNom: v.capLlistaNom.trim() || null, dataEleccions: v.dataEleccions || null });
      toast.success("Dades del programa desades");
    } catch (e) {
      toast.error(missatgeError(e, "No s'han pogut desar les dades"));
    }
  };

  return (
    <Seccio icon={ClipboardList} titol="Dades del programa">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <div className="sm:col-span-2">
          <label htmlFor="cf-titol" className={LABEL}>Títol *</label>
          <input id="cf-titol" className={INPUT} value={v.titol} maxLength={200} onChange={(e) => setV({ ...v, titol: e.target.value })} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="cf-lema" className={LABEL}>Lema de campanya</label>
          <input id="cf-lema" className={INPUT} value={v.lema} maxLength={300} onChange={(e) => setV({ ...v, lema: e.target.value })} />
        </div>
        <div>
          <label htmlFor="cf-cap" className={LABEL}>Cap de llista</label>
          <input id="cf-cap" className={INPUT} value={v.capLlistaNom} maxLength={200} onChange={(e) => setV({ ...v, capLlistaNom: e.target.value })} />
        </div>
        <div>
          <label htmlFor="cf-data" className={LABEL}>Data de les eleccions</label>
          <input id="cf-data" type="date" className={INPUT} value={v.dataEleccions} onChange={(e) => setV({ ...v, dataEleccions: e.target.value })} />
        </div>
      </div>
      <BarraDesar brut={brut} loading={act.isPending} onDesar={desa} onDesfer={() => setV(inicial)} />
    </Seccio>
  );
}

// ─── Eixos ───────────────────────────────────────────────────────────────────

function SelectorColor({ value, onChange, label }: { value: string | null; onChange: (c: string) => void; label: string }) {
  const [obert, setObert] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-label={label}
        aria-expanded={obert}
        className="w-[26px] h-[26px] rounded-small border border-border flex items-center justify-center hover:border-text-tertiary"
      >
        <span className="w-[14px] h-[14px] rounded-full" style={{ background: value ?? "#94A3B8" }} />
      </button>
      {obert && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setObert(false)} aria-hidden />
          <div className="absolute z-20 top-[30px] left-0 bg-surface border border-border rounded-small shadow-card-hover p-6 grid grid-cols-4 gap-4 w-[124px]" role="listbox" aria-label="Colors">
            {EIX_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="option"
                aria-selected={c === value}
                onClick={() => { onChange(c); setObert(false); }}
                className="w-[24px] h-[24px] rounded-full flex items-center justify-center ring-offset-1 hover:ring-2 hover:ring-border"
                style={{ background: c }}
                aria-label={`Color ${c}`}
              >
                {c === value && <Check size={11} className="text-white" aria-hidden />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EixRow({ eix, index, total, mut, onMoure }: { eix: EixDTO; index: number; total: number; mut: ReturnType<typeof useEixosMutacions>; onMoure: (dir: -1 | 1) => void }) {
  const toast = useToast();
  const [nom, setNom] = useState(eix.nom);
  const [desc, setDesc] = useState(eix.descripcio ?? "");
  const [esborrant, setEsborrant] = useState(false);
  useEffect(() => { setNom(eix.nom); setDesc(eix.descripcio ?? ""); }, [eix.nom, eix.descripcio]);

  const desa = async (b: { nom?: string; descripcio?: string | null; color?: string | null }) => {
    try {
      await mut.actualitzar.mutateAsync({ eixId: eix.id, ...b });
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar l'eix"));
      setNom(eix.nom);
      setDesc(eix.descripcio ?? "");
    }
  };
  const desaNom = () => {
    const n = nom.trim();
    if (!n) { setNom(eix.nom); return; }
    if (n !== eix.nom) desa({ nom: n });
  };
  const desaDesc = () => {
    const d = desc.trim();
    if (d !== (eix.descripcio ?? "")) desa({ descripcio: d || null });
  };
  const elimina = async () => {
    try {
      await mut.eliminar.mutateAsync(eix.id);
      toast.success(`Eix «${eix.nom}» eliminat`);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut eliminar l'eix"));
      setEsborrant(false);
    }
  };

  return (
    <li className="py-10 first:pt-0 last:pb-0">
      <div className="flex items-start gap-8">
        <div className="flex flex-col gap-2 pt-2">
          <button type="button" disabled={index === 0 || mut.ordenar.isPending} onClick={() => onMoure(-1)} className="p-2 rounded text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30" aria-label={`Pujar ${eix.nom}`}><ArrowUp size={12} /></button>
          <button type="button" disabled={index === total - 1 || mut.ordenar.isPending} onClick={() => onMoure(1)} className="p-2 rounded text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30" aria-label={`Baixar ${eix.nom}`}><ArrowDown size={12} /></button>
        </div>
        <div className="pt-4"><SelectorColor value={eix.color} onChange={(c) => desa({ color: c })} label={`Color de ${eix.nom}`} /></div>
        <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-6">
          <input
            aria-label="Nom de l'eix"
            className={`${INPUT} font-medium`}
            value={nom}
            maxLength={120}
            onChange={(e) => setNom(e.target.value)}
            onBlur={desaNom}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setNom(eix.nom); (e.target as HTMLInputElement).blur(); } }}
          />
          <input
            aria-label="Descripció de l'eix"
            className={INPUT}
            value={desc}
            maxLength={500}
            placeholder="Descripció breu (opcional)"
            onChange={(e) => setDesc(e.target.value)}
            onBlur={desaDesc}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          />
        </div>
        <div className="flex items-center gap-6 pt-4 flex-shrink-0">
          <span className="text-[11px] text-text-tertiary tabular-nums whitespace-nowrap hidden sm:inline">{eix.totalPunts} {eix.totalPunts === 1 ? "punt" : "punts"}</span>
          {!esborrant && (
            <button type="button" onClick={() => setEsborrant(true)} className="p-6 rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50" aria-label={`Eliminar l'eix ${eix.nom}`} title="Eliminar">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
      {esborrant && (
        <div className="mt-8 ml-[70px] flex items-center gap-8 flex-wrap bg-red-50 border border-red-200 rounded-small px-10 py-8">
          <AlertTriangle size={13} className="text-red-600" aria-hidden />
          <span className="text-[12px] text-red-700 flex-1">
            {eix.totalPunts > 0 ? `Els ${eix.totalPunts} punts d'aquest eix passaran a «Sense eix».` : "L'eix no té punts."} Vols eliminar-lo?
          </span>
          <Button size="sm" variant="danger" onClick={elimina} loading={mut.eliminar.isPending}>Eliminar l&apos;eix</Button>
          <Button size="sm" variant="ghost" onClick={() => setEsborrant(false)}>Cancel·lar</Button>
        </div>
      )}
    </li>
  );
}

function Eixos({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const toast = useToast();
  const mut = useEixosMutacions(programa.id);
  const eixos = programa.eixos.slice().sort((a, b) => a.ordre - b.ordre);
  const [nom, setNom] = useState("");
  const usats = eixos.map((e) => e.color);
  const colorNou = EIX_COLORS.find((c) => !usats.includes(c)) ?? EIX_COLORS[eixos.length % EIX_COLORS.length];

  const moure = async (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= eixos.length) return;
    const ids = eixos.map((e) => e.id);
    const t = ids[i]; ids[i] = ids[j]; ids[j] = t;
    try {
      await mut.ordenar.mutateAsync(ids);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut reordenar"));
    }
  };

  const afegeix = async () => {
    const n = nom.trim();
    if (!n) return;
    try {
      await mut.crear.mutateAsync({ nom: n, color: colorNou });
      setNom("");
      toast.success(`Eix «${n}» creat`);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut crear l'eix"));
    }
  };

  return (
    <Seccio icon={Layers} titol="Eixos del programa" descripcio="Els grans blocs temàtics. L'ordre és el del document final; els canvis es desen automàticament.">
      {eixos.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Encara no hi ha eixos.</p>
      ) : (
        <ul className="divide-y divide-border">
          {eixos.map((e, i) => <EixRow key={e.id} eix={e} index={i} total={eixos.length} mut={mut} onMoure={(d) => moure(i, d)} />)}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); afegeix(); }} className="flex items-center gap-8 pt-12 border-t border-border">
        <span className="w-[14px] h-[14px] rounded-full flex-shrink-0 ml-[30px]" style={{ background: colorNou }} aria-hidden />
        <label htmlFor="cf-eix-nou" className="sr-only">Nom del nou eix</label>
        <input id="cf-eix-nou" className={INPUT} value={nom} maxLength={120} placeholder="Nom del nou eix…" onChange={(e) => setNom(e.target.value)} />
        <Button type="submit" size="sm" variant="secondary" loading={mut.crear.isPending} disabled={!nom.trim()}><Plus size={12} aria-hidden /> Afegir</Button>
      </form>
    </Seccio>
  );
}

// ─── Dades del municipi ──────────────────────────────────────────────────────

interface DadesForm {
  poblacio: string;
  alcalde: string;
  partitGovern: string;
  pressupostTotal: string;
  composicioPle: { partit: string; regidors: string }[];
  notes: string;
}

function aForm(d: DadesMunicipi | null): DadesForm {
  return {
    poblacio: d?.poblacio != null ? String(d.poblacio) : "",
    alcalde: d?.alcalde ?? "",
    partitGovern: d?.partitGovern ?? "",
    pressupostTotal: d?.pressupostTotal != null ? String(d.pressupostTotal) : "",
    composicioPle: (d?.composicioPle ?? []).map((c) => ({ partit: c.partit, regidors: String(c.regidors) })),
    notes: d?.notes ?? "",
  };
}

function DadesMunicipiSeccio({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const toast = useToast();
  const act = useActualitzarPrograma(programa.id);
  const inicial = aForm(programa.dadesMunicipi);
  const clau = JSON.stringify(inicial);
  const [v, setV] = useState<DadesForm>(inicial);
  useEffect(() => { setV(JSON.parse(clau)); }, [clau]);
  const brut = !igual(v, inicial);
  const totalRegidors = v.composicioPle.reduce((a, c) => a + (Number(c.regidors) || 0), 0);
  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));

  const desa = async () => {
    const dades: DadesMunicipi = {
      poblacio: num(v.poblacio),
      alcalde: v.alcalde.trim() || null,
      partitGovern: v.partitGovern.trim() || null,
      pressupostTotal: num(v.pressupostTotal),
      composicioPle: v.composicioPle.filter((c) => c.partit.trim()).map((c) => ({ partit: c.partit.trim(), regidors: Number(c.regidors) || 0 })),
      notes: v.notes.trim() || null,
    };
    if ((dades.poblacio != null && !isFinite(dades.poblacio)) || (dades.pressupostTotal != null && !isFinite(dades.pressupostTotal))) {
      toast.error("Revisa els camps numèrics");
      return;
    }
    try {
      await act.mutateAsync({ dadesMunicipi: dades });
      toast.success("Dades del municipi desades");
    } catch (e) {
      toast.error(missatgeError(e, "No s'han pogut desar les dades"));
    }
  };

  const setFila = (i: number, p: Partial<{ partit: string; regidors: string }>) =>
    setV({ ...v, composicioPle: v.composicioPle.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  return (
    <Seccio icon={Building2} titol="Dades del municipi" descripcio={`Context que fan servir l'assistent IA i els documents${programa.espai?.nom ? ` · ${programa.espai.nom}` : ""}.`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <div>
          <label htmlFor="dm-pob" className={LABEL}>Població (habitants)</label>
          <input id="dm-pob" inputMode="numeric" className={INPUT} value={v.poblacio} onChange={(e) => setV({ ...v, poblacio: e.target.value })} />
        </div>
        <div>
          <label htmlFor="dm-press" className={LABEL}>Pressupost municipal total (€)</label>
          <input id="dm-press" inputMode="decimal" className={INPUT} value={v.pressupostTotal} onChange={(e) => setV({ ...v, pressupostTotal: e.target.value })} />
          {num(v.pressupostTotal) != null && isFinite(num(v.pressupostTotal)!) && <p className="text-[11px] text-text-tertiary mt-3">{formatEuros(num(v.pressupostTotal))}</p>}
        </div>
        <div>
          <label htmlFor="dm-alc" className={LABEL}>Alcalde/ssa actual</label>
          <input id="dm-alc" className={INPUT} value={v.alcalde} onChange={(e) => setV({ ...v, alcalde: e.target.value })} />
        </div>
        <div>
          <label htmlFor="dm-govern" className={LABEL}>Partit (o partits) de govern</label>
          <input id="dm-govern" className={INPUT} value={v.partitGovern} onChange={(e) => setV({ ...v, partitGovern: e.target.value })} />
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between mb-6">
          <p className={LABEL}>Composició del ple</p>
          {v.composicioPle.length > 0 && <span className="text-[11px] text-text-tertiary tabular-nums">{totalRegidors} regidors</span>}
        </div>
        {v.composicioPle.length > 0 && (
          <ul className="space-y-6 mb-8">
            {v.composicioPle.map((c, i) => (
              <li key={i} className="flex items-center gap-8">
                <input aria-label={`Partit ${i + 1}`} className={`${INPUT} flex-1`} value={c.partit} placeholder="Sigles del partit" onChange={(e) => setFila(i, { partit: e.target.value })} />
                <input aria-label={`Regidors de ${c.partit || `partit ${i + 1}`}`} inputMode="numeric" className={`${INPUT} w-[90px]`} value={c.regidors} placeholder="Regidors" onChange={(e) => setFila(i, { regidors: e.target.value.replace(/\D/g, "") })} />
                <button type="button" onClick={() => setV({ ...v, composicioPle: v.composicioPle.filter((_, j) => j !== i) })} className="p-6 rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50" aria-label="Treure la fila"><X size={13} /></button>
              </li>
            ))}
          </ul>
        )}
        <Button size="sm" variant="dashed" onClick={() => setV({ ...v, composicioPle: v.composicioPle.concat({ partit: "", regidors: "" }) })}><Plus size={12} aria-hidden /> Afegir partit</Button>
      </div>
      <div>
        <label htmlFor="dm-notes" className={LABEL}>Notes de context</label>
        <textarea id="dm-notes" className={`${INPUT} min-h-[80px] resize-y`} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="Situació política, temes calents, majories, etc." />
      </div>
      <BarraDesar brut={brut} loading={act.isPending} onDesar={desa} onDesfer={() => setV(inicial)} />
    </Seccio>
  );
}

// ─── Configuració ────────────────────────────────────────────────────────────

function CasellaOpcio({ id, checked, onChange, titol, desc, disabled }: { id: string; checked: boolean; onChange: (b: boolean) => void; titol: string; desc: string; disabled?: boolean }) {
  return (
    <label htmlFor={id} className={`flex items-start gap-10 ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}>
      <input id={id} type="checkbox" className="accent-[#0f4c81] mt-[3px] w-[15px] h-[15px]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[13px] font-medium text-text-primary">{titol}</span>
        <span className="block text-[11px] text-text-tertiary mt-1">{desc}</span>
      </span>
    </label>
  );
}

function ConfiguracioSeccio({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const toast = useToast();
  const act = useActualitzarPrograma(programa.id);
  const cfg0: ProgramaConfiguracio = programa.configuracio ?? {};
  const inicial = {
    partitsRivals: cfg0.partitsRivals ?? [],
    barris: cfg0.barris ?? [],
    transversals: cfg0.transversals ?? [],
    coordinadorPotAprovar: !!cfg0.coordinadorPotAprovar,
    incloureCostos: cfg0.document?.incloureCostos ?? true,
    incloureCalendari: cfg0.document?.incloureCalendari ?? true,
    incloureIndicadors: cfg0.document?.incloureIndicadors ?? true,
  };
  const clau = JSON.stringify(inicial);
  const [v, setV] = useState(inicial);
  useEffect(() => { setV(JSON.parse(clau)); }, [clau]);
  const brut = !igual(v, inicial);
  const { can } = useMunicipi();
  const esCap = can("programa.aprovar", "EDIT");

  const desa = async () => {
    const configuracio: ProgramaConfiguracio = {
      ...cfg0,
      partitsRivals: v.partitsRivals,
      barris: v.barris,
      transversals: v.transversals,
      coordinadorPotAprovar: v.coordinadorPotAprovar,
      document: { ...(cfg0.document ?? {}), incloureCostos: v.incloureCostos, incloureCalendari: v.incloureCalendari, incloureIndicadors: v.incloureIndicadors },
    };
    try {
      await act.mutateAsync({ configuracio });
      toast.success("Configuració desada");
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar la configuració"));
    }
  };

  return (
    <Seccio icon={Settings2} titol="Configuració" descripcio="Context de campanya per a l'assistent i opcions del document final.">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-14">
        <div>
          <label htmlFor="cf-rivals" className={LABEL}>Partits rivals</label>
          <TagsField id="cf-rivals" value={v.partitsRivals} onChange={(x) => setV({ ...v, partitsRivals: x })} placeholder="Sigles i Enter" />
        </div>
        <div>
          <label htmlFor="cf-barris" className={LABEL}>Barris i nuclis</label>
          <TagsField id="cf-barris" value={v.barris} onChange={(x) => setV({ ...v, barris: x })} placeholder="Nom i Enter" />
        </div>
        <div>
          <label htmlFor="cf-transv" className={LABEL}>Eixos transversals</label>
          <TagsField id="cf-transv" value={v.transversals} onChange={(x) => setV({ ...v, transversals: x })} placeholder="p. ex. Gent gran, Digitalització" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 pt-14 border-t border-border">
        <div className="space-y-10">
          <p className={LABEL}>Aprovació de punts</p>
          <CasellaOpcio
            id="cf-coord-aprova"
            checked={v.coordinadorPotAprovar}
            onChange={(b) => setV({ ...v, coordinadorPotAprovar: b })}
            titol="La coordinació pot aprovar punts"
            desc={esCap ? "Delegues l'aprovació de punts a la coordinació del programa." : "Només el cap de llista pot canviar aquesta opció."}
            disabled={!esCap}
          />
        </div>
        <div className="space-y-10">
          <p className={LABEL}>Document del programa</p>
          <CasellaOpcio id="cf-doc-cost" checked={v.incloureCostos} onChange={(b) => setV({ ...v, incloureCostos: b })} titol="Incloure costos" desc="Imports estimats i finançament de les mesures." />
          <CasellaOpcio id="cf-doc-cal" checked={v.incloureCalendari} onChange={(b) => setV({ ...v, incloureCalendari: b })} titol="Incloure calendari" desc="Any de mandat en què s'executa cada mesura." />
          <CasellaOpcio id="cf-doc-ind" checked={v.incloureIndicadors} onChange={(b) => setV({ ...v, incloureIndicadors: b })} titol="Incloure indicadors" desc="KPI i metes per avaluar el compliment." />
        </div>
      </div>
      <BarraDesar brut={brut} loading={act.isPending} onDesar={desa} onDesfer={() => setV(inicial)} />
    </Seccio>
  );
}

// ─── Estat del programa ──────────────────────────────────────────────────────

const TRANSICIONS: Record<ProgramaEstatT, { a: ProgramaEstatT; label: string; desc: string; perill?: boolean }[]> = {
  EN_PREPARACIO: [
    { a: "EN_REVISIO", label: "Enviar a revisió final", desc: "El programa queda a punt per a la validació del cap de llista." },
    { a: "ARXIVAT", label: "Arxivar", desc: "Deixa el programa en només lectura.", perill: true },
  ],
  EN_REVISIO: [
    { a: "APROVAT", label: "Aprovar el programa", desc: "Requereix que tots els punts estiguin aprovats o descartats. Només el cap de llista." },
    { a: "EN_PREPARACIO", label: "Tornar a preparació", desc: "Reobre la feina de l'equip." },
    { a: "ARXIVAT", label: "Arxivar", desc: "Deixa el programa en només lectura.", perill: true },
  ],
  APROVAT: [
    { a: "PUBLICAT", label: "Marcar com a publicat", desc: "El programa s'ha fet públic." },
    { a: "EN_PREPARACIO", label: "Reobrir", desc: "Torna a preparació per fer-hi canvis." },
    { a: "ARXIVAT", label: "Arxivar", desc: "Deixa el programa en només lectura.", perill: true },
  ],
  PUBLICAT: [
    { a: "APROVAT", label: "Despublicar", desc: "Torna a l'estat d'aprovat." },
    { a: "ARXIVAT", label: "Arxivar", desc: "Deixa el programa en només lectura.", perill: true },
  ],
  ARXIVAT: [{ a: "EN_PREPARACIO", label: "Desarxivar", desc: "Torna el programa a preparació." }],
};

interface Pendent { id: string; titol: string; estat: PuntEstatT }

function EstatPrograma({ ctx }: { ctx: ProgramaCtx }) {
  const rutes = useRutesPrograma();
  const { programa } = ctx;
  const toast = useToast();
  const canviar = useCanviarEstatPrograma(programa.id);
  const [confirmant, setConfirmant] = useState<ProgramaEstatT | null>(null);
  const [pendents, setPendents] = useState<Pendent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { can } = useMunicipi();
  const esCap = can("programa.aprovar", "EDIT");

  const executa = async (a: ProgramaEstatT) => {
    setError(null);
    setPendents(null);
    try {
      await canviar.mutateAsync(a);
      toast.success(`Programa: ${PROGRAMA_ESTAT_LABEL[a].toLowerCase()}`);
      setConfirmant(null);
    } catch (e) {
      setConfirmant(null);
      if (e instanceof ApiError && Array.isArray(e.extra?.pendents)) setPendents(e.extra!.pendents as Pendent[]);
      setError(missatgeError(e, "No s'ha pogut canviar l'estat"));
    }
  };

  const fites: { label: string; data: string | null }[] = [
    { label: "Creat", data: programa.createdAt },
    { label: "Aprovat", data: programa.aprovatAt },
    { label: "Publicat", data: programa.publicatAt },
  ];

  return (
    <Seccio icon={Flag} titol="Estat del programa" accio={<EstatProgramaChip estat={programa.estat} />}>
      <div className="flex flex-wrap gap-x-20 gap-y-4 text-[12px] text-text-secondary">
        {fites.filter((f) => f.data).map((f) => <span key={f.label}>{f.label}: <span className="text-text-primary">{formatData(f.data)}</span></span>)}
      </div>
      <ul className="space-y-8">
        {TRANSICIONS[programa.estat].map((t) => {
          const bloquejat = t.a === "APROVAT" && !esCap;
          const conf = confirmant === t.a;
          return (
            <li key={t.a} className={`flex items-center gap-10 flex-wrap border rounded-small px-12 py-10 ${t.perill ? "border-border" : "border-border"} ${conf ? "bg-background" : ""}`}>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-text-primary">{t.label}</p>
                <p className="text-[11px] text-text-tertiary mt-1">{bloquejat ? "Només el cap de llista pot aprovar el programa." : t.desc}</p>
              </div>
              {conf ? (
                <span className="flex items-center gap-6">
                  <Button size="sm" variant={t.perill ? "danger" : "primary"} onClick={() => executa(t.a)} loading={canviar.isPending}>Confirmar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmant(null)}>Cancel·lar</Button>
                </span>
              ) : (
                <Button size="sm" variant={t.perill ? "ghost" : "secondary"} disabled={bloquejat || canviar.isPending} onClick={() => setConfirmant(t.a)}>{t.label}</Button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <div className="border border-red-200 bg-red-50 rounded-small px-12 py-10 space-y-8" role="alert">
          <p className="text-[12px] font-medium text-red-700 flex items-center gap-6"><AlertTriangle size={13} aria-hidden />{error}</p>
          {pendents && pendents.length > 0 && (
            <ul className="divide-y divide-red-100 bg-surface border border-red-100 rounded-small max-h-[220px] overflow-y-auto">
              {pendents.map((p) => (
                <li key={p.id}>
                  <Link href={rutes.punt(programa.id, p.id)} className="flex items-center gap-8 px-10 py-6 text-[12px] text-text-primary hover:bg-background">
                    <span className="truncate flex-1">{p.titol}</span>
                    {PUNT_ESTAT_LABEL[p.estat] ? <EstatPuntChip estat={p.estat} /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Seccio>
  );
}

// ─── Zona de perill ──────────────────────────────────────────────────────────

function ZonaPerill({ ctx }: { ctx: ProgramaCtx }) {
  const { programa } = ctx;
  const router = useRouter();
  const rutes = useRutesPrograma();
  const toast = useToast();
  const eliminar = useEliminarPrograma(programa.id);
  const [confirm, setConfirm] = useState("");
  const pot = programa.estat === "ARXIVAT" && programa.capacitats.eliminar;
  if (!programa.capacitats.eliminar) return null;

  const elimina = async () => {
    try {
      await eliminar.mutateAsync();
      toast.success("Programa eliminat");
      router.push(rutes.llista(true));
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut eliminar el programa"));
    }
  };

  return (
    <div className="border border-red-200 rounded-card p-20 space-y-12 bg-red-50/30">
      <div className="flex items-start gap-10">
        <div className="w-[30px] h-[30px] rounded-card bg-red-100 text-red-700 flex items-center justify-center flex-shrink-0"><Trash2 size={14} aria-hidden /></div>
        <div>
          <h2 className="text-[14px] font-bold text-red-800">Zona de perill</h2>
          <p className="text-[12px] text-red-700/90 mt-2">
            Eliminar el programa esborra definitivament tots els punts, elements, comentaris, versions i fitxers. {pot ? "" : "Primer cal arxivar-lo."}
          </p>
        </div>
      </div>
      {pot && (
        <div className="flex items-center gap-8 flex-wrap">
          <label htmlFor="zp-confirm" className="text-[12px] text-text-secondary">Escriu <strong className="font-mono">ELIMINAR</strong> per confirmar:</label>
          <input id="zp-confirm" className={`${INPUT_SM} w-[140px]`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
          <Button size="sm" variant="danger" disabled={confirm !== "ELIMINAR"} loading={eliminar.isPending} onClick={elimina}><Trash2 size={12} aria-hidden /> Eliminar el programa</Button>
        </div>
      )}
    </div>
  );
}

export function ConfiguracioTab({ ctx }: { ctx: ProgramaCtx }) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-16 items-start">
      <div className="space-y-16">
        <DadesPrograma ctx={ctx} />
        <Eixos ctx={ctx} />
        <EstatPrograma ctx={ctx} />
      </div>
      <div className="space-y-16">
        <DadesMunicipiSeccio ctx={ctx} />
        <ConfiguracioSeccio ctx={ctx} />
        <ZonaPerill ctx={ctx} />
      </div>
    </div>
  );
}
