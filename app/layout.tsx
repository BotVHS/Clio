import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist",
  weight: "100 900",
});

/**
 * Geist Mono per als codis de temps i valors numèrics (Altaveu, revisio-ui §2.3).
 * A l'arrel perquè també l'heretin els portals (menús, diàlegs, modal «Nou clip»):
 * definida només a l'editor, la resta de pantalles queien a ui-monospace.
 */
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
  preload: false,
});

export const metadata: Metadata = {
  title: "Clio — Gestió Política",
  description: "Eina de gestió d'intervencions parlamentàries",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FAFAFA",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ca" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="font-sans bg-background text-text-primary antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
