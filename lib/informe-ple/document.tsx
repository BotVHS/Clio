/** Esborrany provisional: el disseny definitiu el fa l'agent de disseny. */
import { Document, Page, Text } from "@react-pdf/renderer";
import type { InformeDades } from "./dades";

export function InformePleDocument({ dades }: { dades: InformeDades }) {
  return (
    <Document title={dades.ple.titol}>
      <Page size="A4">
        <Text>{dades.ple.titol}</Text>
      </Page>
    </Document>
  );
}
