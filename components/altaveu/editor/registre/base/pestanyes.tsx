"use client";

/** Pestanyes BASE del panell esquerre (v2), migrades al registre (contracte v3). */

import { GaleriaEfectes, GaleriaGrafics, GaleriaTransicions } from "../../galeria/Galeria";
import { PuntMitjans } from "../../PuntMitjans";
import { TranscripcioSync } from "../../TranscripcioSync";
import type { PestanyaEsquerra } from "../tipus";

export const PESTANYES_BASE: PestanyaEsquerra[] = [
  { id: "mitjans", nom: "Mitjans", ordre: 10, Component: PuntMitjans },
  { id: "transcripcio", nom: "Transcripció", ordre: 20, Component: TranscripcioSync, inicial: (c) => !!c.projecte.transcripcions && Object.keys(c.projecte.transcripcions).length > 0 },
  { id: "grafics", nom: "Gràfics", ordre: 30, Component: GaleriaGrafics },
  { id: "efectes", nom: "Efectes", ordre: 40, Component: GaleriaEfectes },
  { id: "transicions", nom: "Transicions", ordre: 50, Component: GaleriaTransicions },
];
