"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { AltaveuCua } from "@/components/municipi/altaveu/AltaveuCua";

export default function MunicipiAltaveuPage() {
  const { can } = useMunicipi();
  if (!can("altaveu")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet fer servir Altaveu en aquest municipi.</p>;
  }
  return <AltaveuCua />;
}
