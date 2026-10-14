import { AccesPin } from "@/components/dia-d/camp/AccesPin";

/** Entrada amb l'enllaç personal: PIN de 6 xifres i consentiment RGPD el primer cop. */
export default function AccesInterventorPage({ params }: { params: { token: string } }) {
  return <AccesPin token={params.token} />;
}
