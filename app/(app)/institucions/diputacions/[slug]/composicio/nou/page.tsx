"use client";

import { useParams } from "next/navigation";
import { DiputacioCarrecForm } from "@/components/institucions/DiputacioCarrecForm";

export default function NouDiputacioCarrecPage() {
  const { slug } = useParams<{ slug: string }>();
  return (
    <div className="max-w-lg space-y-16">
      <h1 className="text-[18px] font-bold text-text-primary">Afegir diputat</h1>
      <DiputacioCarrecForm slug={slug} />
    </div>
  );
}
