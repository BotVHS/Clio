"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Eye, X } from "lucide-react";
import type { PermLevel } from "@/lib/parlament-espai-permissions";
import { parlamentLevelAtLeast } from "@/lib/parlament-espai-permissions";
import type { AmbitEfectiu, ContextPermis, PermisosEfectiusDTO } from "@/lib/parlament-permisos-contracte";
import { accioDeLegacy, dinsAmbitEfectiu } from "@/lib/parlament-permisos-motor";

export interface ParlamentContextValue {
  slug: string;
  nom: string;
  legislatura: string | null;
  grupPropi: string | null;
  /** Prefix de les rutes de pàgina de l'espai: "/parlament/{slug}" */
  basePath: string;
  /** Prefix de l'API de l'espai */
  apiBase: string;
  /** Compatibilitat: mapa antic clau → NONE|VIEW|EDIT (derivat de les accions) */
  permisos: Record<string, PermLevel>;
  /** Permisos v2 (accions i àmbits). Opcional per compatibilitat amb proveïdors antics */
  efectius?: PermisosEfectiusDTO;
  /** Nom del rol de l'usuari (null si és un admin de Clio que no n'és membre) */
  rolNom: string | null;
  /** Càrrec dins del grup (null si no n'és membre) */
  carrec: string | null;
  clioAdmin: boolean;
}

export interface Previsualitzacio {
  /** "Rol Assessor/a", "Membre Anna Puig"... */
  etiqueta: string;
  efectius: PermisosEfectiusDTO;
}

interface EstatPrevisualitzacio {
  previsualitzacio: Previsualitzacio | null;
  setPrevisualitzacio: (p: Previsualitzacio | null) => void;
}

const ParlamentContext = createContext<(ParlamentContextValue & EstatPrevisualitzacio) | null>(null);

/**
 * Proveïdor de l'espai. Admet el mode «veure com» (previsualització): mentre
 * és actiu, `pot()`, `can()` i `permisos` retornen els permisos simulats i
 * qualsevol petició que no sigui GET a l'API de l'espai es bloqueja al client
 * (només lectura). El servidor sempre aplica els permisos reals.
 */
export function ParlamentProvider({ value, children }: { value: ParlamentContextValue; children: React.ReactNode }) {
  const [previsualitzacio, setPrevisualitzacio] = useState<Previsualitzacio | null>(null);

  // Només lectura durant la previsualització
  useEffect(() => {
    if (!previsualitzacio || typeof window === "undefined") return;
    const original = window.fetch;
    const prefix = value.apiBase;
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
      const path = url.startsWith("http") ? new URL(url).pathname : url;
      if (method !== "GET" && method !== "HEAD" && path.startsWith(prefix)) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: "Mode «veure com»: només lectura. Surt de la previsualització per fer canvis.", code: "PREVISUALITZACIO" }), {
            status: 423,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return original(input, init);
    };
    return () => {
      window.fetch = original;
    };
  }, [previsualitzacio, value.apiBase]);

  const v = useMemo(() => ({ ...value, previsualitzacio, setPrevisualitzacio }), [value, previsualitzacio]);
  return (
    <ParlamentContext.Provider value={v}>
      {previsualitzacio && <PrevisualitzacioBanner etiqueta={previsualitzacio.etiqueta} onSurt={() => setPrevisualitzacio(null)} />}
      {children}
    </ParlamentContext.Provider>
  );
}

function PrevisualitzacioBanner({ etiqueta, onSurt }: { etiqueta: string; onSurt: () => void }) {
  return (
    <div
      role="status"
      className="sticky top-0 z-40 mb-12 flex items-center gap-10 rounded-card border border-violet-200 bg-violet-50 px-14 py-8 text-[13px] text-violet-900 shadow-sm"
    >
      <Eye size={15} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        Estàs veient l&apos;espai com a <strong>{etiqueta}</strong> · només lectura
      </span>
      <button
        type="button"
        onClick={onSurt}
        className="inline-flex items-center gap-4 rounded-small border border-violet-300 bg-white px-10 py-4 font-semibold hover:bg-violet-100"
      >
        <X size={13} aria-hidden /> Surt
      </button>
    </div>
  );
}

export interface UseParlament extends ParlamentContextValue {
  /** Compatibilitat: comprovació antiga (clau, nivell) */
  can: (key: string, min?: PermLevel) => boolean;
  /** Pot fer l'acció ("tauler.moure")? Amb ctx, també dins l'àmbit (òrgan/tipologia) */
  pot: (accio: string, ctx?: ContextPermis) => boolean;
  /** Àmbit efectiu d'una acció permesa (null = sense restricció) */
  ambit: (accio: string) => AmbitEfectiu | null;
  /** Previsualització «veure com» activa (null si no) */
  previsualitzacio: Previsualitzacio | null;
  iniciaPrevisualitzacio: (p: Previsualitzacio) => void;
  aturaPrevisualitzacio: () => void;
  /** Permisos reals de l'usuari (fora de la previsualització) */
  real: { permisos: Record<string, PermLevel>; efectius?: PermisosEfectiusDTO };
}

export function useParlament(): UseParlament {
  const ctx = useContext(ParlamentContext);
  if (!ctx) throw new Error("useParlament fora d'un espai parlamentari");
  const { previsualitzacio, setPrevisualitzacio, ...base } = ctx;
  const efectius = previsualitzacio?.efectius ?? base.efectius;
  const permisos = (previsualitzacio?.efectius.legacy as Record<string, PermLevel> | undefined) ?? base.permisos;
  const permeses = useMemo(() => (efectius ? new Set(efectius.permeses) : null), [efectius]);

  const pot = useCallback(
    (accio: string, c?: ContextPermis) => {
      if (!efectius || !permeses) {
        // Proveïdor antic sense efectius: equivalència aproximada amb el mapa antic
        const [k, nivell] = accio.split(".");
        return parlamentLevelAtLeast(permisos[k], nivell === "veure" ? "VIEW" : "EDIT");
      }
      if (!permeses.has(accio)) return false;
      return !c || dinsAmbitEfectiu(efectius.ambits[accio], c);
    },
    [efectius, permeses, permisos]
  );

  return {
    ...base,
    permisos,
    efectius,
    can: (key, min = "VIEW") => {
      if (efectius) {
        const a = accioDeLegacy(key, min);
        return !!a && pot(a);
      }
      return parlamentLevelAtLeast(permisos[key], min);
    },
    pot,
    ambit: (accio) => efectius?.ambits[accio] ?? null,
    previsualitzacio,
    iniciaPrevisualitzacio: (p) => setPrevisualitzacio(p),
    aturaPrevisualitzacio: () => setPrevisualitzacio(null),
    real: { permisos: base.permisos, efectius: base.efectius },
  };
}
