"use client";

/** Botó + diàleg per crear un espai parlamentari (qui el crea n'esdevé Administrador). */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { slugifyParlament } from "@/lib/parlament-espai-permissions";
import { ActionButton, Field, Modal, controlCls, textareaCls } from "./tauler/ui";

export function CrearEspaiParlament() {
  const router = useRouter();
  const { error: toastError, success: toastOk } = useToast();
  const [open, setOpen] = useState(false);
  const [nom, setNom] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTocat, setSlugTocat] = useState(false);
  const [legislatura, setLegislatura] = useState("");
  const [grupPropi, setGrupPropi] = useState("");
  const [descripcio, setDescripcio] = useState("");
  const [saving, setSaving] = useState(false);

  const slugEfectiu = slugTocat ? slug : slugifyParlament(nom);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/parlament/espais", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom, slug: slugEfectiu || null, legislatura: legislatura || null, grupPropi: grupPropi || null, descripcio: descripcio || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || "No s'ha pogut crear l'espai");
      toastOk("Espai parlamentari creat");
      setOpen(false);
      router.push(`/parlament/${(data as { slug: string }).slug}`);
      router.refresh();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut crear l'espai");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-6 h-[32px] text-[12px] font-semibold text-white px-12 rounded-small bg-white/10 hover:bg-white/20 ring-1 ring-inset ring-white/15 transition-colors"
      >
        <Plus size={13} /> Nou espai
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nou espai parlamentari"
        subtitle="Un espai per grup i legislatura. Hi entraràs com a Administrador i podràs afegir-hi l'equip."
      >
        <form onSubmit={crear} className="space-y-12">
          <Field label="Nom">
            <input className={controlCls} value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={120} placeholder="Grup parlamentari · XV legislatura" autoFocus />
          </Field>
          <Field label="Identificador (URL)" hint={slugEfectiu ? `/parlament/${slugEfectiu}` : "Minúscules, números i guions"}>
            <input
              className={controlCls}
              value={slugEfectiu}
              onChange={(e) => {
                setSlugTocat(true);
                setSlug(e.target.value.toLowerCase());
              }}
              maxLength={50}
              pattern="[a-z0-9](?:[a-z0-9\-]{0,48}[a-z0-9])?"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
            <Field label="Legislatura">
              <input className={controlCls} value={legislatura} onChange={(e) => setLegislatura(e.target.value)} maxLength={40} placeholder="XV" />
            </Field>
            <Field label="Grup parlamentari propi">
              <input className={controlCls} value={grupPropi} onChange={(e) => setGrupPropi(e.target.value)} maxLength={120} />
            </Field>
          </div>
          <Field label="Descripció">
            <textarea className={textareaCls} rows={2} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={500} />
          </Field>
          <div className="flex justify-end gap-8 pt-4">
            <ActionButton variant="ghost" onClick={() => setOpen(false)}>Cancel·lar</ActionButton>
            <ActionButton type="submit" loading={saving} disabled={!nom.trim()}>
              <Plus size={14} /> Crear l&apos;espai
            </ActionButton>
          </div>
        </form>
      </Modal>
    </>
  );
}
