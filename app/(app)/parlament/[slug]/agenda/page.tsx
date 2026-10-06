"use client";

import { Suspense } from "react";
import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { SkeletonAgendaWeek } from "@/components/parlament/ui/viz";
import { AgendaApp } from "@/components/parlament/sessions/AgendaApp";

export default function ParlamentAgendaPage() {
  const { can } = useParlament();
  if (!can("agenda") && !can("plens") && !can("comissions")) {
    return <NoPermission>El teu rol no permet veure l&apos;agenda parlamentària en aquest espai.</NoPermission>;
  }
  return (
    <Suspense fallback={<SkeletonAgendaWeek />}>
      <AgendaApp />
    </Suspense>
  );
}
