"use client";

import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { EspaiAtles } from "@/components/municipi/atles/EspaiAtles";

/** Organització del partit al municipi (Atles), amb els permisos i l'abast de l'espai. */
export default function MunicipiAtlesPage() {
  const { can, clioAdmin } = useMunicipi();
  if (!can("atles") && !can("atles.vincle", "EDIT") && !clioAdmin) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure l&apos;organització d&apos;aquest municipi.</p>;
  }
  return <EspaiAtles />;
}
