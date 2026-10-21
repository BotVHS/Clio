"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Archive, ArchiveRestore, MoreVertical, Plus, ShieldAlert, Trash2, Waypoints, ListChecks } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { BTN_PRIMARY, BTN_SECONDARY, Menu, MenuItem, MenuSeparator } from "@/components/organigrama/editor/controls";
import { api } from "./api";
import { NovaInvestigacio } from "./NovaInvestigacio";
import { LlistesReferencia } from "./LlistesReferencia";

interface Item {
  id: string;
  nom: string;
  descripcio: string | null;
  updatedAt: string;
  nodes: number;
  marques: number;
  arxivada: boolean;
  origen: { id: string; nom: string; tipus: "EMPRESA" | "PERSONA"; slug: string } | null;
  rastreig: { estat: string; nodesVisitats: number; motiuFi: string | null; ultimError: string | null } | null;
}

function relTime(d: string): string {
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) return "ara mateix";
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  const dd = Math.round(h / 24);
  return dd < 30 ? `fa ${dd} ${dd === 1 ? "dia" : "dies"}` : new Date(d).toLocaleDateString("ca-ES");
}

const ESTATS: Record<string, { text: string; cls: string }> = {
  EN_CURS: { text: "Explorant…", cls: "bg-sky-50 text-sky-700" },
  PENDENT: { text: "En cua", cls: "bg-sky-50 text-sky-700" },
  ATURANT: { text: "Aturant…", cls: "bg-background text-text-secondary" },
  ATURAT: { text: "Aturada", cls: "bg-background text-text-secondary" },
  BLOQUEJAT: { text: "Bloquejada per datoscif", cls: "bg-red-50 text-red-700" },
  ERROR: { text: "Error", cls: "bg-red-50 text-red-700" },
};

