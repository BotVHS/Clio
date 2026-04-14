import { requireModuleAccess } from "@/lib/check-module-access";
import { auth } from "@/lib/auth";
import { getUserVisibleModules } from "@/lib/module-permissions";
import { XarxesSocialsLayoutClient } from "@/components/xarxes-socials/XarxesSocialsLayoutClient";

export default async function XarxesSocialsLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("xarxes-socials");
  const session = await auth();
  const visibleModules = session
    ? Array.from(await getUserVisibleModules(session.user.id, session.user.role))
    : [];

  return (
    <XarxesSocialsLayoutClient visibleModules={visibleModules}>
      {children}
    </XarxesSocialsLayoutClient>
  );
}
