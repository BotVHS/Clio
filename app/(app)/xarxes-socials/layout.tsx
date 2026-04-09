import { requireModuleAccess } from "@/lib/check-module-access";

export default async function XarxesSocialsLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("xarxes-socials");
  return <>{children}</>;
}
