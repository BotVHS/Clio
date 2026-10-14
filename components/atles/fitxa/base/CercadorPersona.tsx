"use client";

/**
 * Combobox per triar una persona de l'Atles (càrrecs, llistes, cap de llista).
 * Cerca amb /api/atles/persones?q= (mode "CERCA" sense contacte si no hi ha permís de
 * persones) i permet crear-ne una de nova amb les dades mínimes (nom, cognoms, sexe).
 */

import { useEffect, useId, useRef, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ATLES_API, type AtlesPersonaResum, type AtlesPersonesLlista, type AtlesSexe } from "@/lib/atles-contracte";
import { ambParams, atlesFetch, missatgeError } from "./api";
import { CLASSE_CAMP, Camp } from "./ui";
import { SEXE } from "./format";

export interface PersonaTriada {
  id: string;
  nom: string;
  sexe: AtlesSexe | null;
}

export function CercadorPersona({
  ambitId,
  onTria,
  etiqueta = "Persona",
  permetCrear = true,
  excloure = [],
}: {
  /** Àmbit on es crearan les persones noves (i preferent per cercar) */
  ambitId: string;
  onTria: (p: PersonaTriada) => void;
  etiqueta?: string;
  permetCrear?: boolean;
  excloure?: string[];
}) {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<AtlesPersonaResum[]>([]);
  const [cercant, setCercant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actiu, setActiu] = useState(-1);
  const [obert, setObert] = useState(false);
  const [creant, setCreant] = useState(false);
  const [nova, setNova] = useState<{ nom: string; cognoms: string; sexe: AtlesSexe | "" }>({ nom: "", cognoms: "", sexe: "" });
  const [desant, setDesant] = useState(false);
  const llistaId = useId();
  const inputId = useId();
  const temps = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (temps.current) clearTimeout(temps.current);
    const text = q.trim();
    if (text.length < 2) {
      setResultats([]);
      setError(null);
      return;
    }
    temps.current = setTimeout(async () => {
      setCercant(true);
      try {
        const r = await atlesFetch<AtlesPersonesLlista>(ambParams(ATLES_API.persones, { q: text, limit: 12 }));
        setResultats(r.persones.filter((p) => !excloure.includes(p.id)));
        setError(null);
        setObert(true);
        setActiu(-1);
      } catch (e) {
        setError(missatgeError(e));
        setResultats([]);
      } finally {
        setCercant(false);
      }
    }, 250);
    return () => {
      if (temps.current) clearTimeout(temps.current);
    };
    // excloure és una llista derivada: no cal re-cercar quan canvia de referència
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const tria = (p: AtlesPersonaResum) => {
    onTria({ id: p.id, nom: p.nom ?? "Persona sense nom visible", sexe: p.sexe });
    setQ("");
    setResultats([]);
    setObert(false);
  };

  const crea = async () => {
    if (!nova.nom.trim()) {
      setError("Cal el nom.");
      return;
    }
    setDesant(true);
    setError(null);
    try {
      const p = await atlesFetch<AtlesPersonaResum>(ATLES_API.persones, {
        method: "POST",
        json: { nom: nova.nom.trim(), cognoms: nova.cognoms.trim() || null, sexe: nova.sexe || null, ambitId },
      });
      onTria({ id: p.id, nom: p.nom ?? `${nova.nom} ${nova.cognoms}`.trim(), sexe: p.sexe ?? (nova.sexe || null) });
      setCreant(false);
      setNova({ nom: "", cognoms: "", sexe: "" });
      setQ("");
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut crear la persona."));
    } finally {
      setDesant(false);
    }
  };

  if (creant) {
    return (
      <fieldset className="space-y-10 rounded-small border border-border p-12">
        <legend className="px-4 text-[12px] font-semibold text-text-primary">Persona nova</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
          <Camp etiqueta="Nom" obligatori>
            {(p) => <input {...p} value={nova.nom} onChange={(e) => setNova({ ...nova, nom: e.target.value })} maxLength={120} autoComplete="off" />}
          </Camp>
          <Camp etiqueta="Cognoms">
            {(p) => <input {...p} value={nova.cognoms} onChange={(e) => setNova({ ...nova, cognoms: e.target.value })} maxLength={160} autoComplete="off" />}
          </Camp>
        </div>
        <Camp etiqueta="Sexe" ajuda="Només s'utilitza per validar la paritat de les llistes (LOREG).">
          {(p) => (
            <select {...p} value={nova.sexe} onChange={(e) => setNova({ ...nova, sexe: e.target.value as AtlesSexe | "" })}>
              <option value="">Sense informar</option>
              {(Object.keys(SEXE) as AtlesSexe[]).map((s) => (
                <option key={s} value={s}>
                  {SEXE[s]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <p className="text-[11px] text-text-tertiary">Les dades de contacte s&apos;afegeixen des de la pestanya Persones, si tens el permís corresponent.</p>
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
        <div className="flex justify-end gap-8">
          <Button variant="secondary" size="sm" onClick={() => setCreant(false)} disabled={desant}>
            Torna a la cerca
          </Button>
          <Button size="sm" onClick={crea} loading={desant}>
            Crea i tria
          </Button>
        </div>
      </fieldset>
    );
  }

  return (
    <div className="relative">
      <label htmlFor={inputId} className="text-[12px] font-semibold text-text-primary">
        {etiqueta}
      </label>
      <div className="relative mt-4">
        <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden="true" />
        <input
          id={inputId}
          role="combobox"
          aria-expanded={obert && resultats.length > 0}
          aria-controls={llistaId}
          aria-autocomplete="list"
          aria-activedescendant={actiu >= 0 ? `${llistaId}-${actiu}` : undefined}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => resultats.length && setObert(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setObert(true);
              setActiu((a) => Math.min(resultats.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiu((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && actiu >= 0 && resultats[actiu]) {
              e.preventDefault();
              tria(resultats[actiu]);
            } else if (e.key === "Escape") {
              setObert(false);
            }
          }}
          placeholder="Escriu almenys dues lletres del nom…"
          autoComplete="off"
          className={`${CLASSE_CAMP} pl-32`}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {cercant ? "Cercant…" : q.trim().length >= 2 ? `${resultats.length} resultats` : ""}
      </p>
      {obert && resultats.length > 0 && (
        <ul id={llistaId} role="listbox" className="mt-4 max-h-[240px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-md">
          {resultats.map((p, i) => (
            <li
              key={p.id}
              id={`${llistaId}-${i}`}
              role="option"
              aria-selected={i === actiu}
              onMouseDown={(e) => {
                e.preventDefault();
                tria(p);
              }}
              className={`cursor-pointer px-10 py-8 text-[13px] ${i === actiu ? "bg-brand-light" : "hover:bg-background"}`}
            >
              <span className="font-medium text-text-primary">{p.nom ?? "Nom no visible"}</span>
              {p.sexe && <span className="ml-6 text-[11px] text-text-tertiary">{SEXE[p.sexe]}</span>}
              {(p.ambit || p.carrecs.length > 0) && (
                <span className="block text-[11px] text-text-tertiary truncate">{[p.ambit?.nom, ...p.carrecs].filter(Boolean).join(" · ")}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {cercant && resultats.length === 0 && <p className="mt-6 text-[12px] text-text-tertiary motion-safe:animate-pulse" aria-hidden="true">Cercant…</p>}
      {q.trim().length >= 2 && !cercant && resultats.length === 0 && !error && <p className="mt-6 text-[12px] text-text-secondary">No hi ha cap persona amb aquest nom.</p>}
      {error && <p role="alert" className="mt-6 text-[12px] text-red-700">{error}</p>}
      {permetCrear && (
        <Button
          variant="dashed"
          size="sm"
          className="mt-8 min-h-[32px]"
          onClick={() => {
            const parts = q.trim().split(/\s+/);
            setNova({ nom: parts[0] ?? "", cognoms: parts.slice(1).join(" "), sexe: "" });
            setError(null);
            setCreant(true);
          }}
        >
          <UserPlus size={13} aria-hidden="true" />
          Crea una persona nova
        </Button>
      )}
    </div>
  );
}
