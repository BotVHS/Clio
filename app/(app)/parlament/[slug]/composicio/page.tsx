"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { ComposicioApp } from "@/components/parlament/composicio/ComposicioApp";

export default function ParlamentComposicioPage() {
  const { can } = useParlament();
  if (!can("composicio")) {
    return <NoPermission>El teu rol no permet veure la composició del Parlament en aquest espai.</NoPermission>;
  }
  return <ComposicioApp />;
}
