import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { TaulaAtles } from "./TaulaAtles";

export const metadata = { title: "Taula · Atles territorial · Clio" };

export default function AtlesTaulaPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[60dvh] w-full rounded-card" />}>
      <TaulaAtles />
    </Suspense>
  );
}
