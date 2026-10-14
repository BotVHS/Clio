import { Suspense } from "react";
import type { Metadata } from "next";
import { ConfiguracioAtles } from "@/components/atles/configuracio/ConfiguracioAtles";
import { teAtles } from "@/components/atles/fitxa/base/permisos-servidor";

export const metadata: Metadata = { title: "Configuració · Atles" };

/** Catàlegs, regles, paràmetres i abast de l'Atles (sembrats amb els Estatuts, personalitzables). */
export default async function AtlesConfiguracioPage() {
  const potEditar = await teAtles("atles.configuracio", "EDIT");
  return (
    <Suspense fallback={null}>
      <ConfiguracioAtles potEditar={potEditar} />
    </Suspense>
  );
}
