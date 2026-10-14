import { requireModuleAccess } from "@/lib/check-module-access";

export const metadata = { title: "Dia D · Clio" };

/** Mòdul Dia D (interventors, apoderats i war room). Cada API comprova també el seu permís. */
export default async function DiaDLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("diad");
  return <div className="max-w-[1600px] mx-auto">{children}</div>;
}
