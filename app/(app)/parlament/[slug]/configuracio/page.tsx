"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { ConfiguracioPanel } from "@/components/parlament/configuracio/ConfiguracioPanel";
import { IndexCercaCard } from "@/components/parlament/configuracio/IndexCercaCard";
import { DadesBrutesCard } from "@/components/parlament/configuracio/DadesBrutesCard";
import { TranscripcioIaPanel } from "@/components/parlament/sincronitzacio/TranscripcioIaPanel";
import { AnalisiIaPanel } from "@/components/parlament/configuracio/AnalisiIaPanel";

export default function ParlamentConfiguracioPage() {
  const { apiBase, can, pot } = useParlament();
  if (!can("configuracio")) {
    return <NoPermission>El teu rol no permet veure la configuració d&apos;aquest espai.</NoPermission>;
  }
  return (
    <div className="max-w-[760px] space-y-16">
      <ConfiguracioPanel apiBase={apiBase} canEdit={pot("configuracio.editar")} />
      {pot("configuracio.transcripcio_ia") && (
        <TranscripcioIaPanel apiBase={apiBase} potExecutar={pot("sincronitzacio.executar")} potGestionar />
      )}
      {(pot("plens.analitzar") || pot("comissions.analitzar")) && <AnalisiIaPanel />}
      <IndexCercaCard apiBase={apiBase} canIndexar={pot("configuracio.indexar")} />
      {pot("configuracio.dades_brutes") && <DadesBrutesCard apiBase={apiBase} />}
    </div>
  );
}
