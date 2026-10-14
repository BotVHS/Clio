import type { Metadata } from "next";
import { EleccionsAtles } from "@/components/atles/configuracio/EleccionsAtles";
import { teAtles } from "@/components/atles/fitxa/base/permisos-servidor";

export const metadata: Metadata = { title: "Eleccions · Atles" };

/** Eleccions de l'Atles: llista, creació, elecció activa, paritat i calendari. */
export default async function AtlesEleccionsPage() {
  const potEditar = await teAtles("atles.configuracio", "EDIT");
  return <EleccionsAtles potEditar={potEditar} />;
}
