import type { Metadata, Viewport } from "next";

/**
 * App de camp del Dia D (interventors, apoderats i coordinadors externs): fora del grup (app),
 * sense el menú de Clio. S'hi entra amb l'enllaç personal + PIN (galeta `clio_diad`) o amb la
 * sessió de Clio. Dades d'art. 9 RGPD: no s'indexa ni s'envia el Referer (vegeu middleware.ts).
 */

export const metadata: Metadata = {
  title: "Dia D · Clio",
  description: "App de camp per a interventors, apoderats i coordinació",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Es permet ampliar (accessibilitat): l'arrel de Clio ho bloqueja
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

export default function InterventorLayout({ children }: { children: React.ReactNode }) {
  // Mode exteriors: el gris secundari de Clio (#6B7A8D, 4,4:1 sobre blanc) no arriba a l'AA amb text
  // petit; a l'app de camp s'enfosqueix a #56657A (5,9:1 sobre blanc, 5,5:1 sobre el fons).
  return (
    <div lang="ca" className="[&_.text-text-secondary]:text-[#56657A]">
      {children}
    </div>
  );
}
