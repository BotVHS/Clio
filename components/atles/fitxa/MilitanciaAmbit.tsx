"use client";

/**
 * Militància agregada d'un àmbit: militants joves (mòdul Jovent), afiliats i contactes
 * (comptadors, emmascarats per sota del llindar si no hi ha permís) i recomptes
 * periòdics (afiliats, simpatitzants, contactes, voluntaris) amb la seva evolució.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Plus, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, atlesFetch, missatgeError, useAtlesDades } from "./base/api";
import { ATLES_API, type AtlesFitxaAmbit, type AtlesRecompte, type AtlesRecomptesLlista } from "@/lib/atles-contracte";
import { Camp, Carregant, Dialeg, EstatBuit, EstatError, Panell, Xifra } from "./base/ui";
import { comptador, data, esEmmascarat } from "./base/format";

const TIPUS: Record<AtlesRecompte["tipus"], string> = { AFILIATS: "Afiliats", SIMPATITZANTS: "Simpatitzants", CONTACTES: "Contactes", VOLUNTARIS: "Voluntaris" };

export function MilitanciaAmbit({ fitxa }: { fitxa: AtlesFitxaAmbit }) {
  const ind = fitxa.implantacio?.indicadors;
  const g = fitxa.agregat;
  const joves = g ? g.militantsJoves : ind?.militantsJoves ?? 0;
  const afiliats = g ? g.afiliats : ind?.afiliats ?? 0;
  const contactes = ind?.contactes;
  const pob = fitxa.ambit.poblacio;
  const taxa = typeof afiliats === "number" && pob ? (afiliats / pob) * 1000 : null;
  const { dades, error, carregant, recarrega } = useAtlesDades<AtlesRecomptesLlista>(ambParams(ATLES_API.recomptes, { ambit: fitxa.ambit.id }));
  const [nou, setNou] = useState(false);
  const potEditar = fitxa.permisos.atles === "EDIT" && fitxa.potEditar;
  const emmascarat = esEmmascarat(joves) || esEmmascarat(afiliats) || esEmmascarat(contactes);

  const series = useMemo(() => {
    const m = new Map<AtlesRecompte["tipus"], AtlesRecompte[]>();
    for (const r of (dades?.recomptes ?? []).filter((x) => x.ambitId === fitxa.ambit.id)) m.set(r.tipus, [...(m.get(r.tipus) ?? []), r]);
    for (const l of m.values()) l.sort((a, b) => a.data.localeCompare(b.data));
    return [...m.entries()];
  }, [dades, fitxa.ambit.id]);

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
        <Xifra etiqueta="Militants joves (Jovent)" valor={comptador(joves)} icona={Users} />
        <Xifra etiqueta="Afiliats" valor={comptador(afiliats)} nota={taxa !== null ? `${taxa.toFixed(1).replace(".", ",")} per 1.000 hab.` : undefined} />
        {contactes !== undefined && <Xifra etiqueta="Contactes" valor={comptador(contactes)} />}
        {g && <Xifra etiqueta="Agrupacions locals" valor={g.agrupacions} />}
      </div>

      <p className="flex items-start gap-6 text-[12px] text-text-secondary">
        <ShieldCheck size={14} className="shrink-0 mt-1 text-text-tertiary" aria-hidden="true" />
        <span>
          Només es mostren comptadors agregats (RGPD, art. 9).{" "}
          {emmascarat && "Els valors petits apareixen com a «menys de N» perquè no tens el permís de persones. "}
          Les llistes nominals de militants joves són al mòdul Jovent, amb els seus permisos.
        </span>
      </p>
      <Link href="/jovent/militants" className="inline-flex items-center gap-6 text-[13px] font-semibold text-brand hover:underline">
        <ExternalLink size={13} aria-hidden="true" />
        Obre el mòdul Jovent
      </Link>

      <Panell
        titol="Recomptes"
        sub="Xifres agregades registrades amb data i font, per seguir l'evolució."
        accions={
          potEditar && (
            <Button size="sm" variant="secondary" onClick={() => setNou(true)} className="min-h-[32px]">
              <Plus size={12} aria-hidden="true" />
              Registra un recompte
            </Button>
          )
        }
      >
        {carregant && !dades ? (
          <Carregant files={2} />
        ) : error && !dades ? (
          <EstatError compacte error={error} onReintenta={recarrega} />
        ) : series.length === 0 ? (
          <EstatBuit compacte titol="Encara no hi ha recomptes" text="Registra el nombre d'afiliats, simpatitzants o voluntaris per veure'n l'evolució." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
            {series.map(([tipus, l]) => {
              const nums = l.map((r) => (typeof r.valor === "number" ? r.valor : 0));
              const max = Math.max(1, ...nums);
              const darrer = l[l.length - 1];
              return (
                <div key={tipus} className="min-w-0">
                  <div className="flex items-baseline justify-between">
                    <h4 className="text-[12px] font-semibold text-text-primary">{TIPUS[tipus]}</h4>
                    <span className="text-[12px] tabular-nums text-text-secondary">
                      {comptador(darrer.valor)} · {data(darrer.data)}
                    </span>
                  </div>
                  <div className="mt-8 flex items-end gap-3 h-[56px]" role="img" aria-label={`Evolució de ${TIPUS[tipus].toLowerCase()}: ${l.map((r) => `${data(r.data)} ${comptador(r.valor)}`).join("; ")}`}>
                    {l.slice(-16).map((r, i) => (
                      <div key={r.id} title={`${data(r.data)}: ${comptador(r.valor)}${r.font ? ` (${r.font})` : ""}`} className={`flex-1 rounded-t-[2px] ${i === Math.min(l.length, 16) - 1 ? "bg-brand" : "bg-brand/40"}`} style={{ height: `${Math.max(4, ((typeof r.valor === "number" ? r.valor : 0) / max) * 100)}%` }} />
                    ))}
                  </div>
                  <details className="mt-6">
                    <summary className="cursor-pointer text-[11px] text-text-tertiary hover:text-text-primary">Mostra les dades</summary>
                    <table className="mt-4 w-full text-[12px]">
                      <tbody>
                        {[...l].reverse().map((r) => (
                          <tr key={r.id} className="border-t border-border">
                            <td className="py-4">{data(r.data)}</td>
                            <td className="py-4 text-right tabular-nums">{comptador(r.valor)}</td>
                            <td className="py-4 pl-8 text-text-tertiary">{r.font ?? ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                </div>
              );
            })}
          </div>
        )}
      </Panell>
      <NouRecompte obert={nou} onTanca={() => setNou(false)} ambitId={fitxa.ambit.id} onDesat={recarrega} />
    </div>
  );
}

function NouRecompte({ obert, onTanca, ambitId, onDesat }: { obert: boolean; onTanca: () => void; ambitId: string; onDesat: () => void }) {
  const toast = useToast();
  const [tipus, setTipus] = useState<AtlesRecompte["tipus"]>("AFILIATS");
  const [valor, setValor] = useState("");
  const [dia, setDia] = useState(new Date().toISOString().slice(0, 10));
  const [font, setFont] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (obert) {
      setValor("");
      setFont("");
      setError(null);
    }
  }, [obert]);
  const desa = async () => {
    const n = Number(valor);
    if (!valor || !Number.isInteger(n) || n < 0) return setError("Indica un nombre enter positiu.");
    setEnviant(true);
    try {
      await atlesFetch(ATLES_API.recomptes, { method: "POST", json: { ambitId, tipus, data: dia, valor: n, font: font.trim() || null } });
      toast.success("Recompte registrat");
      onDesat();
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
      titol="Registra un recompte"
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
        <Camp etiqueta="Tipus">
          {(p) => (
            <select {...p} value={tipus} onChange={(e) => setTipus(e.target.value as AtlesRecompte["tipus"])}>
              {(Object.keys(TIPUS) as AtlesRecompte["tipus"][]).map((t) => (
                <option key={t} value={t}>
                  {TIPUS[t]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Valor" obligatori>
          {(p) => <input {...p} type="number" min={0} inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value)} />}
        </Camp>
        <Camp etiqueta="Data">
          {(p) => <input {...p} type="date" value={dia} onChange={(e) => setDia(e.target.value)} />}
        </Camp>
        <Camp etiqueta="Font">
          {(p) => <input {...p} value={font} onChange={(e) => setFont(e.target.value)} placeholder="Cens d'afiliació, assemblea…" maxLength={200} />}
        </Camp>
        {error && <p role="alert" className="sm:col-span-2 text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
