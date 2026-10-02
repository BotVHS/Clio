"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { CercaGlobal } from "@/components/municipi/plens/cerca/CercaGlobal";

/** Porta d'entrada de la pestanya «Plens»: la cerca global dins de tots els plens. */
export default function MunicipiPlensCercaPage() {
  const { can } = useMunicipi();
  // Sense aquest guard, un rol sense accés veuria l'esquelet i després l'error 403 de l'API
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els plens d&apos;aquest municipi.</p>;
  }
  return <CercaGlobal />;
}
