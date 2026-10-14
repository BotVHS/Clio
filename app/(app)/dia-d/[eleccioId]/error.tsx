"use client";

import { EstatError } from "@/components/dia-d/ui";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return <EstatError error={error} onRetry={reset} titol="Aquesta pantalla del Dia D ha fallat" />;
}
