"use client";

/**
 * Pestanya «Organització» d'un espai municipal: vincle amb el municipi de l'Atles i,
 * un cop vinculat, la fitxa de l'Atles d'aquest municipi (i, a Barcelona, dels seus
 * districtes i barris) amb els permisos de l'espai.
 *
 * Reutilitza la fitxa de l'Atles (components/atles/fitxa) sense duplicar-la: mentre la
 * pestanya és oberta, les crides a /api/atles/** es redirigeixen a l'API de l'espai
 * (/api/municipi/[slug]/atles/**, amb l'abast limitat al municipi) i els enllaços de la
 * fitxa es mantenen dins de l'espai.
 */

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChevronRight, ExternalLink, Link2, Link2Off, Loader2, MapPinned, Network, Search } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { FitxaAmbit } from "@/components/atles/fitxa/FitxaAmbit";
import { Avis, Confirmacio, EstatError } from "@/components/atles/fitxa/base/ui";
import { atlesFetch, esSensePermis, missatgeError } from "@/components/atles/fitxa/base/api";
import { ambitDinsEspai, destiEnllacAtles, reescriuUrlAtles, type AtlesMunicipiOpcio, type AtlesVincleEstat } from "@/lib/atles-espai";

// ─── Redirecció de l'API (comptador de referències) ──────────────────────────

let installs = 0;
let fetchOriginal: typeof fetch | null = null;
let apiBaseActiva = "";

function instalaRedireccio(apiBase: string): () => void {
  apiBaseActiva = apiBase;
  if (installs++ === 0) {
    fetchOriginal = window.fetch;
    const orig = fetchOriginal.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const nova = reescriuUrlAtles(url, apiBaseActiva, window.location.origin);
      if (nova === url) return orig(input, init);
      return input instanceof Request ? orig(new Request(nova, input), init) : orig(nova, init);
    };
  }
  return () => {
    if (--installs === 0 && fetchOriginal) {
      window.fetch = fetchOriginal;
      fetchOriginal = null;
    }
  };
}

const BOTO = "inline-flex items-center gap-6 min-h-[36px] px-12 rounded-small text-[13px] font-medium transition-colors disabled:opacity-50";
const BOTO_SECUNDARI = `${BOTO} border border-border bg-surface text-text-primary shadow-card hover:bg-background`;
const BOTO_PRIMARI = `${BOTO} bg-brand text-white shadow-sm hover:bg-brand-hover`;

