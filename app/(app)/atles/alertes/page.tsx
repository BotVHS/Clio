import { Suspense } from "react";
import type { Metadata } from "next";
import { TaulerAlertes } from "@/components/atles/alertes/TaulerAlertes";
import { teAtles } from "@/components/atles/fitxa/base/permisos-servidor";

export const metadata: Metadata = { title: "Alertes i progrés · Atles" };

/** Tauler d'alertes i progrés cap a les municipals. */
export default async function AtlesAlertesPage() {
  const potGestionar = await teAtles("atles", "EDIT");
  return (
    <Suspense fallback={null}>
      <TaulerAlertes potGestionar={potGestionar} />
    </Suspense>
  );
}
