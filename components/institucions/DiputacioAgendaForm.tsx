"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useCreateDiputacioAgenda, useUpdateDiputacioAgenda } from "@/lib/hooks";
import type { DiputacioAgendaEntry } from "@/lib/types";

function toDateInputValue(v: string | Date): string {
  return new Date(v).toISOString().slice(0, 10);
}

interface DiputacioAgendaFormProps {
  slug: string;
  entry?: DiputacioAgendaEntry;
}

export function DiputacioAgendaForm({ slug, entry }: DiputacioAgendaFormProps) {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();

  const [persona, setPersona] = useState(entry?.persona ?? "");
  const [data, setData] = useState(entry ? toDateInputValue(entry.data) : "");
  const [horaInici, setHoraInici] = useState(entry?.horaInici ?? "");
  const [activitat, setActivitat] = useState(entry?.activitat ?? "");
  const [lloc, setLloc] = useState(entry?.lloc ?? "");
  const [submitting, setSubmitting] = useState(false);

  const create = useCreateDiputacioAgenda(slug);
  const update = useUpdateDiputacioAgenda(slug, entry?.id ?? "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!persona.trim() || !data || !activitat.trim()) {
      toastError("Persona, data i activitat són obligatoris");
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        persona: persona.trim(),
        data,
        horaInici: horaInici.trim() || null,
        activitat: activitat.trim(),
        lloc: lloc.trim() || null,
      };
      if (entry) {
        await update.mutateAsync(body);
        toastSuccess("Entrada actualitzada");
      } else {
        await create.mutateAsync(body);
        toastSuccess("Entrada afegida");
      }
      router.push(`/institucions/diputacions/${slug}/agenda`);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error desant");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-14">
      <Input label="Persona" value={persona} onChange={(e) => setPersona(e.target.value)} required placeholder="Nom del diputat/da" />
      <div className="grid grid-cols-2 gap-10">
        <Input label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        <Input label="Hora" type="time" value={horaInici} onChange={(e) => setHoraInici(e.target.value)} />
      </div>
      <Input label="Activitat" value={activitat} onChange={(e) => setActivitat(e.target.value)} required />
      <Input label="Lloc" value={lloc} onChange={(e) => setLloc(e.target.value)} />

      <div className="flex gap-10">
        <Button type="submit" loading={submitting} disabled={submitting}>
          {entry ? "Desar canvis" : "Afegir entrada"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel·lar</Button>
      </div>
    </form>
  );
}
