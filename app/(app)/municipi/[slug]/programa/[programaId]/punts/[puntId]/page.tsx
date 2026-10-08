"use client";

/**
 * Espai de treball d'un punt del programa electoral (p.ex. "Seguretat").
 * El layout de {espai}/programa ja proporciona el límit de Suspense per a useSearchParams.
 */

import { PuntWorkspace } from "@/components/programa/punt/PuntWorkspace";

export default function PuntPage({ params }: { params: { slug: string; programaId: string; puntId: string } }) {
  return <PuntWorkspace programaId={params.programaId} puntId={params.puntId} />;
}
