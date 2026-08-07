"use client";

import { useParams } from "next/navigation";
import { useDiputacioAgendaEntry } from "@/lib/hooks";
import { DiputacioAgendaForm } from "@/components/institucions/DiputacioAgendaForm";

export default function EditarDiputacioAgendaPage() {
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const { data: entry, isLoading } = useDiputacioAgendaEntry(slug, id);

  if (isLoading || !entry) return <div className="max-w-lg">Carregant…</div>;

  return (
    <div className="max-w-lg space-y-16">
      <h1 className="text-[18px] font-bold text-text-primary">Editar entrada</h1>
      <DiputacioAgendaForm slug={slug} entry={entry} />
    </div>
  );
}
