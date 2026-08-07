"use client";

import { useParams } from "next/navigation";
import { DiputacioAgendaForm } from "@/components/institucions/DiputacioAgendaForm";

export default function NouDiputacioAgendaPage() {
  const { slug } = useParams<{ slug: string }>();
  return (
    <div className="max-w-lg space-y-16">
      <h1 className="text-[18px] font-bold text-text-primary">Afegir entrada d&apos;agenda</h1>
      <DiputacioAgendaForm slug={slug} />
    </div>
  );
}
