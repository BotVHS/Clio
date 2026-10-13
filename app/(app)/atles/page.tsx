import { Suspense } from "react";
import { MapaAtles } from "@/components/atles/mapa/MapaAtles";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata = { title: "Mapa · Atles territorial · Clio" };

export default function AtlesMapaPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[70dvh] w-full rounded-card" />}>
      <MapaAtles />
    </Suspense>
  );
}
