"use client";

import { useParams } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { FitxaRegidorApp } from "@/components/municipi/plens/regidor/FitxaRegidorApp";

/** Fitxa personal d'un regidor/a: dades de tots els plens, anàlisis IA, documents i perfil. */
export default function MunicipiRegidorFitxaPage() {
  const { can } = useMunicipi();
  const params = useParams();
  const id = params.id as string;
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els plens d&apos;aquest municipi.</p>;
  }
  return <FitxaRegidorApp key={id} id={id} />;
}