export function EspaiAtles() {
  const { slug, apiBase, basePath, clioUser } = useMunicipi();
  const [estat, setEstat] = useState<AtlesVincleEstat | null>(null);
  const [error, setError] = useState<unknown>(null);
  const urlVincle = `${apiBase}/atles/vincle`;

  const carrega = useCallback(async () => {
    setError(null);
    try {
      setEstat(await atlesFetch<AtlesVincleEstat>(urlVincle));
    } catch (e) {
      setError(e);
    }
  }, [urlVincle]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  if (error) return <EstatError error={error} onReintenta={carrega} titol="No s'ha pogut carregar l'organització" />;
  if (!estat) {
    return (
      <div className="flex items-center gap-8 text-[13px] text-text-secondary py-24" role="status">
        <Loader2 size={14} className="animate-spin" /> Carregant l&apos;organització…
      </div>
    );
  }
  if (!estat.vinculat) return <SenseVincle estat={estat} urlVincle={urlVincle} onCanvi={carrega} />;
  return (
    <Suspense fallback={null}>
      <EspaiVinculat estat={estat} vinculat={estat.vinculat} slug={slug} apiBase={apiBase} basePath={basePath} clioUser={clioUser} urlVincle={urlVincle} onCanvi={carrega} />
    </Suspense>
  );
}

// ─── Sense vincle: selector del municipi oficial ──────────────────────────────

function SenseVincle({ estat, urlVincle, onCanvi }: { estat: AtlesVincleEstat; urlVincle: string; onCanvi: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<AtlesMunicipiOpcio[] | null>(null);
  const [cercant, setCercant] = useState(false);
  const [desant, setDesant] = useState<string | null>(null);
  const [errorVincle, setErrorVincle] = useState<string | null>(null);

  useEffect(() => {
    if (!estat.vincleLliure) return;
    const t = q.trim();
    if (t.length < 2) {
      setResultats(null);
      return;
    }
    setCercant(true);
    const h = setTimeout(async () => {
      try {
        const r = await atlesFetch<AtlesVincleEstat>(`${urlVincle}?q=${encodeURIComponent(t)}`);
        setResultats(r.resultats ?? []);
      } catch {
        setResultats([]);
      } finally {
        setCercant(false);
      }
    }, 250);
    return () => clearTimeout(h);
  }, [q, urlVincle, estat.vincleLliure]);

  const vincula = async (m: AtlesMunicipiOpcio) => {
    setDesant(m.ine);
    setErrorVincle(null);
    try {
      await atlesFetch(urlVincle, { method: "PUT", json: { ine: m.ine } });
      toast.success(`Espai vinculat amb ${m.nom}`);
      onCanvi();
    } catch (e) {
      // El missatge del servidor (403: qui pot vincular-lo; 409: municipi ja vinculat) es
      // queda a la vista, no només en un avís efímer
      setErrorVincle(missatgeError(e, "No s'ha pogut vincular l'espai. Torna-ho a provar."));
      if (esSensePermis(e)) onCanvi();
    } finally {
      setDesant(null);
    }
  };

  if (!estat.potVincular) {
    return (
      <div className="max-w-[720px]">
        <Avis to="neutre" icona={Network} titol="Aquest espai encara no està vinculat a l'Atles">
          {estat.permisVincle ? (
            <>
              El nom de l&apos;espai no correspon sense ambigüitat a cap municipi oficial, i només un administrador de Clio o de l&apos;Atles pot triar-lo. Demana-li que
              el vinculi; després, aquí podreu treballar l&apos;organització del partit al municipi.
            </>
          ) : (
            <>
              Quan un administrador el vinculi amb el municipi oficial, aquí podreu treballar l&apos;organització del partit al municipi: comitè, junta, candidatura,
              regidors, objectius i activitat.
            </>
          )}
        </Avis>
      </div>
    );
  }

  const lliure = estat.vincleLliure;
  const llista = (lliure ? resultats : null) ?? estat.propostes;
  return (
    <section className="max-w-[720px] space-y-16" aria-labelledby="vincle-titol">
      <div className="space-y-4">
        <h2 id="vincle-titol" className="text-[17px] font-bold text-text-primary">
          Vincula l&apos;espai amb el municipi de l&apos;Atles
        </h2>
        <p className="text-[13px] text-text-secondary leading-relaxed">
          {lliure ? "Tria el municipi oficial d'aquest espai." : "Confirma el municipi oficial d'aquest espai."} Un cop vinculat, els membres amb permís podran treballar des d&apos;aquí l&apos;organització del partit al municipi
          (implantació, comitè executiu local i junta, candidatura, regidors, objectius, activitat i alertes), només per a aquest municipi. Cada municipi només es pot
          vincular a un espai.
        </p>
      </div>
      {!lliure && (
        <p className="text-[12px] text-text-secondary leading-relaxed">
          Només pots vincular-lo amb el municipi que correspon al nom de l&apos;espai. Per triar-ne un altre o canviar-lo més endavant, cal un administrador de Clio o
          de l&apos;Atles.
        </p>
      )}
      {errorVincle && (
        <div role="alert">
          <Avis to="error" titol="No s'ha pogut vincular l'espai">
            {errorVincle}
          </Avis>
        </div>
      )}
      {lliure && (
      <label className="relative block">
        <span className="sr-only">Cerca el municipi pel nom o el codi INE</span>
        <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca el municipi pel nom o el codi INE…"
          className="w-full min-h-[40px] pl-32 pr-12 rounded-small border border-border bg-surface text-[14px] text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/30"
          autoComplete="off"
        />
        {cercant && <Loader2 size={14} className="absolute right-10 top-1/2 -translate-y-1/2 animate-spin text-text-tertiary" aria-hidden="true" />}
      </label>
      )}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-tertiary mb-6">{resultats ? "Resultats" : "Proposta a partir del nom de l'espai"}</p>
        {llista.length === 0 ? (
          <p className="text-[13px] text-text-secondary">{resultats ? "Cap municipi coincideix amb la cerca." : "Cerca el municipi per vincular-lo."}</p>
        ) : (
          <ul className="rounded-card border border-border bg-surface divide-y divide-border shadow-card overflow-hidden">
            {llista.map((m) => (
              <li key={m.ine} className="flex items-center gap-12 px-12 py-10">
                <MapPinned size={15} className="text-text-tertiary shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-text-primary truncate">{m.nom}</p>
                  <p className="text-[12px] text-text-secondary">
                    <span className="font-mono text-text-tertiary mr-6">{m.ine}</span>
                    {m.comarca}
                    {m.poblacio ? ` · ${m.poblacio.toLocaleString("ca")} hab.` : ""}
                  </p>
                </div>
                {m.ocupat ? (
                  <span className="text-[12px] text-text-tertiary">Ja vinculat a un altre espai</span>
                ) : (
                  <button type="button" className={BOTO_PRIMARI} disabled={desant !== null} onClick={() => vincula(m)}>
                    {desant === m.ine ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} aria-hidden="true" />}
                    Vincula
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// ─── Vinculat: fitxa de l'Atles dins de l'espai ───────────────────────────────

function EspaiVinculat({
  estat,
  vinculat,
  slug,
  apiBase,
  basePath,
  clioUser,
  urlVincle,
  onCanvi,
}: {
  estat: AtlesVincleEstat;
  vinculat: NonNullable<AtlesVincleEstat["vinculat"]>;
  slug: string;
  apiBase: string;
  basePath: string;
  clioUser: boolean;
  urlVincle: string;
  onCanvi: () => void;
}) {
  // Memòria pròpia: les dades de l'Atles vistes des de l'espai (abast del municipi) no
  // es barregen amb les de l'Atles global
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const [llest, setLlest] = useState(false);
  const [confirmaDesvincle, setConfirmaDesvincle] = useState(false);
  const contenidor = useRef<HTMLDivElement>(null);

  const demanat = sp.get("ambit");
  const ambitId = demanat && ambitDinsEspai(demanat, vinculat.ine) ? demanat : vinculat.ambitId;

  // Abans de pintar la fitxa: redirecció de l'API cap a la de l'espai
  useLayoutEffect(() => {
    const desfes = instalaRedireccio(apiBase);
    setLlest(true);
    return desfes;
  }, [apiBase]);

  const opcionsEnllac = useMemo(() => ({ municipiIne: vinculat.ine, atlesGlobal: estat.atlesGlobal, clioUser }), [vinculat.ine, estat.atlesGlobal, clioUser]);

  const onClickCapture = useCallback(
    (e: React.MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || !contenidor.current?.contains(a)) return;
      const d = destiEnllacAtles(a.getAttribute("href") ?? "", opcionsEnllac);
      if (!d || d.tipus === "global") return;
      e.preventDefault();
      if (d.tipus === "bloca") {
        toast.toast("Aquest enllaç porta fora de l'espai municipal.", "info");
        return;
      }
      const q = new URLSearchParams();
      if (d.ambit !== vinculat.ambitId) q.set("ambit", d.ambit);
      if (d.pestanya) q.set("pestanya", d.pestanya);
      const s = q.toString();
      router.push(`${basePath}/atles${s ? `?${s}` : ""}`, { scroll: true });
    },
    [opcionsEnllac, router, basePath, toast, vinculat.ambitId]
  );

  const desvincula = async () => {
    try {
      await atlesFetch(urlVincle, { method: "DELETE" });
      toast.success("Espai desvinculat de l'Atles");
      setConfirmaDesvincle(false);
      onCanvi();
    } catch (e) {
      toast.error(missatgeError(e));
    }
  };

  const subambit = ambitId !== vinculat.ambitId;
  return (
    <div className="space-y-16">
      <div className="flex flex-col gap-10 sm:flex-row sm:items-center sm:justify-between rounded-card border border-border bg-surface px-14 py-10 shadow-card">
        <div className="min-w-0 flex items-center gap-8 text-[13px]">
          <Network size={15} className="text-brand shrink-0" aria-hidden="true" />
          <span className="text-text-secondary">Vinculat a l&apos;Atles:</span>
          {subambit ? (
            <Link href={`${basePath}/atles`} className="font-semibold text-brand hover:underline">
              {vinculat.nom}
            </Link>
          ) : (
            <span className="font-semibold text-text-primary">{vinculat.nom}</span>
          )}
          {subambit && (
            <>
              <ChevronRight size={12} className="text-text-tertiary" aria-hidden="true" />
              <span className="text-text-secondary truncate">{ambitId.includes("-B") ? "Barri" : "Districte"}</span>
            </>
          )}
          <span className="hidden md:inline text-text-tertiary">
            · {vinculat.comarca} · {estat.potEditar ? "pots editar-ho" : "només lectura"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-8">
          {estat.atlesGlobal && (
            <Link href={`/atles/ambit/${encodeURIComponent(ambitId)}`} className={BOTO_SECUNDARI}>
              <ExternalLink size={13} aria-hidden="true" /> Obre a l&apos;Atles
            </Link>
          )}
          {estat.potDesvincular && (
            <button type="button" className={BOTO_SECUNDARI} onClick={() => setConfirmaDesvincle(true)}>
              <Link2Off size={13} aria-hidden="true" /> Desvincula
            </button>
          )}
        </div>
      </div>

      {/* La fitxa de l'Atles, amb l'API de l'espai. El camí de navegació i els botons
          globals (mapa, enllaç a aquest mateix espai) no tenen sentit aquí. */}
      <div ref={contenidor} data-espai-atles={slug} onClickCapture={onClickCapture}>
        <style>{`
          [data-espai-atles] nav[aria-label="Camí de navegació"] { display: none; }
          [data-espai-atles] header a[href^="/atles?"] { display: none; }
          [data-espai-atles] header a[href^="/municipi/"] { display: none; }
        `}</style>
        <QueryClientProvider client={qc}>{llest && <FitxaAmbit key={ambitId} id={ambitId} />}</QueryClientProvider>
      </div>

      <Confirmacio
        obert={confirmaDesvincle}
        titol="Desvincular l'espai de l'Atles?"
        text={`L'espai deixarà de mostrar l'organització de ${vinculat.nom}. No s'esborra cap dada de l'Atles. ${
          estat.vincleLliure
            ? "Es pot tornar a vincular quan vulguis."
            : estat.potRevincular
              ? "Només el podràs tornar a vincular amb el municipi que correspon al nom de l'espai; per triar-ne un altre caldrà un administrador de Clio o de l'Atles."
              : "No el podràs tornar a vincular tu: caldrà un administrador de Clio o de l'Atles."
        }`}
        textBoto="Desvincula"
        perillos
        onConfirma={desvincula}
        onTanca={() => setConfirmaDesvincle(false)}
      />
    </div>
  );
}
