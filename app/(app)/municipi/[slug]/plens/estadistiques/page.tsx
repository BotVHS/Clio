"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { EstadistiquesApp } from "@/components/municipi/plens/estadistiques/EstadistiquesApp";

export default function MunicipiPlensEstadistiquesPage() {
  const { can } = useMunicipi();
  // Sense aquest guard, un rol sense accés veuria l'esquelet i després l'error 403 de l'API
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure les estadístiques dels plens d&apos;aquest municipi.</p>;
  }
  return <EstadistiquesApp />;
}
