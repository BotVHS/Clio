import localFont from "next/font/local";
import { EditorImatge } from "@/components/imatge/editor/EditorImatge";

/** Geist Mono per als valors numèrics de l'editor (revisio-ui §2.3) */
const geistMono = localFont({
  src: "../../../../../fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

/**
 * Editor d'imatges a pantalla completa (docs/imatge/contracte.md §6.5). També el
 * munta el muntatge acotat del municipi amb `params` com a prop.
 */
export default function EditorImatgePage({ params }: { params: { id: string } }) {
  return (
    <div className={geistMono.variable}>
      <EditorImatge key={params.id} id={params.id} />
    </div>
  );
}
