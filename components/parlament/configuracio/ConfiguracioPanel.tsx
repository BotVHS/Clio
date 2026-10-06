"use client";

/**
 * Configuració d'un espai parlamentari: dades generals (nom, legislatura, grup
 * propi, descripció), model d'IA per a cada ús i, per als administradors de
 * Clio, activació i eliminació de l'espai.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BrainCircuit, ClipboardList, Landmark, Save, ScrollText, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import type { PreferenciaIA } from "@/lib/runpod-llm";
import type { ConfiguracioIaParlamentResponse } from "@/app/api/parlament/espais/[slug]/configuracio/ia/route";
import { useParlament } from "../ParlamentContext";
import { ActionButton, ErrorState, Field, SectionCard, SectionHeader, Skeleton, StatusDot, controlCls, textareaCls } from "../ui";

interface EspaiDades {
  nom: string;
  slug: string;
  legislatura: string | null;
  descripcio: string | null;
  grupPropi: string | null;
  actiu: boolean;
}

const USOS: Array<{ us: "ANALISI" | "PREPARACIO"; titol: string; icon: typeof ScrollText; descripcio: string }> = [
  {
    us: "ANALISI",
    titol: "Anàlisi",
    icon: ScrollText,
    descripcio: "Anàlisis massives (iniciatives, intervencions, respostes del Govern). Moltes crides: convé el model més barat.",
  },
  {
    us: "PREPARACIO",
    titol: "Preparació de sessions",
    icon: ClipboardList,
    descripcio: "Informes i xat per preparar plens i comissions. Poques crides amb molt de context: convé el model que millor raoni.",
  },
];

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ConfiguracioPanel({ apiBase, canEdit }: { apiBase: string; canEdit: boolean }) {
  const { clioAdmin } = useParlament();
  const router = useRouter();
  const qc = useQueryClient();
  const { success: toastOk, error: toastError } = useToast();

  const espaiQ = useQuery({
    queryKey: ["parlament-espai", apiBase],
    queryFn: async () => jsonOrThrow<{ espai: EspaiDades }>(await fetch(apiBase, { cache: "no-store" }), "No s'ha pogut carregar l'espai"),
  });
  const iaQ = useQuery({
    queryKey: ["parlament-espai-ia", apiBase],
    queryFn: async () => jsonOrThrow<ConfiguracioIaParlamentResponse>(await fetch(`${apiBase}/configuracio/ia`, { cache: "no-store" }), "No s'ha pogut carregar el model d'IA"),
  });

  const [form, setForm] = useState<EspaiDades | null>(null);
  useEffect(() => {
    if (espaiQ.data && !form) setForm(espaiQ.data.espai);
  }, [espaiQ.data, form]);
  const [saving, setSaving] = useState(false);
  const [savingIa, setSavingIa] = useState<string | null>(null);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function desar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const updated = await jsonOrThrow<EspaiDades>(
        await fetch(apiBase, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nom: form.nom,
            legislatura: form.legislatura || null,
            descripcio: form.descripcio || null,
            grupPropi: form.grupPropi || null,
            ...(clioAdmin && { actiu: form.actiu }),
          }),
        }),
        "No s'han pogut desar els canvis"
      );
      setForm(updated);
      await qc.invalidateQueries({ queryKey: ["parlament-espai", apiBase] });
      toastOk("Configuració desada");
      router.refresh();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'han pogut desar els canvis");
    } finally {
      setSaving(false);
    }
  }

  async function desarIa(us: string, preferit: PreferenciaIA) {
    setSavingIa(us);
    try {
      const r = await jsonOrThrow<ConfiguracioIaParlamentResponse>(
        await fetch(`${apiBase}/configuracio/ia`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ us, preferit }),
        }),
        "No s'ha pogut desar el model"
      );
      qc.setQueryData(["parlament-espai-ia", apiBase], r);
      toastOk("Model d'IA desat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut desar el model");
    } finally {
      setSavingIa(null);
    }
  }

  async function eliminar() {
    if (!form) return;
    setDeleting(true);
    try {
      await jsonOrThrow(
        await fetch(apiBase, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmSlug }) }),
        "No s'ha pogut eliminar l'espai"
      );
      toastOk("Espai eliminat");
      router.push("/parlament");
      router.refresh();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar l'espai");
      setDeleting(false);
    }
  }

  if (espaiQ.isError) {
    return <ErrorState title="No s'ha pogut carregar la configuració" message={(espaiQ.error as Error).message} onRetry={() => espaiQ.refetch()} />;
  }
  if (!form) {
    return (
      <div className="space-y-16" aria-busy="true" aria-label="Carregant la configuració">
        <div className="rounded-card border border-border bg-surface p-20 space-y-14">
          <Skeleton className="h-[14px] w-[160px]" />
          <Skeleton className="h-[38px] w-full" />
          <Skeleton className="h-[38px] w-full" />
          <Skeleton className="h-[72px] w-full" />
        </div>
      </div>
    );
  }

  const set = <K extends keyof EspaiDades>(k: K, v: EspaiDades[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div className="space-y-16">
      <SectionHeader title="Configuració de l'espai" description="Dades generals, models d'IA i, per als administradors de Clio, l'estat de l'espai." />
      <SectionCard
        as="form"
        onSubmitForm={desar}
        title="Dades de l'espai"
        icon={<Landmark size={15} />}
        footer={
          canEdit ? (
            <ActionButton type="submit" loading={saving} disabled={!form.nom.trim()}>
              <Save size={14} /> Desar els canvis
            </ActionButton>
          ) : undefined
        }
      >
        <div className="space-y-14">
          <Field label="Nom">
            <input className={controlCls} value={form.nom} onChange={(e) => set("nom", e.target.value)} disabled={!canEdit} required maxLength={120} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
            <Field label="Legislatura">
              <input className={controlCls} value={form.legislatura ?? ""} onChange={(e) => set("legislatura", e.target.value)} disabled={!canEdit} maxLength={40} placeholder="XV" />
            </Field>
            <Field label="Grup parlamentari propi">
              <input className={controlCls} value={form.grupPropi ?? ""} onChange={(e) => set("grupPropi", e.target.value)} disabled={!canEdit} maxLength={120} />
            </Field>
          </div>
          <Field label="Descripció">
            <textarea className={textareaCls} rows={3} value={form.descripcio ?? ""} onChange={(e) => set("descripcio", e.target.value)} disabled={!canEdit} maxLength={500} />
          </Field>
          <Field label="Identificador (URL)" hint="No es pot canviar">
            <input className={`${controlCls} font-mono text-[12px]`} value={`/parlament/${form.slug}`} disabled readOnly />
          </Field>
          {clioAdmin && (
            <label className="flex items-start gap-10 text-[13px] text-text-primary cursor-pointer rounded-small border border-border px-12 py-10 hover:bg-slate-50 transition-colors">
              <input type="checkbox" checked={form.actiu} onChange={(e) => set("actiu", e.target.checked)} className="mt-[3px] accent-brand w-[15px] h-[15px]" />
              <span>
                <span className="font-medium">Espai actiu</span>
                <span className="block text-[12px] text-text-secondary mt-2">Si el desactives, els membres no hi podran entrar.</span>
              </span>
            </label>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Model d'IA" icon={<BrainCircuit size={15} />} description="Quin model fa servir cada ús de l'espai. «Automàtic» tria el millor disponible.">
        {iaQ.isError && <ErrorState compact title="No s'ha pogut carregar el model d'IA" message={(iaQ.error as Error).message} onRetry={() => iaQ.refetch()} />}
        {iaQ.isLoading && <Skeleton className="h-[64px] w-full" />}
        {iaQ.data &&
          USOS.map(({ us, titol, icon: Icon, descripcio }) => {
            const actual = iaQ.data.usos[us];
            return (
              <div key={us} className="flex flex-wrap items-start gap-12 py-12 border-t border-border first-of-type:border-t-0 first-of-type:pt-2">
                <span className="w-[30px] h-[30px] rounded-small bg-background border border-border flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                  <Icon size={14} />
                </span>
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[13px] font-semibold text-text-primary">{titol}</p>
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{descripcio}</p>
                  <p className="flex items-center gap-6 text-[12px] text-text-secondary mt-6">
                    <StatusDot tone={actual.efectiu ? (actual.efectiu.substitut ? "warning" : "success") : "danger"} />
                    En ús: {actual.efectiu ? `${actual.efectiu.model}${actual.efectiu.substitut ? " (substitut)" : ""}` : "cap model disponible"}
                  </p>
                </div>
                <select
                  value={actual.preferit}
                  disabled={!canEdit || savingIa === us}
                  onChange={(e) => desarIa(us, e.target.value as PreferenciaIA)}
                  aria-label={`Model d'IA per a ${titol}`}
                  className={`${controlCls} w-full sm:!w-auto sm:min-w-[200px] text-[13px] cursor-pointer`}
                >
                  <option value="AUTO">Automàtic</option>
                  {iaQ.data.opcions.map((o) => (
                    <option key={o.id} value={o.id} disabled={!o.disponible}>
                      {o.label}{o.disponible ? "" : " (no configurat)"}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
      </SectionCard>

      {clioAdmin && (
        <SectionCard tone="danger" title="Zona perillosa · Eliminar l'espai" icon={<Trash2 size={15} />}>
          <div className="space-y-10">
            <p className="text-[13px] text-text-secondary leading-relaxed">
              S&apos;eliminaran els rols, els membres, la composició i tot el tauler. No es pot desfer. Escriu <strong className="font-mono text-text-primary">{form.slug}</strong> per confirmar-ho.
            </p>
            <div className="flex flex-wrap gap-8">
              <input className={`${controlCls} sm:max-w-[260px] font-mono text-[12px]`} value={confirmSlug} onChange={(e) => setConfirmSlug(e.target.value)} aria-label="Identificador de confirmació" placeholder={form.slug} />
              <ActionButton variant="danger" onClick={eliminar} loading={deleting} disabled={confirmSlug !== form.slug} className="h-[38px]">
                <Trash2 size={14} /> Eliminar definitivament
              </ActionButton>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
