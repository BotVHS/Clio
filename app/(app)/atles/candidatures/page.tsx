import { Suspense } from "react";
import type { Metadata } from "next";
import { TaulerCandidatures } from "@/components/atles/candidatures/TaulerCandidatures";
import { SensePermis } from "@/components/atles/fitxa/base/ui";
import { teAtles } from "@/components/atles/fitxa/base/permisos-servidor";

export const metadata: Metadata = { title: "Candidatures · Atles" };

/** Tauler de candidatures municipals per estat del flux de designació. */
export default async function AtlesCandidaturesPage() {
  if (!(await teAtles("atles.candidatures", "VIEW"))) {
    return (
      <div className="max-w-[1100px] w-full mx-auto">
        <SensePermis text="Cal el permís «Atles: candidatures» per veure el tauler de candidatures." />
      </div>
    );
  }
  return (
    <Suspense fallback={null}>
      <TaulerCandidatures />
    </Suspense>
  );
}
