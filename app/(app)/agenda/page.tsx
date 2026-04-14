import { redirect } from "next/navigation";

export default function AgendaRedirect() {
  redirect("/intervencions?view=calendari");
}
