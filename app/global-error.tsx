"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Captura errors no gestionats de renderitzat React cap a GlitchTip.
// Substitueix tot el root layout quan es dispara — per això inclou <html>/<body>.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_GLITCHTIP_DSN) {
      Sentry.captureException(error);
    }
  }, [error]);

  return (
    <html lang="ca">
      <body>
        <div style={{ padding: 40, fontFamily: "sans-serif" }}>
          <h1>S&apos;ha produït un error inesperat</h1>
          <p>L&apos;equip tècnic n&apos;ha estat notificat. Torna-ho a provar en uns minuts.</p>
        </div>
      </body>
    </html>
  );
}
