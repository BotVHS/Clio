"use client";

/**
 * Regidors propis d'un municipi (o del subarbre d'un àmbit agregat), amb alta manual,
 * baixa amb motiu i sincronització amb els espais municipals (MunicipiRegidor propi).
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Landmark, Plus, RefreshCw, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions } from "@/components/ui/MenuAccions";
import {
  ATLES_API,
  type AtlesFitxaAmbit,
  type AtlesRegidor,
  type AtlesRegidorCrea,
  type AtlesRegidorsLlista,
  type AtlesSincronitzacioRegidors,
} from "@/lib/atles-contracte";
import { ambParams, atlesFetch, missatgeError, useAtlesDades } from "./base/api";
import { useConfiguracio, useEleccions } from "./base/configuracio";
import { Avis, Camp, Carregant, Confirmacio, Dialeg, EstatBuit, EstatError, Interruptor, Panell, Pill } from "./base/ui";
import { ESTAT_REGIDOR, data, pl } from "./base/format";

export function RegidorsAmbit({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  const esMunicipi = fitxa.ambit.tipus === "MUNICIPI";
  const potEditar = fitxa.permisos.atles === "EDIT" && fitxa.potEditar;
  const llista = useAtlesDades<AtlesRegidorsLlista>(esMunicipi ? null : ambParams(ATLES_API.regidors, { ambit: fitxa.ambit.id }));
  const regidors = useMemo(() => (esMunicipi ? fitxa.regidors : llista.dades?.regidors ?? []), [esMunicipi, fitxa.regidors, llista.dades]);
  const toast = useToast();
  const [sincronitzant, setSincronitzant] = useState(false);
  const [resultat, setResultat] = useState<AtlesSincronitzacioRegidors | null>(null);
  const [nou, setNou] = useState(false);
  const [baixa, setBaixa] = useState<AtlesRegidor | null>(null);

  const refresca = () => (esMunicipi ? recarrega() : llista.recarrega());

  const sincronitza = async () => {
    setSincronitzant(true);
    try {
      const r = await atlesFetch<AtlesSincronitzacioRegidors>(ATLES_API.regidorsSincronitza, { method: "POST", json: {} });
      setResultat(r);
      toast.success("Sincronització feta");
      refresca();
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut sincronitzar"));
    } finally {
      setSincronitzant(false);
    }
  };

  const perMunicipi = useMemo(() => {
    const m = new Map<string, { nom: string; id: string; regidors: AtlesRegidor[] }>();
    for (const r of regidors) {
      const e = m.get(r.ambit.id) ?? { nom: r.ambit.nom, id: r.ambit.id, regidors: [] };
      e.regidors.push(r);
      m.set(r.ambit.id, e);
    }
    return [...m.values()].sort((a, b) => b.regidors.length - a.regidors.length || a.nom.localeCompare(b.nom, "ca"));
  }, [regidors]);

  if (!esMunicipi && llista.carregant && !llista.dades) return <Carregant text="Carregant els regidors…" />;
  if (!esMunicipi && llista.error && !llista.dades) return <EstatError error={llista.error} onReintenta={llista.recarrega} />;

  const govern = regidors.some((r) => r.govern);
  const accions = (
    <>
      {potEditar && (
        <Button variant="secondary" size="sm" onClick={sincronitza} loading={sincronitzant} className="min-h-[32px]">
          {!sincronitzant && <RefreshCw size={12} aria-hidden="true" />}
          Sincronitza amb els espais municipals
        </Button>
      )}
      {potEditar && esMunicipi && (
        <Button size="sm" onClick={() => setNou(true)} className="min-h-[32px]">
          <Plus size={12} aria-hidden="true" />
          Afegeix un regidor
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-16">
      {resultat && (
        <Avis to="ok" titol="Sincronització amb els espais municipals">
          {pl(resultat.espais, "espai revisat", "espais revisats")} · {pl(resultat.creats, "regidor nou", "regidors nous")} · {pl(resultat.actualitzats, "actualitzat", "actualitzats")} · {pl(resultat.baixes, "baixa", "baixes")}
          {resultat.senseMunicipi.length > 0 && <> · Espais sense municipi vinculat: {resultat.senseMunicipi.join(", ")}</>}
        </Avis>
      )}
      <Panell
        titol={esMunicipi ? `Regidors (${regidors.length})` : `Regidors al territori (${regidors.length})`}
        icona={Landmark}
        accions={accions}
        sub={
          esMunicipi && regidors.length > 0
            ? `${govern ? "Al govern municipal" : "A l'oposició"}${fitxa.marcLegal ? ` · ${regidors.length} de ${fitxa.marcLegal.ple} regidors del ple` : ""}`
            : undefined
        }
        padding="p-0"
      >
        {regidors.length === 0 ? (
          <div className="p-16">
            <EstatBuit
              compacte
              icona={Landmark}
              titol={esMunicipi ? "No hi ha representació municipal aquí" : "Cap regidor propi en aquest territori"}
              text={potEditar ? "Afegeix-los a mà o sincronitza'ls des de l'espai municipal si n'hi ha un d'enllaçat." : undefined}
            />
          </div>
        ) : esMunicipi ? (
          <ul className="divide-y divide-border">
            {regidors.map((r) => (
              <FilaRegidor key={r.id} r={r} potEditar={potEditar} onBaixa={() => setBaixa(r)} />
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-border">
            {perMunicipi.map((m) => (
              <li key={m.id} className="px-14 py-10">
                <div className="flex items-center justify-between gap-8">
                  <Link href={`/atles/ambit/${encodeURIComponent(m.id)}?pestanya=regidors`} className="text-[13px] font-semibold text-text-primary hover:text-brand hover:underline">
                    {m.nom}
                  </Link>
                  <span className="text-[12px] tabular-nums text-text-secondary">{m.regidors.length}</span>
                </div>
                <p className="mt-2 text-[12px] text-text-secondary">{m.regidors.map((r) => r.nom + (r.govern ? " (govern)" : "")).join(" · ")}</p>
              </li>
            ))}
          </ul>
        )}
      </Panell>

      {esMunicipi && fitxa.espaiMunicipal && (
        <Link href={`/municipi/${fitxa.espaiMunicipal.slug}`} className="inline-flex items-center gap-6 text-[13px] font-semibold text-brand hover:underline">
          <ExternalLink size={13} aria-hidden="true" />
          Obre l&apos;espai municipal de {fitxa.espaiMunicipal.nom}
        </Link>
      )}

      {esMunicipi && <NouRegidor obert={nou} onTanca={() => setNou(false)} ambitId={fitxa.ambit.id} onDesat={refresca} />}
      <Confirmacio
        obert={!!baixa}
        onTanca={() => setBaixa(null)}
        titol={`Dona de baixa ${baixa?.nom ?? ""}`}
        text="El regidor deixarà de comptar com a vigent. Es conserva a l'historial."
        textBoto="Dona de baixa"
        perillos
        demanaMotiu
        motiuObligatori
        etiquetaMotiu="Motiu de la baixa"
        onConfirma={async (motiu) => {
          if (!baixa) return;
          await atlesFetch<AtlesRegidor>(ATLES_API.regidor(baixa.id), { method: "PATCH", json: { estat: "BAIXA", dataBaixa: new Date().toISOString().slice(0, 10), motiuBaixa: motiu } });
          toast.success("Baixa registrada");
          refresca();
        }}
      />
    </div>
  );
}

function FilaRegidor({ r, potEditar, onBaixa }: { r: AtlesRegidor; potEditar: boolean; onBaixa: () => void }) {
  return (
    <li className="flex items-start gap-10 px-14 py-10">
      <span className="mt-2 inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full bg-brand-light text-[11px] font-bold text-brand" aria-hidden="true">
        {r.nom
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0])
          .join("")
          .toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-text-primary">{r.nom}</p>
        <p className="mt-2 text-[12px] text-text-secondary">
          {[r.tipusCarrec?.nom ?? "Regidor/a", r.govern ? "Govern" : "Oposició", r.eleccio?.nom, r.dataAlta ? `des del ${data(r.dataAlta)}` : null, r.mandatNum ? `${r.mandatNum}r mandat` : null].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-4 flex flex-wrap gap-6">
          {r.estat !== "ACTIU" && <Pill to="avis">{ESTAT_REGIDOR[r.estat]}</Pill>}
          {r.municipiRegidorId && <Pill to="curs">Sincronitzat amb l&apos;espai municipal</Pill>}
        </div>
      </div>
      {potEditar && <MenuAccions label={`Accions de ${r.nom}`} items={[{ id: "baixa", label: "Dona de baixa…", icon: <UserMinus size={14} />, tone: "danger", onSelect: onBaixa }]} />}
    </li>
  );
}

function NouRegidor({ obert, onTanca, ambitId, onDesat }: { obert: boolean; onTanca: () => void; ambitId: string; onDesat: () => void }) {
  const toast = useToast();
  const { dades: config } = useConfiguracio(obert);
  const { dades: eleccions } = useEleccions(obert);
  const [f, setF] = useState<AtlesRegidorCrea>({ ambitId, nom: "" });
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (obert) {
      setF({ ambitId, nom: "", govern: false, estat: "ACTIU" });
      setError(null);
    }
  }, [obert, ambitId]);
  const carrecs = (config?.tipusCarrec ?? []).filter((t) => t.actiu && t.categoria === "INSTITUCIONAL");
  const desa = async () => {
    if (!f.nom.trim()) return setError("Cal el nom del regidor.");
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch<AtlesRegidor>(ATLES_API.regidors, { method: "POST", json: { ...f, nom: f.nom.trim() } });
      toast.success("Regidor afegit");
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
      titol="Afegeix un regidor"
      descripcio="El nom d'un càrrec electe és públic. Si hi ha espai municipal enllaçat, és millor sincronitzar."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Afegeix
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <Camp etiqueta="Nom i cognoms" obligatori>
          {(p) => <input {...p} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} maxLength={200} />}
        </Camp>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <Camp etiqueta="Càrrec">
            {(p) => (
              <select {...p} value={f.tipusCarrecId ?? ""} onChange={(e) => setF({ ...f, tipusCarrecId: e.target.value || null })}>
                <option value="">Regidor/a</option>
                {carrecs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Elecció">
            {(p) => (
              <select {...p} value={f.eleccioId ?? ""} onChange={(e) => setF({ ...f, eleccioId: e.target.value || null })}>
                <option value="">Sense especificar</option>
                {(eleccions ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Data d'alta">
            {(p) => <input {...p} type="date" value={f.dataAlta ?? ""} onChange={(e) => setF({ ...f, dataAlta: e.target.value || null })} />}
          </Camp>
          <Camp etiqueta="Mandat núm.">
            {(p) => <input {...p} type="number" min={1} max={20} value={f.mandatNum ?? ""} onChange={(e) => setF({ ...f, mandatNum: e.target.value ? Number(e.target.value) : null })} />}
          </Camp>
        </div>
        <Interruptor actiu={!!f.govern} onChange={(v) => setF({ ...f, govern: v })} etiqueta="Forma part del govern municipal" descripcio="" />
        {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}
      </div>
    </Dialeg>
  );
}
