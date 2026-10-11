// TEMPORAL (proves de Playwright de l'àudio i el mòbil): s'esborra en acabar.
import { Suspense } from "react";
import { EditorAltaveu } from "@/components/altaveu/editor/EditorAltaveu";

export default function ProvaTemporal() {
  return (
    <Suspense fallback={null}>
      <EditorAltaveu id="prova" mock />
    </Suspense>
  );
}
