/// <reference lib="webworker" />
/* Web Worker: calcula la disposició del graf sense bloquejar la interfície */

import { disposicioForces, disposicioRadial, type ArestaDisposicio, type NodeDisposicio, type OpcionsForces } from "@/lib/investigacio/disposicio";

interface Missatge {
  id: number;
  tipus: "forces" | "radial";
  nodes: NodeDisposicio[];
  arestes: ArestaDisposicio[];
  origen?: string | null;
  opts?: OpcionsForces;
}

self.onmessage = (e: MessageEvent<Missatge>) => {
  const m = e.data;
  const posicions = m.tipus === "radial" ? disposicioRadial(m.nodes, m.arestes, m.origen) : disposicioForces(m.nodes, m.arestes, m.opts);
  (self as unknown as Worker).postMessage({ id: m.id, posicions });
};
