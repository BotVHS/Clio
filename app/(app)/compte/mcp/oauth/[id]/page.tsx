import { EditorPermisosMcp } from "@/components/mcp/EditorPermisosMcp";

/** Permisos d'una aplicació autoritzada per OAuth (claude.ai...). */
export default function AccesOAuthMcpPage({ params }: { params: { id: string } }) {
  return <EditorPermisosMcp tipus="oauth" id={params.id} />;
}
