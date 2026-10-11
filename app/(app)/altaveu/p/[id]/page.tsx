import { Suspense } from "react";
import localFont from "next/font/local";
import { EditorAltaveu } from "@/components/altaveu/editor/EditorAltaveu";

/** Geist Mono per als codis de temps i valors numèrics de l'editor (revisio-ui §2.3) */
const geistMono = localFont({
  src: "../../../../fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

/**
 * Editor d'Altaveu a pantalla completa (docs/altaveu/v2-pla.md §3.1, paquet C).
 * També el munta el muntatge acotat del municipi
 * (`app/(app)/municipi/[slug]/altaveu/[[...ruta]]/page.tsx`) amb `params` com a prop.
 * En desenvolupament, `?mock=1` obre la fixture sense API.
 */
export default function EditorPage({ params }: { params: { id: string } }) {
  return (
    <div className={geistMono.variable}>
      <Suspense fallback={<div className="fixed inset-0 z-[60] bg-studio-0" aria-busy="true" />}>
        <EditorAltaveu key={params.id} id={params.id} />
      </Suspense>
    </div>
  );
}
