"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { SessioDetall } from "@/components/parlament/sessions/SessioDetall";

export default function ParlamentPleSessioPage({ params }: { params: { id: string } }) {
  const { can } = useParlament();
  if (!can("plens") && !can("agenda")) {
    return <NoPermission>El teu rol no permet veure les sessions plenàries en aquest espai.</NoPermission>;
  }
  return <SessioDetall id={params.id} organCodi="46" />;
}
