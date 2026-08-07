"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useCreateDiputacioCarrec, useUpdateDiputacioCarrec } from "@/lib/hooks";
import type { DiputacioCarrec } from "@/lib/types";

const DEDICACIO_OPTIONS = [
  { value: "exclusiva", label: "Exclusiva" },
  { value: "parcial", label: "Parcial" },
  { value: "sense", label: "Sense dedicació" },
];

interface DiputacioCarrecFormProps {
  slug: string;
  carrec?: DiputacioCarrec;
}

export function DiputacioCarrecForm({ slug, carrec }: DiputacioCarrecFormProps) {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const contacteExistent = (carrec?.contacte as { email?: string; telefon?: string } | null) ?? null;

  const [nom, setNom] = useState(carrec?.nom ?? "");
  const [grupPolitic, setGrupPolitic] = useState(carrec?.grupPolitic ?? "");
  const [carrecNom, setCarrecNom] = useState(carrec?.carrec ?? "");
  const [areaDelegada, setAreaDelegada] = useState(carrec?.areaDelegada ?? "");
  const [dedicacio, setDedicacio] = useState(carrec?.dedicacio ?? "");
  const [email, setEmail] = useState(contacteExistent?.email ?? "");
  const [telefon, setTelefon] = useState(contacteExistent?.telefon ?? "");
  const [actiu, setActiu] = useState(carrec?.actiu ?? true);
  const [submitting, setSubmitting] = useState(false);

  const create = useCreateDiputacioCarrec(slug);
  const update = useUpdateDiputacioCarrec(slug, carrec?.id ?? "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!nom.trim()) { toastError("El nom és obligatori"); return; }
    setSubmitting(true);
    try {
      const data = {
        nom: nom.trim(),
        grupPolitic: grupPolitic.trim() || null,
        carrec: carrecNom.trim() || null,
        areaDelegada: areaDelegada.trim() || null,
        dedicacio: dedicacio || null,
        contacte: (email.trim() || telefon.trim()) ? { email: email.trim() || null, telefon: telefon.trim() || null } : null,
        actiu,
      };
      if (carrec) {
        await update.mutateAsync(data);
        toastSuccess("Càrrec actualitzat");
      } else {
        await create.mutateAsync(data);
        toastSuccess("Diputat afegit");
      }
      router.push(`/institucions/diputacions/${slug}/composicio`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error desant");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-14">
      <Input label="Nom complet" value={nom} onChange={(e) => setNom(e.target.value)} required />
      <div className="grid grid-cols-2 gap-10">
        <Input label="Grup polític" value={grupPolitic} onChange={(e) => setGrupPolitic(e.target.value)} placeholder="ERC, Junts, PSC…" />
        <Input label="Càrrec" value={carrecNom} onChange={(e) => setCarrecNom(e.target.value)} placeholder="President, Diputat/da…" />
      </div>
      <Input label="Àrea delegada" value={areaDelegada} onChange={(e) => setAreaDelegada(e.target.value)} placeholder="Cultura, Carreteres…" />
      <Select
        label="Règim de dedicació"
        value={dedicacio}
        onChange={(e) => setDedicacio(e.target.value)}
        options={DEDICACIO_OPTIONS}
        placeholder="Selecciona…"
      />
      <div className="grid grid-cols-2 gap-10">
        <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Telèfon" value={telefon} onChange={(e) => setTelefon(e.target.value)} />
      </div>
      <label className="flex items-center gap-8 text-[13px] text-text-secondary">
        <input type="checkbox" checked={actiu} onChange={(e) => setActiu(e.target.checked)} />
        Actiu (mandat vigent)
      </label>

      <div className="flex gap-10">
        <Button type="submit" loading={submitting} disabled={submitting}>
          {carrec ? "Desar canvis" : "Afegir diputat"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel·lar</Button>
      </div>
    </form>
  );
}
