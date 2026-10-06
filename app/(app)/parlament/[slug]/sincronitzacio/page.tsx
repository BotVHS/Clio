"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { SincronitzacioPanel } from "@/components/parlament/sincronitzacio/SincronitzacioPanel";

export default function ParlamentSincronitzacioPage() {
  const { can } = useParlament();
  if (!can("sincronitzacio")) {
    return <NoPermission>El teu rol no permet veure la sincronització d&apos;aquest espai.</NoPermission>;
  }
  return <SincronitzacioPanel />;
}
