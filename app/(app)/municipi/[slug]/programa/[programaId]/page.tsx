import { ProgramaWorkspace } from "@/components/programa/programa/ProgramaWorkspace";

export default function ProgramaPage({ params }: { params: { slug: string; programaId: string } }) {
  return <ProgramaWorkspace programaId={params.programaId} />;
}
