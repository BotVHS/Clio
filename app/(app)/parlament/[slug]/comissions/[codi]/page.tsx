"use client";

import { useParlament } from "@/components/parlament/ParlamentContext";
import { NoPermission } from "@/components/parlament/ui";
import { OrganDetall } from "@/components/parlament/sessions/OrganDetall";

export default function ParlamentComissioPage({ params }: { params: { codi: string } }) {
  const { can } = useParlament();
  if (!can("comissions")) {
    return <NoPermission>El teu rol no permet veure les comissions en aquest espai.</NoPermission>;
  }
  return <OrganDetall codi={params.codi} />;
}
