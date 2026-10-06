"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { AnalisiApp } from "@/components/parlament/analisi/AnalisiApp";

export default function ParlamentAnalisiPage() {
  const { pot } = useParlament();
  if (!pot("plens.veure") && !pot("comissions.veure")) {
    return <NoPermission>El teu rol no permet veure les sessions d&apos;aquest espai.</NoPermission>;
  }
  return <AnalisiApp />;
}
