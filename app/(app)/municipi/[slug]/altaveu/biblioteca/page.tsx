"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { AltaveuBiblioteca } from "@/components/municipi/altaveu/AltaveuBiblioteca";

export default function MunicipiAltaveuBibliotecaPage() {
  const { can } = useMunicipi();
  if (!can("altaveu")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet fer servir Altaveu en aquest municipi.</p>;
  }
  return <AltaveuBiblioteca />;
}