export function InvestigacioIndex({ canEdit, canDelete, canLlistes }: { canEdit: boolean; canDelete: boolean; canLlistes: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arxivades, setArxivades] = useState(false);
  const [creant, setCreant] = useState(false);
  const [llistes, setLlistes] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);

  const carrega = useCallback(async () => {
    try {
      setItems(await api<Item[]>(arxivades ? "?arxivades=1" : ""));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [arxivades]);

  useEffect(() => {
    setItems(null);
    carrega();
  }, [carrega]);

  // Mentre hi ha rastrejos en curs, refresca el llistat
  useEffect(() => {
    if (!items?.some((i) => i.rastreig && ["EN_CURS", "PENDENT"].includes(i.rastreig.estat))) return;
    const t = setInterval(carrega, 5000);
    return () => clearInterval(t);
  }, [items, carrega]);

  async function arxiva(i: Item) {
    await api(`/${i.id}`, { method: "PATCH", body: { arxivada: !i.arxivada } });
    toast.success(i.arxivada ? "Investigació restaurada" : "Investigació arxivada");
    carrega();
  }
  async function elimina(i: Item) {
    if (!confirm(`Vols eliminar definitivament «${i.nom}»? Les dades descarregades de datoscif es conserven per a altres investigacions.`)) return;
    await api(`/${i.id}`, { method: "DELETE" });
    toast.success("Investigació eliminada");
    carrega();
  }

  return (
    <div className="max-w-[1400px] mx-auto px-16 lg:px-32 py-24 space-y-20">
      <div className="flex flex-wrap items-start gap-12">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-page-title text-text-primary">Investigació</h1>
          <p className="text-[14px] text-text-secondary mt-4">Mapes de vinculacions societàries: empreses, càrrecs i persones a partir de datoscif.es (BORME).</p>
        </div>
        <div className="flex gap-8">
          <button type="button" className={BTN_SECONDARY} onClick={() => setLlistes(true)}><ListChecks size={14} /> Llistes de referència</button>
          <button type="button" onClick={() => setArxivades((a) => !a)} className={`${BTN_SECONDARY} ${arxivades ? "!border-brand !bg-brand-light !text-brand" : ""}`}>
            <Archive size={14} /> Arxivades
          </button>
          {canEdit && <button type="button" className={`${BTN_PRIMARY} h-[34px]`} onClick={() => setCreant(true)}><Plus size={14} /> Nova investigació</button>}
        </div>
      </div>

      <div className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-10 text-[12px] text-amber-900">
        <ShieldAlert size={16} className="shrink-0 mt-1" />
        <p>
          Les dades provenen de registres públics (BORME) però inclouen dades personals: fes-les servir només per a finalitats legítimes. Les coincidències de noms i
          els senyals de risc són <strong>indicis per verificar</strong>, no proves.
        </p>
      </div>

      {error && <p className="text-[13px] text-red-700 bg-red-50 rounded-card px-14 py-10">{error}</p>}

      {items === null && !error && (
        <div className="grid gap-16 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[150px] rounded-card" />)}
        </div>
      )}

      {items && items.length === 0 && (
        <div className="flex flex-col items-center text-center py-64 gap-12">
          <Waypoints size={32} className="text-text-tertiary" />
          <p className="text-[15px] font-semibold text-text-primary">{arxivades ? "No hi ha investigacions arxivades" : "Encara no hi ha cap investigació"}</p>
          {!arxivades && <p className="text-[13px] text-text-secondary max-w-[420px]">Comença per una empresa o una persona i Clio en traçarà les vinculacions, nivell a nivell.</p>}
          {canEdit && !arxivades && <button type="button" className={BTN_PRIMARY} onClick={() => setCreant(true)}><Plus size={14} /> Nova investigació</button>}
        </div>
      )}

      {items && items.length > 0 && (
        <div className="grid gap-16 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((i) => {
            const est = i.rastreig ? ESTATS[i.rastreig.estat] : null;
            return (
              <div key={i.id} className="relative rounded-card bg-surface border border-border shadow-card hover:shadow-card-hover hover:-translate-y-[1px] transition-all">
                <Link href={`/investigacio/${i.id}`} className="block p-16 space-y-8">
                  <div className="flex items-center gap-8 pr-28">
                    <span className="w-[8px] h-[8px] rounded-full bg-red-600 shrink-0" />
                    <h2 className="text-[14px] font-semibold text-text-primary truncate">{i.nom}</h2>
                  </div>
                  {i.origen && i.origen.nom !== i.nom && <p className="text-[12px] text-text-secondary truncate">Origen: {i.origen.nom}</p>}
                  {i.descripcio && <p className="text-[12px] text-text-secondary line-clamp-2">{i.descripcio}</p>}
                  <p className="text-[11px] text-text-tertiary tabular-nums">
                    {i.nodes.toLocaleString("ca-ES")} nodes · {i.marques} marques · {relTime(i.updatedAt)}
                  </p>
                  {est && <span className={`inline-flex h-[20px] items-center px-8 rounded-pill text-[11px] font-medium ${est.cls}`}>{est.text}</span>}
                </Link>
                {i.rastreig && ["EN_CURS", "PENDENT"].includes(i.rastreig.estat) && (
                  <div className="absolute bottom-0 left-0 right-0 h-[3px] rounded-b-card bg-sky-500 animate-pulse motion-reduce:animate-none" />
                )}
                {canEdit && (
                  <button type="button" aria-label="Més accions" className="absolute top-10 right-8 w-[28px] h-[28px] rounded-small flex items-center justify-center text-text-tertiary hover:bg-background" onClick={() => setMenu(menu === i.id ? null : i.id)}>
                    <MoreVertical size={16} />
                  </button>
                )}
                {menu === i.id && (
                  <Menu onClose={() => setMenu(null)} className="absolute right-8 top-40 z-30">
                    <MenuItem label="Obre" onClick={() => router.push(`/investigacio/${i.id}`)} />
                    <MenuItem icon={i.arxivada ? <ArchiveRestore size={14} /> : <Archive size={14} />} label={i.arxivada ? "Restaura" : "Arxiva"} onClick={() => { setMenu(null); arxiva(i); }} />
                    {canDelete && <><MenuSeparator /><MenuItem icon={<Trash2 size={14} />} label="Elimina" danger onClick={() => { setMenu(null); elimina(i); }} /></>}
                  </Menu>
                )}
              </div>
            );
          })}
        </div>
      )}

      {creant && <NovaInvestigacio onClose={() => setCreant(false)} onCreada={(id) => router.push(`/investigacio/${id}`)} />}
      {llistes && <LlistesReferencia onClose={() => setLlistes(false)} canEdit={canLlistes} />}
    </div>
  );
}
