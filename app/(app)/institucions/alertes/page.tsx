"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { AlertesFeed } from "@/components/institucions/AlertesFeed";
import { useMyPermissions } from "@/lib/hooks";

function AlertesInner() {
  const sp = useSearchParams();
  const { data: perms } = useMyPermissions();
  const potEditar = perms?.effective["institucions.alertes"] === "EDIT";
  return (
    <PaginaInstitucions
      titol="Alertes"
      descripcio="Indicis detectats automàticament (fraccionament de contractes, menors arran del llindar, adjudicataris recurrents, una sola oferta, procediments sense publicitat, modificacions, increments de retribucions, concentració de subvencions, despesa temàtica, desviacions pressupostàries i punts de les actes marcats per la IA). Són per revisar, no conclusions."
    >
      <AlertesFeed potEditar={potEditar} idInicial={sp.get("id")} institucio={sp.get("institucio") ?? undefined} />
    </PaginaInstitucions>
  );
}

export default function InstitucionsAlertesPage() {
  return (
    <Suspense fallback={null}>
      <AlertesInner />
    </Suspense>
  );
}
