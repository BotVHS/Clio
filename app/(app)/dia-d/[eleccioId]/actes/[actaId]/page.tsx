import { RevisorActa } from "@/components/dia-d/actes/RevisorActa";

export default function ActaPage({ params }: { params: { actaId: string } }) {
  return <RevisorActa actaId={params.actaId} />;
}
