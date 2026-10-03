"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMunicipi } from "@/components/municipi/MunicipiContext";

/** Antiga pestanya «Rols i permisos»: ara és dins de Configuració. */
export default function MunicipiPermisosPage() {
  const { basePath } = useMunicipi();
  const router = useRouter();
  useEffect(() => {
    router.replace(`${basePath}/configuracio?seccio=rols`);
  }, [basePath, router]);
  return null;
}
