"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { PlensApp } from "@/components/municipi/plens/PlensApp";

export default function MunicipiPlensLlistaPage() {
  const { can } = useMunicipi();
  // Sense aquest guard, un rol sense accés veuria l'esquelet i després l'error 403 de l'API
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els plens d&apos;aquest municipi.</p>;
  }
  return <PlensApp />;
}
