"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { SessioDetall } from "@/components/parlament/sessions/SessioDetall";

export default function ParlamentComissioSessioPage({ params }: { params: { codi: string; sessio: string } }) {
  const { can } = useParlament();
  if (!can("comissions") && !can("agenda")) {
    return <NoPermission>El teu rol no permet veure les sessions de les comissions en aquest espai.</NoPermission>;
  }
  return <SessioDetall id={params.sessio} organCodi={params.codi} />;
}
