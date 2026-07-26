import { Suspense } from "react";
import { requireModuleAccess } from "@/lib/check-module-access";

export default async function IntervencionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireModuleAccess("intervencions");
  return <Suspense>{children}</Suspense>;
}
