import type { Metadata } from "next";
import { ImportacioAtles } from "@/components/atles/importacio/ImportacioAtles";
import { SensePermis } from "@/components/atles/fitxa/base/ui";
import { teAtles } from "@/components/atles/fitxa/base/permisos-servidor";

export const metadata: Metadata = { title: "Importació · Atles" };

/** Importació de dades de l'Atles (plantilla, previsualització amb diff, confirmació i informe). */
export default async function AtlesImportacioPage() {
  if (!(await teAtles("atles.importar", "EDIT"))) {
    return (
      <div className="max-w-[1100px] w-full mx-auto">
        <SensePermis text="Cal el permís «Atles: importar» per carregar fitxers. Demana'l a una persona administradora." />
      </div>
    );
  }
  return <ImportacioAtles />;
}
