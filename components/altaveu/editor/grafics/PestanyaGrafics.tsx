"use client";

/**
 * Pestanya «Gràfics» del panell esquerre (P5 substitueix la base i la conté):
 * text (galeria v2 i text ric), formes, dades, adhesius animats, premsa,
 * documents i plantilles de projecte.
 */

import { useState } from "react";
import { GaleriaGrafics } from "../galeria/Galeria";
import { Pestanyes } from "../ui";
import { CercaPremsa } from "./CercaPremsa";
import { Documents } from "./Documents";
import { GaleriaAdhesius } from "./GaleriaAdhesius";
import { GaleriaDades } from "./GaleriaDades";
import { GaleriaFormes } from "./GaleriaFormes";
import { GaleriaTextRic } from "./GaleriaTextRic";
import { Plantilles } from "./Plantilles";

type Sub = "text" | "formes" | "dades" | "adhesius" | "premsa" | "documents" | "plantilles";

const SUBS: Array<{ id: Sub; nom: string }> = [
  { id: "text", nom: "Text" },
  { id: "formes", nom: "Formes" },
  { id: "dades", nom: "Dades" },
  { id: "adhesius", nom: "Adhesius" },
  { id: "premsa", nom: "Premsa" },
  { id: "documents", nom: "Documents" },
  { id: "plantilles", nom: "Plantilles" },
];

export function PestanyaGrafics() {
  const [sub, setSub] = useState<Sub>("text");
  return (
    <div className="h-full flex flex-col min-h-0">
      <Pestanyes label="Gràfics" valor={sub} opcions={SUBS} onChange={setSub} />
      <div className="flex-1 min-h-0 overflow-y-auto">
        {sub === "text" && (
          <>
            <GaleriaGrafics />
            <GaleriaTextRic />
          </>
        )}
        {sub === "formes" && <GaleriaFormes />}
        {sub === "dades" && <GaleriaDades />}
        {sub === "adhesius" && <GaleriaAdhesius />}
        {sub === "premsa" && <CercaPremsa />}
        {sub === "documents" && <Documents />}
        {sub === "plantilles" && <Plantilles />}
      </div>
    </div>
  );
}
