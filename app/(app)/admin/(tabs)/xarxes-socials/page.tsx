"use client";

import { useSession } from "next-auth/react";
import { useMyPermissions } from "@/lib/hooks";
import { XarxesSocialsAdminPanel } from "@/components/admin/XarxesSocialsAdminPanel";

export default function AdminXarxesSocialsPage() {
  const { data: session } = useSession();
  const { data: myPerms, isLoading } = useMyPermissions();

  const isAdmin = session?.user?.role === "ADMIN";
  const level = myPerms?.effective?.["admin.xarxes-socials"] ?? "NONE";
  const canView = isAdmin || level !== "NONE";

  if (isLoading) return null;
  if (!canView) return null;

  return <XarxesSocialsAdminPanel />;
}
