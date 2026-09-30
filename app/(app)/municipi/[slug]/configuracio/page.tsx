"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ConfiguracioIA } from "@/components/municipi/ConfiguracioIA";

export default function MunicipiConfiguracioPage() {
  const { apiBase, can } = useMunicipi();
  if (!can("permisos", "EDIT")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet canviar la configuració d&apos;aquest municipi.</p>;
  }
  return <ConfiguracioIA apiBase={apiBase} />;
}
