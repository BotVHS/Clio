"use client";

/**
 * Configuració d'una sessió de comissió informativa (nom, membres i vot
 * ponderat) i guia breu de com funcionen les comissions. La IA rep aquestes
 * dades al dossier per calcular l'aritmètica de cada dictamen.
 */

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Loader2, Users } from "lucide-react";
import { Field, controlCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { MARC_COMISSIONS_INFORMATIVES } from "@/lib/municipi-preparacio";
import type { PreparacioDetall, RegidorBasic } from "@/lib/municipi-preparacio-api";
import { errorText, usePatchPreparacio } from "./usePreparacio";
import { Desplegable } from "./ui";

export function ComissioPanel({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const [nom, setNom] = useState(p.organNom ?? "");
  useEffect(() => setNom(p.organNom ?? ""), [p.organNom]);

  const regidors = useMemo(() => p.regidors.filter((r) => r.actiu || p.organMembresIds.includes(r.id)), [p.regidors, p.organMembresIds]);
  const perGrup = useMemo(() => {
    const grups = p.grups.map((g) => ({ grup: g, regidors: regidors.filter((r) => r.grupId === g.id) })).filter((x) => x.regidors.length);
    const sense = regidors.filter((r) => !r.grupId || !p.grups.some((g) => g.id === r.grupId));
    return sense.length ? [...grups, { grup: null, regidors: sense }] : grups;
  }, [p.grups, regidors]);
  const membres = new Set(p.organMembresIds);
  const nostres = regidors.filter((r) => r.propi && membres.has(r.id));

  const desa = (c: Parameters<typeof patch.mutate>[0], ok?: string) =>
    patch.mutate(c, {
      onSuccess: () => ok && toast.success(ok),
      onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`),
    });

  const commuta = (r: RegidorBasic) => {
    const nous = membres.has(r.id) ? p.organMembresIds.filter((x) => x !== r.id) : [...p.organMembresIds, r.id];
    desa({ organMembresIds: nous });
  };

  return (
    <Seccio
      id="materials-comissio"
      titol="La comissió"
      icon={<Users size={14} />}
      n={p.organMembresIds.length || undefined}
      subtitol="Qui hi seu i com es vota: la IA en calcula l'aritmètica de cada dictamen i prepara els nostres membres."
      dreta={patch.isPending ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none text-text-tertiary" aria-label="Desant" /> : undefined}
    >
      <div className="space-y-14">
        <div className="grid gap-10 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field label="Nom de la comissió">
            {potEditar ? (
              <input
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                onBlur={() => nom.trim() !== (p.organNom ?? "") && desa({ organNom: nom.trim() || null }, "Desat")}
                maxLength={200}
                placeholder="P. ex. Comissió Informativa d'Hisenda i Serveis Generals"
                className={controlCls}
              />
            ) : (
              <p className="text-[13px] text-text-primary">{p.organNom || "Sense nom"}</p>
            )}
          </Field>
          <label className={`inline-flex items-center gap-8 min-h-[40px] text-[13px] text-text-primary ${potEditar ? "cursor-pointer" : ""}`}>
            <input
              type="checkbox"
              checked={p.votPonderat}
              disabled={!potEditar}
              onChange={(e) => desa({ votPonderat: e.target.checked })}
              className="w-[16px] h-[16px] accent-[#0f4c81]"
            />
            Vot ponderat
          </label>
        </div>

        <fieldset>
          <legend className="text-[12px] font-semibold text-text-primary">Membres</legend>
          <p className="text-[11px] text-text-secondary mb-8">
            {p.organMembresIds.length
              ? `${p.organMembresIds.length} ${p.organMembresIds.length === 1 ? "membre" : "membres"}${nostres.length ? ` · nostres: ${nostres.map((r) => r.nom).join(", ")}` : " · cap dels nostres regidors"}`
              : "Marca qui hi seu. Si no ho indiques, la IA en deduirà la composició (proporcional al Ple) i t'ho avisarà."}
          </p>
          {perGrup.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">No hi ha regidors donats d&apos;alta en aquest municipi.</p>
          ) : (
            <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
              {perGrup.map(({ grup, regidors: rs }) => (
                <div key={grup?.id ?? "sense"} className="rounded-small border border-border bg-background/60 p-8">
                  <p className="flex items-center gap-6 px-2 pb-4 text-[11px] font-bold uppercase tracking-[1px] text-text-tertiary">
                    <span className="w-[9px] h-[9px] rounded-[2px] shrink-0" style={{ backgroundColor: grup?.color ?? "#cbd5e1" }} aria-hidden />
                    <span className="truncate">{grup ? grup.sigles || grup.nom : "Sense grup"}</span>
                    {grup?.propi && <span className="normal-case tracking-normal font-semibold text-brand">(nostre)</span>}
                    {grup?.govern && <span className="normal-case tracking-normal font-medium">(govern)</span>}
                  </p>
                  <ul>
                    {rs.map((r) => (
                      <li key={r.id}>
                        <label className={`flex items-center gap-8 min-h-[32px] px-2 rounded-[6px] text-[12px] ${potEditar ? "cursor-pointer hover:bg-surface" : ""}`}>
                          <input
                            type="checkbox"
                            checked={membres.has(r.id)}
                            disabled={!potEditar || patch.isPending}
                            onChange={() => commuta(r)}
                            className="w-[15px] h-[15px] accent-[#0f4c81]"
                          />
                          <span className={`min-w-0 truncate ${r.propi ? "font-semibold text-text-primary" : "text-text-secondary"}`}>{r.nom}</span>
                          {!r.actiu && <span className="text-[10px] text-text-tertiary">(baixa)</span>}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        <Desplegable titol="Com funcionen les comissions informatives" icon={<BookOpen size={13} className="text-text-tertiary" aria-hidden />}>
          <dl className="space-y-8 pt-4">
            {MARC_COMISSIONS_INFORMATIVES.map((m) => (
              <div key={m.titol}>
                <dt className="flex items-center gap-6 text-[12px] font-semibold text-text-primary">
                  <Check size={12} className="text-emerald-600" aria-hidden /> {m.titol}
                </dt>
                <dd className="pl-[18px] text-[12px] text-text-secondary leading-relaxed">{m.text}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 text-[11px] text-text-tertiary">Règim general: el Reglament Orgànic Municipal (ROM) de cada ajuntament el concreta (periodicitat, publicitat, vot ponderat...).</p>
        </Desplegable>
      </div>
    </Seccio>
  );
}
