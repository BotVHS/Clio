import { Suspense } from "react";
import type { Metadata } from "next";
import { FitxaAmbit } from "@/components/atles/fitxa/FitxaAmbit";

export const metadata: Metadata = { title: "Fitxa d'àmbit · Atles" };

/** Fitxa unificada d'un àmbit de l'Atles (municipi, comarca, vegueria, districte, barri o àmbit propi). */
export default function AtlesAmbitPage({ params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id);
  return (
    <Suspense fallback={null}>
      <FitxaAmbit id={id} />
    </Suspense>
  );
}
