"use client";

/**
 * G5 · Calendari de publicació (subpestanya «Calendari» d'Altaveu): vista de
 * mes, de setmana i llista; entrades amb exportació, xarxa, data i hora, estat
 * i notes; filtre per àmbit. No publica res automàticament: és una agenda
 * compartida (l'URL de la publicació s'hi enganxa a mà).
 */

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PublicacioResum } from "@/lib/altaveu/api-v3";
import { NOM_XARXA, XARXES_CALENDARI, iniciSetmana, rangVista, type VistaCalendari } from "@/lib/altaveu/colaboracio/regles";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useAmbitAltaveu, usePotAltaveu } from "../AltaveuApp";
import { altaveuFetch, useProjectes } from "../useAltaveu";
import { ConfirmaDialog, PestanyesFiltre } from "../exportacions/comuns";

const enc = encodeURIComponent;
const selectCls = "h-[32px] max-w-full rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary hover:border-slate-300 focus:outline-none focus:border-brand/60";
const DIES = ["dl.", "dt.", "dc.", "dj.", "dv.", "ds.", "dg."];
const ESTATS: Record<PublicacioResum["estat"], string> = { PLANIFICAT: "Planificat", PUBLICAT: "Publicat", CANCELLAT: "Cancel·lat" };

function clau(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("ca", { hour: "2-digit", minute: "2-digit" });
}
function nomXarxa(x: string): string {
  return NOM_XARXA[x] ?? x;
}
/** Valor per a <input type="datetime-local"> (hora local) */
function local(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function usePublicacions(vista: VistaCalendari, data: Date, ambit: string) {
  const { de, a } = rangVista(vista, data);
  return useQuery({
    queryKey: ["altaveu", "p7", "calendari", de.toISOString(), a.toISOString(), ambit],
    queryFn: () => altaveuFetch<{ publicacions: PublicacioResum[] }>(`/api/altaveu/calendari?de=${enc(de.toISOString())}&a=${enc(a.toISOString())}${ambit ? `&ambit=${enc(ambit)}` : ""}`).then((d) => d.publicacions),
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function Calendari() {
  const ambitApp = useAmbitAltaveu();
  const pot = usePotAltaveu();
  const [vista, setVista] = useState<VistaCalendari>("mes");
  const [data, setData] = useState(() => new Date());
  const [ambit, setAmbit] = useState(ambitApp.espai ? `mun:${ambitApp.espai.slug}` : "");
  const [editant, setEditant] = useState<{ p: PublicacioResum | null; data: Date } | null>(null);
  const q = usePublicacions(vista, data, ambit);
  const projectes = useProjectes({});
  const municipis = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projectes.data?.projectes ?? []) if (p.ambit) m.set(p.ambit.slug, p.ambit.nom);
    return Array.from(m.entries()).sort((x, y) => x[1].localeCompare(y[1], "ca"));
  }, [projectes.data]);
  const perDia = useMemo(() => {
    const m = new Map<string, PublicacioResum[]>();
    for (const p of q.data ?? []) {
      const k = clau(new Date(p.dataHora));
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return m;
  }, [q.data]);

  const mou = (n: number) => {
    const d = new Date(data);
    if (vista === "mes") d.setMonth(d.getMonth() + n);
    else d.setDate(d.getDate() + n * (vista === "setmana" ? 7 : 30));
    setData(d);
  };
  const titol = vista === "mes" ? data.toLocaleDateString("ca", { month: "long", year: "numeric" }) : vista === "setmana" ? `Setmana del ${iniciSetmana(data).toLocaleDateString("ca", { day: "numeric", month: "short" })}` : `Des del ${data.toLocaleDateString("ca", { day: "numeric", month: "short" })}`;
  const { de, a } = rangVista(vista, data);
  const dies: Date[] = [];
  for (let d = new Date(de); d < a; d.setDate(d.getDate() + 1)) dies.push(new Date(d));
  const avui = clau(new Date());
  const nova = (d: Date) => {
    if (!pot.crear) return;
    const x = new Date(d);
    x.setHours(10, 0, 0, 0);
    setEditant({ p: null, data: x });
  };

  return (
    <div className="max-w-[1180px] space-y-10">
      <div className="flex flex-wrap items-center gap-x-16 gap-y-8 border-b border-border">
        <PestanyesFiltre
          label="Vista"
          valor={vista}
          onChange={setVista}
          opcions={[
            { id: "mes", label: "Mes" },
            { id: "setmana", label: "Setmana" },
            { id: "llista", label: "Llista" },
          ]}
        />
        <div className="ml-auto flex flex-wrap items-center gap-8 pb-4 max-w-full">
          {!ambitApp.espai && (
            <select aria-label="Àmbit" value={ambit} onChange={(e) => setAmbit(e.target.value)} className={`${selectCls} flex-1 min-w-[140px] sm:flex-none`}>
              <option value="">Tots els àmbits</option>
              <option value="meus">Els meus projectes</option>
              <option value="org">Sense municipi</option>
              {municipis.map(([slug, nom]) => (
                <option key={slug} value={`mun:${slug}`}>
                  {nom}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => mou(-1)} aria-label="Anterior" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small border border-border hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <ChevronLeft size={14} aria-hidden />
          </button>
          <button type="button" onClick={() => setData(new Date())} className="h-[32px] px-10 rounded-small border border-border text-[12px] hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            Avui
          </button>
          <button type="button" onClick={() => mou(1)} aria-label="Següent" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small border border-border hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <ChevronRight size={14} aria-hidden />
          </button>
          {pot.crear && (
            <ActionButton size="bar" onClick={() => nova(new Date())}>
              Nova entrada
            </ActionButton>
          )}
        </div>
      </div>
      <h2 className="text-[15px] font-semibold text-text-primary first-letter:uppercase">{titol}</h2>

      {q.isError ? (
        <p role="alert" className="text-[13px] text-red-700">
          No s&apos;ha pogut carregar el calendari.
        </p>
      ) : vista === "llista" ? (
        <div className="bg-surface border border-border rounded-card overflow-hidden">
          {!(q.data ?? []).length ? (
            <p className="h-[56px] px-12 flex items-center text-[13px] text-text-secondary">{q.isLoading ? "Carregant…" : "Cap publicació planificada en aquest període."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {(q.data ?? []).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setEditant({ p, data: new Date(p.dataHora) })} className="w-full text-left grid grid-cols-[120px_minmax(0,1fr)_120px_100px] items-center gap-12 min-h-[48px] px-12 hover:bg-background">
                    <span className="font-mono tabular-nums text-[12px] text-text-secondary">
                      {new Date(p.dataHora).toLocaleDateString("ca", { day: "numeric", month: "short" })} {hora(p.dataHora)}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary truncate">{p.projecteTitol}</span>
                      {p.notes && <span className="block text-[12px] text-text-tertiary truncate">{p.notes}</span>}
                    </span>
                    <span className="text-[12px] text-text-secondary">{nomXarxa(p.xarxa)}</span>
                    <Estat e={p.estat} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border">
            {DIES.map((d) => (
              <span key={d} className="h-[28px] px-8 flex items-center text-[11px] text-text-tertiary">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {dies.map((d) => {
              const k = clau(d);
              const fora = vista === "mes" && d.getMonth() !== data.getMonth();
              const entrades = perDia.get(k) ?? [];
              return (
                <div key={k} className={`border-b border-r border-border p-4 space-y-2 ${vista === "setmana" ? "min-h-[240px]" : "min-h-[96px]"} ${fora ? "bg-background/60" : ""}`} onDoubleClick={() => nova(d)}>
                  <span className={`block font-mono tabular-nums text-[11px] ${k === avui ? "text-brand font-semibold" : fora ? "text-text-tertiary" : "text-text-secondary"}`}>{d.getDate()}</span>
                  {entrades.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setEditant({ p, data: new Date(p.dataHora) })}
                      title={`${p.projecteTitol} · ${nomXarxa(p.xarxa)} · ${ESTATS[p.estat]}`}
                      className={`w-full text-left px-4 py-2 rounded-[3px] text-[11px] truncate hover:bg-background ${p.estat === "CANCELLAT" ? "line-through text-text-tertiary" : p.estat === "PUBLICAT" ? "text-text-secondary" : "text-text-primary"}`}
                    >
                      <span className="font-mono tabular-nums text-text-tertiary">{hora(p.dataHora)}</span> {nomXarxa(p.xarxa)} · {p.projecteTitol}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {editant && <DialegPublicacio inicial={editant.p} data={editant.data} onTanca={() => setEditant(null)} />}
    </div>
  );
}

function Estat({ e }: { e: PublicacioResum["estat"] }) {
  return (
    <span className="flex items-center gap-6 text-[12px] text-text-secondary">
      <span className={`w-[6px] h-[6px] rounded-full ${e === "PLANIFICAT" ? "bg-brand" : "bg-slate-300"}`} aria-hidden />
      {ESTATS[e]}
    </span>
  );
}

function DialegPublicacio({ inicial, data, onTanca }: { inicial: PublicacioResum | null; data: Date; onTanca: () => void }) {
  const qc = useQueryClient();
  const { error: toastError } = useToast();
  const projectes = useProjectes({});
  const [projecteId, setProjecteId] = useState(inicial?.projecteId ?? "");
  const [exportId, setExportId] = useState(inicial?.exportId ?? "");
  const [xarxa, setXarxa] = useState(inicial?.xarxa ?? "instagram");
  const [dataHora, setDataHora] = useState(local(inicial ? new Date(inicial.dataHora) : data));
  const [estat, setEstat] = useState<PublicacioResum["estat"]>(inicial?.estat ?? "PLANIFICAT");
  const [notes, setNotes] = useState(inicial?.notes ?? "");
  const [url, setUrl] = useState(inicial?.url ?? "");
  const [elimina, setElimina] = useState(false);
  const exportacions = useQuery({
    queryKey: ["altaveu", "p7", "exports-projecte", projecteId],
    queryFn: () => altaveuFetch<{ exportacions: Array<{ id: string; format: string; estat: string; createdAt: string; nomFitxer: string }> }>(`/api/altaveu/projectes/${enc(projecteId)}/exportacions`).then((d) => d.exportacions.filter((e) => e.estat === "COMPLETAT")),
    enabled: !!projecteId,
  });
  const refresca = () => qc.invalidateQueries({ queryKey: ["altaveu", "p7", "calendari"] });
  const desa = useMutation({
    mutationFn: () => {
      const cos = { exportId: exportId || null, xarxa, dataHora: new Date(dataHora).toISOString(), estat, notes: notes.trim() || null, url: url.trim() || null };
      return inicial
        ? altaveuFetch(`/api/altaveu/calendari/${enc(inicial.id)}`, { method: "PATCH", body: JSON.stringify(cos) })
        : altaveuFetch(`/api/altaveu/calendari`, { method: "POST", body: JSON.stringify({ ...cos, projecteId }) });
    },
    onSuccess: () => {
      void refresca();
      onTanca();
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut desar"),
  });
  const esborra = useMutation({
    mutationFn: () => altaveuFetch(`/api/altaveu/calendari/${enc(inicial!.id)}`, { method: "DELETE" }),
    onSuccess: () => {
      void refresca();
      onTanca();
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "No s'ha pogut eliminar"),
  });
  const camp = "block space-y-4";
  const etiqueta = "block text-[12px] text-text-secondary";
  return (
    <Modal open onClose={onTanca} title={inicial ? "Publicació" : "Nova publicació"} width={480}>
      <form
        className="space-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          if (!projecteId || !dataHora || !xarxa.trim()) return;
          desa.mutate();
        }}
      >
        <label className={camp}>
          <span className={etiqueta}>Projecte</span>
          <select value={projecteId} disabled={!!inicial} onChange={(e) => { setProjecteId(e.target.value); setExportId(""); }} required className={`${selectCls} w-full`}>
            <option value="">Tria un projecte</option>
            {inicial && !projectes.data?.projectes.some((p) => p.id === inicial.projecteId) && <option value={inicial.projecteId}>{inicial.projecteTitol}</option>}
            {(projectes.data?.projectes ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.titol}
                {p.ambit ? ` · ${p.ambit.nom}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className={camp}>
          <span className={etiqueta}>Exportació</span>
          <select value={exportId} onChange={(e) => setExportId(e.target.value)} className={`${selectCls} w-full`} disabled={!projecteId}>
            <option value="">Sense exportació concreta</option>
            {(exportacions.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.format} · {new Date(x.createdAt).toLocaleDateString("ca")}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-8">
          <label className={camp}>
            <span className={etiqueta}>Xarxa</span>
            <input list="p7-xarxes" value={xarxa} onChange={(e) => setXarxa(e.target.value)} maxLength={40} required className={`${selectCls} w-full`} />
            <datalist id="p7-xarxes">
              {XARXES_CALENDARI.map((x) => (
                <option key={x} value={x}>
                  {NOM_XARXA[x]}
                </option>
              ))}
            </datalist>
          </label>
          <label className={camp}>
            <span className={etiqueta}>Data i hora</span>
            <input type="datetime-local" value={dataHora} onChange={(e) => setDataHora(e.target.value)} required className={`${selectCls} w-full font-mono`} />
          </label>
        </div>
        <label className={camp}>
          <span className={etiqueta}>Estat</span>
          <select value={estat} onChange={(e) => setEstat(e.target.value as PublicacioResum["estat"])} className={`${selectCls} w-full`}>
            {Object.entries(ESTATS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className={camp}>
          <span className={etiqueta}>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={4000} className="w-full rounded-small border border-border bg-surface px-8 py-6 text-[12px]" />
        </label>
        <label className={camp}>
          <span className={etiqueta}>Enllaç de la publicació</span>
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://" className={`${selectCls} w-full`} />
        </label>
        <div className="flex items-center gap-8 pt-4">
          {inicial && (
            <ActionButton type="button" variant="secondary" size="bar" onClick={() => setElimina(true)}>
              Elimina
            </ActionButton>
          )}
          <span className="flex-1" />
          <ActionButton type="button" variant="secondary" size="bar" onClick={onTanca}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" size="bar" loading={desa.isPending} disabled={!projecteId}>
            Desa
          </ActionButton>
        </div>
      </form>
      <ConfirmaDialog open={elimina} title="Vols eliminar aquesta entrada?" loading={esborra.isPending} onConfirm={() => esborra.mutate()} onClose={() => setElimina(false)} />
    </Modal>
  );
}
