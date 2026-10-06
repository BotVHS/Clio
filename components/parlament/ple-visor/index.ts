/**
 * Visor de sessions del Parlament (Ple i comissions): vídeo sincronitzat amb
 * l'ordre del dia, la transcripció i les intervencions. Vegeu `PleVisor.tsx`.
 */
export { PleVisor, PleVisorSkeleton } from "./PleVisor";
export type { Posicio, TipusFont, VisorFont, VisorOrador, VisorPle, VisorPunt, VisorSegment } from "./tipus";
export { parseT } from "./logica";
export { PleVisorSessio, usePleVisor } from "./PleVisorSessio";
export { dtoAVisor } from "./adaptador";
