import { redirect } from "next/navigation";

export default function CercaIARedirect() {
  redirect("/intervencions?view=cerca-ia");
}
