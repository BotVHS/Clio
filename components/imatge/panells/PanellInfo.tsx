"use client";

/** Panell «Info» — exemple real del registre de panells: mida, resolució, color i capes del document. */

import { useSyncExternalStore } from "react";
import type { ApiEditorImatge } from "../editor/api";

export function PanellInfo({ api }: { api: ApiEditorImatge }) {
  const s = api.sessio;
  useSyncExternalStore(
    (f) => s.subscriu(f),
    () => s.versio,
    () => s.versio,
  );
  const d = s.document;
  const files: Array<[string, string]> = [
    ["Mida", `${d.amplada} × ${d.alcada} px`],
    ["Resolució", `${d.resolucio} ppp`],
    ["Color", `${d.espaiColor === "srgb" ? "sRGB" : "Display P3"} · ${d.profunditat} bits`],
    ["Capes", String(Object.keys(d.capes).length)],
    ["Historial", `${s.historial.cursor}/${s.historial.passos.length}`],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-12 gap-y-4 p-10 text-[12px]">
      {files.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-studio-text-3">{k}</dt>
          <dd className="font-mono tabular-nums text-studio-text">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
