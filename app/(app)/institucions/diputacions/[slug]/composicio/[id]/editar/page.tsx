"use client";

import { useParams } from "next/navigation";
import { useDiputacioCarrec } from "@/lib/hooks";
import { DiputacioCarrecForm } from "@/components/institucions/DiputacioCarrecForm";

export default function EditarDiputacioCarrecPage() {
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const { data: carrec, isLoading } = useDiputacioCarrec(slug, id);

  if (isLoading || !carrec) return <div className="max-w-lg">Carregant…</div>;

  return (
    <div className="max-w-lg space-y-16">
      <h1 className="text-[18px] font-bold text-text-primary">Editar {carrec.nom}</h1>
      <DiputacioCarrecForm slug={slug} carrec={carrec} />
    </div>
  );
}
