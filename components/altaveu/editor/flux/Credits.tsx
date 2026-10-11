"use client";

/** Diàleg «Crèdits de la biblioteca» (autoria i llicència de cada entrada; text complet a /altaveu/biblioteca/LICENSES.txt). */

import { llistaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { creditEntrada } from "@/lib/altaveu/biblioteca/llicencies";
import { Dialeg } from "./Dialeg";

export function DialegCredits({ onTanca }: { onTanca: () => void }) {
  const es = llistaBiblioteca().filter((e) => e.fase === "mvp").sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
  return (
    <Dialeg titol="Crèdits de la biblioteca" onTanca={onTanca} ample="w-[560px]">
      <div className="p-12 space-y-10 text-[12px] text-studio-text-2">
        <p>
          Les transicions provenen de <span className="text-studio-text">gl-transitions</span> (MIT; «Pàgina que es corba», BSD-3) i els efectes estilitzats de{" "}
          <span className="text-studio-text">glfx.js</span> (MIT, Evan Wallace). El text complet de les llicències és a{" "}
          <a href="/altaveu/biblioteca/LICENSES.txt" target="_blank" rel="noreferrer" className="text-accent underline">
            LICENSES.txt
          </a>
          .
        </p>
        <ul className="space-y-3 text-[11px] leading-[15px]">
          {es.map((e) => (
            <li key={e.id}>{creditEntrada(e)}</li>
          ))}
        </ul>
      </div>
    </Dialeg>
  );
}
