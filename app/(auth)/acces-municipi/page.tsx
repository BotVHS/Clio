import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = { title: "Accés municipal — Clio" };

/** Login genèric dels espais municipals (/municipi sense sessió). */
export default function AccesMunicipiPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm variant={{ kind: "municipi", nom: null }} />
    </Suspense>
  );
}
