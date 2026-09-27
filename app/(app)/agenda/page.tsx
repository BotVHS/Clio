import { Suspense } from "react";
import { requireModuleAccess } from "@/lib/check-module-access";
import { AgendaView } from "@/components/agenda/AgendaView";

export default async function AgendaPage() {
  await requireModuleAccess("agenda");
  return (
    <Suspense>
      <AgendaView />
    </Suspense>
  );
}
