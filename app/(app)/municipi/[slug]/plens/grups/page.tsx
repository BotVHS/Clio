"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { GrupsMunicipals } from "@/components/municipi/plens/GrupsMunicipals";

export default function MunicipiGrupsPage() {
  const { can } = useMunicipi();
  if (!can("plens")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure els plens d&apos;aquest municipi.</p>;
  }
  return <GrupsMunicipals />;
}
