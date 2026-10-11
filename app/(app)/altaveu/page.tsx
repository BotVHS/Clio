import { Suspense } from "react";
import { LlistaProjectes } from "@/components/altaveu/projectes/LlistaProjectes";

export default function AltaveuProjectesPage() {
  return (
    <Suspense>
      <LlistaProjectes />
    </Suspense>
  );
}
