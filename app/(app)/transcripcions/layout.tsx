import { requireModuleAccess } from "@/lib/check-module-access";

export default async function TranscripcionsLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("transcripcions");
  return <>{children}</>;
}
