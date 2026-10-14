import { Suspense } from "react";
import { AppCamp } from "@/components/dia-d/camp/AppCamp";

/**
 * Totes les pantalles de l'app de camp (/interventor, /interventor/acta, /interventor/coord…)
 * són una sola ruta: la navegació interna es fa al client perquè funcioni sense cobertura.
 */
export default function InterventorPage() {
  return (
    <Suspense fallback={null}>
      <AppCamp />
    </Suspense>
  );
}
