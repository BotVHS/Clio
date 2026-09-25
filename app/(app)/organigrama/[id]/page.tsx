import { OrganigramaEditor } from "@/components/organigrama/editor/OrganigramaEditor";

export const metadata = { title: "Organigrama · Clio" };

export default function OrganigramaEditorPage({ params }: { params: { id: string } }) {
  return <OrganigramaEditor id={params.id} />;
}
