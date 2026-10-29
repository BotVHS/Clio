import { EditorPermisosMcp } from "@/components/mcp/EditorPermisosMcp";

/** Permisos, nom i caducitat d'una clau MCP. */
export default function ClauMcpPage({ params }: { params: { id: string } }) {
  return <EditorPermisosMcp tipus="clau" id={params.id} />;
}
