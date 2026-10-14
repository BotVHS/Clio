"use client";

/**
 * Editor genèric d'un catàleg de l'Atles (estats, tipus d'òrgan, tipus de càrrec, estats
 * de candidatura…): llista amb activar/desactivar, edició en diàleg a partir d'una
 * definició de camps, creació i esborrat (els del sistema o en ús es desactiven).
 */

import { useEffect, useMemo, useState } from "react";
import { BookMarked, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions } from "@/components/ui/MenuAccions";
import { ATLES_API, type AtlesCatalegEliminat, type AtlesCatalegNom, type AtlesCatalegResposta, type AtlesConfiguracio } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "@/components/atles/fitxa/base/api";
import { invalidaConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { Camp, Confirmacio, Dialeg, EstatBuit, Interruptor, Panell, Pill } from "@/components/atles/fitxa/base/ui";

export type TipusCamp = "text" | "textarea" | "number" | "bool" | "select" | "color" | "multiselect" | "criteris";

export interface DefCamp {
  clau: string;
  etiqueta: string;
  tipus: TipusCamp;
  ajuda?: string;
  opcions?: Array<{ valor: string; text: string }>;
  /** Només en crear (p. ex. la clau, que no es pot canviar) */
  nomesCrear?: boolean;
  obligatori?: boolean;
  /** Ocupa tota l'amplada */
  ample?: boolean;
  /** Valor nul si es buida (números i textos opcionals) */
  nullable?: boolean;
}

export interface ElementCataleg {
  id: string;
  clau?: string;
  nom?: string;
  actiu?: boolean;
  sistema?: boolean;
  refEstatuts?: string | null;
  ordre?: number;
}

const camp = (e: ElementCataleg, k: string): unknown => (e as unknown as Record<string, unknown>)[k];

export function EditorCataleg<T extends ElementCataleg>({
  cataleg,
  titol,
  descripcio,
  elements,
  camps,
  potEditar,
  onConfig,
  resum,
  inicial,
  agrupa,
  color,
  criterisDisponibles,
}: {
  cataleg: AtlesCatalegNom;
  titol: string;
  descripcio?: string;
  elements: T[];
  camps: DefCamp[];
  potEditar: boolean;
  onConfig: (c: AtlesConfiguracio) => void;
  /** Línia secundària de cada element */
  resum?: (e: T) => React.ReactNode;
  inicial: Record<string, unknown>;
  agrupa?: (e: T) => string;
  color?: (e: T) => string | null | undefined;
  criterisDisponibles?: AtlesConfiguracio["criterisDisponibles"];
}) {
  const toast = useToast();
  const [editant, setEditant] = useState<T | "nou" | null>(null);
  const [esborra, setEsborra] = useState<T | null>(null);

  const ordenats = useMemo(() => [...elements].sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0) || String(a.nom).localeCompare(String(b.nom), "ca")), [elements]);
  const grups = useMemo(() => {
    const m = new Map<string, T[]>();
    for (const e of ordenats) {
      const g = agrupa ? agrupa(e) : "";
      m.set(g, [...(m.get(g) ?? []), e]);
    }
    return [...m.entries()];
  }, [ordenats, agrupa]);

  const canviaActiu = async (e: T, actiu: boolean) => {
    try {
      const r = await atlesFetch<AtlesCatalegResposta>(ATLES_API.catalegElement(cataleg, e.id), { method: "PATCH", json: { actiu } });
      invalidaConfiguracio(r.configuracio);
      onConfig(r.configuracio);
      toast.success(`${e.nom ?? e.clau}: ${actiu ? "activat" : "desactivat"}`);
    } catch (err) {
      toast.error(missatgeError(err, "No s'ha pogut desar"));
    }
  };

  return (
    <Panell
      titol={titol}
      icona={BookMarked}
      sub={descripcio}
      padding="p-0"
      accions={
        potEditar && (
          <Button size="sm" onClick={() => setEditant("nou")} className="min-h-[32px]">
            <Plus size={12} aria-hidden="true" />
            Afegeix
          </Button>
        )
      }
    >
      {ordenats.length === 0 ? (
        <div className="p-16">
          <EstatBuit compacte titol="Aquest catàleg és buit" accio={potEditar ? <Button size="sm" onClick={() => setEditant("nou")}>Afegeix el primer</Button> : undefined} />
        </div>
      ) : (
        grups.map(([g, llista]) => (
          <div key={g || "tots"}>
            {g && <p className="px-14 pt-12 pb-4 text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary">{g}</p>}
            <ul className="divide-y divide-border">
              {llista.map((e) => {
                const c = color?.(e);
                return (
                  <li key={e.id} className={`flex items-start gap-10 px-14 py-10 ${e.actiu === false ? "bg-background/70" : ""}`}>
                    {c !== undefined && <span className="mt-4 inline-block h-[14px] w-[14px] shrink-0 rounded-[4px] border border-black/10" style={{ backgroundColor: c ?? "#E8EDF3" }} aria-hidden="true" />}
                    <div className="min-w-0 flex-1">
                      <p className={`text-[13px] font-semibold ${e.actiu === false ? "text-text-tertiary line-through decoration-1" : "text-text-primary"}`}>
                        {e.nom ?? e.clau}
                        {e.clau && <span className="ml-6 font-mono text-[10px] font-normal text-text-tertiary no-underline">{e.clau}</span>}
                      </p>
                      {resum && <div className="mt-2 text-[12px] text-text-secondary">{resum(e)}</div>}
                      <div className="mt-4 flex flex-wrap gap-6">
                        {e.refEstatuts && <Pill to="marca">{e.refEstatuts}</Pill>}
                        {e.sistema && <Pill title="Sembrat amb els Estatuts: es pot editar o desactivar, però no esborrar">Estatuts</Pill>}
                        {e.actiu === false && <Pill to="avis">Desactivat</Pill>}
                      </div>
                    </div>
                    {potEditar && e.actiu !== undefined && <Interruptor actiu={e.actiu !== false} onChange={(v) => canviaActiu(e, v)} etiqueta={`${e.actiu === false ? "Activa" : "Desactiva"} ${e.nom ?? e.clau}`} />}
                    {potEditar && (
                      <MenuAccions
                        label={`Accions de ${e.nom ?? e.clau}`}
                        items={[
                          { id: "edita", label: "Edita", icon: <Pencil size={14} />, onSelect: () => setEditant(e) },
                          { id: "esborra", label: e.sistema ? "Desactiva…" : "Esborra…", hint: e.sistema ? "Els elements dels Estatuts no s'esborren" : "Si està en ús, es desactiva", icon: <Trash2 size={14} />, tone: "danger", separat: true, onSelect: () => setEsborra(e) },
                        ]}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      <FormulariElement
        obert={!!editant}
        element={editant === "nou" ? null : editant}
        cataleg={cataleg}
        camps={camps}
        inicial={inicial}
        criterisDisponibles={criterisDisponibles}
        onTanca={() => setEditant(null)}
        onDesat={(c) => {
          invalidaConfiguracio(c);
          onConfig(c);
        }}
      />
      <Confirmacio
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol={esborra?.sistema ? `Desactiva «${esborra?.nom ?? ""}»` : `Esborra «${esborra?.nom ?? esborra?.clau ?? ""}»`}
        text={esborra?.sistema ? "És un element sembrat amb els Estatuts: es desactivarà i el podràs tornar a activar quan vulguis." : "Si l'element està en ús, es desactivarà en lloc d'esborrar-se."}
        textBoto={esborra?.sistema ? "Desactiva" : "Esborra"}
        perillos
        onConfirma={async () => {
          if (!esborra) return;
          const r = await atlesFetch<AtlesCatalegEliminat>(ATLES_API.catalegElement(cataleg, esborra.id), { method: "DELETE" });
          invalidaConfiguracio(r.configuracio);
          onConfig(r.configuracio);
          toast.success(r.resultat === "ESBORRAT" ? "Element esborrat" : "Element desactivat (és en ús o és dels Estatuts)");
        }}
      />
    </Panell>
  );
}

function FormulariElement({
  obert,
  element,
  cataleg,
  camps,
  inicial,
  criterisDisponibles,
  onTanca,
  onDesat,
}: {
  obert: boolean;
  element: ElementCataleg | null;
  cataleg: AtlesCatalegNom;
  camps: DefCamp[];
  inicial: Record<string, unknown>;
  criterisDisponibles?: AtlesConfiguracio["criterisDisponibles"];
  onTanca: () => void;
  onDesat: (c: AtlesConfiguracio) => void;
}) {
  const toast = useToast();
  const [v, setV] = useState<Record<string, unknown>>({});
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!obert) return;
    setError(null);
    setV(element ? Object.fromEntries(camps.map((c) => [c.clau, camp(element, c.clau)])) : { ...inicial });
    // Només en obrir o canviar d'element: camps i inicial són literals que es recreen a cada render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obert, element]);

  const visibles = camps.filter((c) => !(element && c.nomesCrear));

  const desa = async () => {
    for (const c of visibles) {
      if (c.obligatori && (v[c.clau] === undefined || v[c.clau] === null || v[c.clau] === "")) return setError(`Cal omplir «${c.etiqueta}».`);
    }
    const cos: Record<string, unknown> = {};
    for (const c of visibles) {
      let x = v[c.clau];
      if ((c.tipus === "text" || c.tipus === "textarea") && typeof x === "string") x = x.trim() === "" && c.nullable ? null : x.trim();
      if (c.tipus === "number" && (x === "" || x === undefined)) x = c.nullable ? null : undefined;
      if (x === undefined) continue;
      if (element && JSON.stringify(camp(element, c.clau) ?? null) === JSON.stringify(x ?? null)) continue;
      cos[c.clau] = x;
    }
    if (element && Object.keys(cos).length === 0) return onTanca();
    setEnviant(true);
    setError(null);
    try {
      const r = element
        ? await atlesFetch<AtlesCatalegResposta>(ATLES_API.catalegElement(cataleg, element.id), { method: "PATCH", json: cos })
        : await atlesFetch<AtlesCatalegResposta>(ATLES_API.cataleg(cataleg), { method: "POST", json: cos });
      onDesat(r.configuracio);
      toast.success(element ? "Canvis desats" : "Element creat");
      onTanca();
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol={element ? `Edita «${element.nom ?? element.clau}»` : "Nou element"}
      descripcio={element?.sistema ? "Element sembrat amb els Estatuts del 2024. Els canvis es conserven: les actualitzacions de Clio no els sobreescriuen." : undefined}
      ample="max-w-[640px]"
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Desa
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        {visibles.map((c) => (
          <CampValor key={c.clau} def={c} valor={v[c.clau]} onChange={(x) => setV((o) => ({ ...o, [c.clau]: x }))} criterisDisponibles={criterisDisponibles} />
        ))}
        {error && <p role="alert" className="sm:col-span-2 text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}

export function CampValor({ def, valor, onChange, criterisDisponibles }: { def: DefCamp; valor: unknown; onChange: (v: unknown) => void; criterisDisponibles?: AtlesConfiguracio["criterisDisponibles"] }) {
  const ample = def.ample || def.tipus === "textarea" || def.tipus === "multiselect" || def.tipus === "criteris" ? "sm:col-span-2" : "";
  if (def.tipus === "bool") {
    return (
      <div className={`flex items-center ${ample}`}>
        <Interruptor actiu={!!valor} onChange={onChange} etiqueta={def.etiqueta} descripcio={def.ajuda ?? ""} />
      </div>
    );
  }
  if (def.tipus === "multiselect") {
    const sel = new Set(Array.isArray(valor) ? (valor as string[]) : []);
    return (
      <fieldset className={ample}>
        <legend className="text-[12px] font-semibold text-text-primary">{def.etiqueta}</legend>
        {def.ajuda && <p className="text-[11px] text-text-tertiary">{def.ajuda}</p>}
        <div className="mt-6 flex flex-wrap gap-6">
          {(def.opcions ?? []).map((o) => {
            const on = sel.has(o.valor);
            return (
              <button
                key={o.valor}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const n = new Set(sel);
                  if (on) n.delete(o.valor);
                  else n.add(o.valor);
                  onChange(Array.from(n));
                }}
                className={`min-h-[32px] rounded-pill border px-10 text-[12px] ${on ? "border-brand bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary hover:bg-background"}`}
              >
                {o.text}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }
  if (def.tipus === "criteris") {
    const llista = Array.isArray(valor) ? (valor as Array<{ criteri: string; valor?: number }>) : [];
    const disp = criterisDisponibles ?? [];
    return (
      <fieldset className={ample}>
        <legend className="text-[12px] font-semibold text-text-primary">{def.etiqueta}</legend>
        <p className="text-[11px] text-text-tertiary">{def.ajuda ?? "Es compleix l'estat quan es compleixen tots els criteris (I lògica)."}</p>
        <ul className="mt-6 space-y-6">
          {llista.map((c, i) => {
            const d = disp.find((x) => x.criteri === c.criteri);
            return (
              <li key={i} className="flex flex-wrap items-center gap-6">
                <select
                  aria-label={`Criteri ${i + 1}`}
                  value={c.criteri}
                  onChange={(e) => onChange(llista.map((x, j) => (j === i ? { criteri: e.target.value, ...(disp.find((y) => y.criteri === e.target.value)?.ambValor ? { valor: x.valor ?? 1 } : {}) } : x)))}
                  className="min-h-[36px] flex-1 min-w-[200px] rounded-small border border-border bg-surface px-8 text-[13px]"
                >
                  {disp.map((x) => (
                    <option key={x.criteri} value={x.criteri}>
                      {x.descripcio}
                    </option>
                  ))}
                </select>
                {d?.ambValor && (
                  <input
                    type="number"
                    min={0}
                    aria-label={`Valor del criteri ${i + 1}`}
                    value={c.valor ?? ""}
                    onChange={(e) => onChange(llista.map((x, j) => (j === i ? { ...x, valor: Number(e.target.value) } : x)))}
                    className="min-h-[36px] w-[90px] rounded-small border border-border bg-surface px-8 text-[13px]"
                  />
                )}
                <button type="button" onClick={() => onChange(llista.filter((_, j) => j !== i))} aria-label={`Treu el criteri ${i + 1}`} className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-red-700 hover:bg-red-50">
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        {disp.length > 0 && (
          <Button variant="dashed" size="sm" className="mt-6" onClick={() => onChange([...llista, { criteri: disp[0].criteri, ...(disp[0].ambValor ? { valor: 1 } : {}) }])}>
            <Plus size={12} aria-hidden="true" />
            Afegeix un criteri
          </Button>
        )}
      </fieldset>
    );
  }
  return (
    <Camp etiqueta={def.etiqueta} ajuda={def.ajuda} obligatori={def.obligatori} className={ample}>
      {(p) =>
        def.tipus === "textarea" ? (
          <textarea {...p} rows={3} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} />
        ) : def.tipus === "select" ? (
          <select {...p} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value || (def.nullable ? null : ""))}>
            {def.nullable && <option value="">—</option>}
            {(def.opcions ?? []).map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.text}
              </option>
            ))}
          </select>
        ) : def.tipus === "number" ? (
          <input {...p} type="number" value={valor === null || valor === undefined ? "" : String(valor)} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
        ) : def.tipus === "color" ? (
          <div className="flex items-center gap-8">
            <input type="color" aria-label={`${def.etiqueta} (selector)`} value={(valor as string) || "#E8EDF3"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-[36px] w-[48px] cursor-pointer rounded-small border border-border bg-surface p-2" />
            <input {...p} value={(valor as string) ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="#RRGGBB" />
          </div>
        ) : (
          <input
            {...p}
            value={(valor as string) ?? ""}
            onChange={(e) => onChange(def.clau === "clau" ? e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") : e.target.value)}
            className={`${p.className} ${def.clau === "clau" ? "font-mono" : ""}`}
          />
        )
      }
    </Camp>
  );
}
