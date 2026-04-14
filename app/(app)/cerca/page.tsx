import { redirect } from "next/navigation";

export default function CercaRedirect() {
  redirect("/intervencions?view=cerca");
}
