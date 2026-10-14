"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, AlertTriangle, ArrowLeft, CheckCircle2, Maximize, RotateCw, ScanLine, ShieldCheck, ZoomIn, ZoomOut } from "lucide-react";
import { DIAD_RUTES, type ActaDetall, type ValidarActaResposta } from "@/lib/diad-contracte";
import { validaAritmetica } from "@/lib/diad-core";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { DiaDApiError, diadFetch, missatgeError } from "../api";
import { claus, useDiaD, useEleccio } from "../DiaDContext";
import { E, TO_ACTA } from "../etiquetes";
import { fmtDataHora, fmtNum, fmtPct, plural } from "../format";
import { Avis, BotoIcona, ConfirmDialeg, EsqueletLlista, EstatError, Etiqueta, Panell, Segmentat, SensePermis, StatusPill } from "../ui";
import {
  CAMPS_GENERALS,
  ETIQUETA_CAMP,
  LLINDAR_CONFIANCA,
  aValorsActa,
  campsBuits,
  campsInvalids,
  canvis,
  clauCand,
  confiancaCamp,
  cosValidacio,
  valorInterventor,
  valorsInicials,
  type Formulari,
} from "./valors";

type Decisio = "VALIDA" | "DISCREPANCIA" | "REBUTJA";

export function RevisorActa({ actaId }: { actaId: string }) {
  const { eleccioId, can } = useDiaD();
  const q = useQuery({ queryKey: claus(eleccioId).acta(actaId), queryFn: () => diadFetch<ActaDetall>(DIAD_RUTES.acta(eleccioId, actaId)), enabled: can("diad.actes") });
  if (!can("diad.actes")) return <SensePermis text="Cal el permís «Actes i recomptes»." />;
  return (
    <div className="space-y-12">
      <Link href={`/dia-d/${eleccioId}/actes`} className="inline-flex items-center gap-6 text-[13px] font-medium text-brand hover:underline">
        <ArrowLeft size={14} aria-hidden="true" /> Totes les actes
      </Link>
      {q.isLoading ? (
        <EsqueletLlista files={5} alcada="h-[72px]" etiqueta="Carregant l'acta…" />
      ) : q.isError || !q.data ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Revisor key={`${q.data.id}-${q.data.updatedAt}`} a={q.data} />
      )}
    </div>
  );
}

function Revisor({ a }: { a: ActaDetall }) {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const qe = useEleccio();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const edita = can("diad.actes", "EDIT");
  const cands = a.candidatures;
  const inicial = useMemo(() => valorsInicials(a, cands), [a, cands]);
  const [f, setF] = useState<Formulari>(inicial.form);
  const [pestanya, setPestanya] = useState<"foto" | "dades">("dades");
  const [decisio, setDecisio] = useState<Decisio | null>(null);

  const valors = aValorsActa(f, cands);
  const validacio = useMemo(
    () => validaAritmetica(valors, { tipus: qe.data?.tipus, candidatures: cands.map((c) => ({ id: c.id, sigles: c.sigles, nom: c.nom, sinonims: c.sinonims })), electorsOficial: a.mesa.electors }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(f), qe.data?.tipus, cands, a.mesa.electors]
  );
  const invalids = campsInvalids(f);
  const buits = campsBuits(f, cands);
  const canviats = canvis(f, inicial.form);
  const correccio = inicial.origen === "VALIDADA";
  const errorsPerCamp = new Map<string, string[]>();
  for (const p of [...validacio.errors, ...validacio.avisos]) {
    const k = p.candidaturaId ? clauCand(p.candidaturaId) : p.camp;
    if (k) errorsPerCamp.set(k, [...(errorsPerCamp.get(k) ?? []), p.missatge]);
  }
  const validat = a.estat === "VALIDADA";
  const tancada = validat || a.estat === "REBUTJADA";

  const m = useMutation({
    mutationFn: (v: { decisio: Decisio; motiu?: string }) =>
      diadFetch<ValidarActaResposta>(DIAD_RUTES.actaValidar(eleccioId, a.id), { method: "POST", json: { valors: cosValidacio(f, cands), decisio: v.decisio, motiu: v.motiu || undefined } }),
    onSuccess: (r, v) => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      if (v.decisio === "VALIDA") success(r.pendentSegonaValidacio ? "Validació registrada: cal una segona persona perquè hi ha discrepàncies" : "Acta validada");
      else success(v.decisio === "REBUTJA" ? "Acta rebutjada" : "Discrepància registrada: s'ha obert una incidència");
      setDecisio(null);
    },
    onError: (err) => {
      error(err instanceof DiaDApiError && err.code === "SEGONA_VALIDACIO" ? "Ja l'has validada tu: cal que la validi una altra persona." : missatgeError(err));
    },
  });
  const repro = useMutation({
    mutationFn: () => diadFetch(DIAD_RUTES.actaReprocessar(eleccioId, a.id), { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success("S'ha tornat a encuar la lectura automàtica");
    },
    onError: (err) => error(missatgeError(err)),
  });

  const potEnviar = edita && !tancada && buits.length === 0 && invalids.length === 0;
  const calMotiuValida = correccio ? canviats.length > 0 : canviats.length > 0 && inicial.origen !== "BUIT";

  return (
    <div className="space-y-14">
      <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-[18px] font-bold text-text-primary tabular-nums">Acta · Mesa {a.mesaCodi}</h2>
          <p className="text-[13px] text-text-secondary">
            {nomMunicipi(a.municipiIne)}
            {a.colegiNom ? ` · ${a.colegiNom}` : ""} · {fmtNum(a.mesa.electors)} electors · rebuda {fmtDataHora(a.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <StatusPill to={TO_ACTA[a.estat]}>{E.estatActa[a.estat]}</StatusPill>
          {a.requereixDobleValidacio && !validat && (
            <StatusPill to="avis" icona={ShieldCheck}>
              Doble validació · {a.validacionsDetall.length} de 2
            </StatusPill>
          )}
          {a.iaModel && <span className="text-[11px] text-text-secondary">Lectura: {a.iaModel}</span>}
        </div>
      </div>

      {a.iaError && (
        <Avis
          to="avis"
          accio={
            edita && !validat && a.fitxers > 0 ? (
              <Button size="sm" variant="secondary" onClick={() => repro.mutate()} loading={repro.isPending}>
                <ScanLine size={13} aria-hidden="true" /> Torna-la a llegir
              </Button>
            ) : undefined
          }
        >
          No s&apos;ha pogut llegir l&apos;acta automàticament ({a.iaError}). Introdueix les xifres a mà a partir de la foto.
        </Avis>
      )}
      {(a.estat === "PENDENT_IA" || a.estat === "PROCESSANT_IA") && (
        <Avis to="curs" role="status">
          {a.estat === "PROCESSANT_IA" ? "S'estan llegint les xifres de l'acta…" : "L'acta és a la cua de lectura automàtica."} Pots revisar-la igualment a mà.
        </Avis>
      )}
      {correccio && (
        <Avis to="neutre" icona={ShieldCheck}>
          Aquesta acta ja està validada. Qualsevol correcció exigeix indicar-ne el motiu i queda registrada amb els valors d&apos;abans i de després.
        </Avis>
      )}

      <div className="lg:hidden">
        <Segmentat<"foto" | "dades">
          etiqueta="Vista"
          valor={pestanya}
          onChange={setPestanya}
          opcions={[
            { valor: "foto", text: `Foto (${a.fitxersDetall.length})` },
            { valor: "dades", text: "Dades" },
          ]}
        />
      </div>

      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <div className={`${pestanya === "foto" ? "" : "hidden"} min-w-0 lg:block lg:sticky lg:top-[64px]`}>
          <VisorFoto a={a} />
        </div>
        <div className={`${pestanya === "dades" ? "" : "hidden"} min-w-0 lg:block space-y-14`}>
          <Panell
            titol="Xifres de l'acta"
            sub={
              inicial.origen === "IA"
                ? "Proposta de la lectura automàtica: revisa cada camp amb la foto. Els ressaltats en ambre tenen baixa confiança."
                : inicial.origen === "INTERVENTOR"
                  ? "Xifres enviades per l'interventor des del mòbil."
                  : inicial.origen === "VALIDADA"
                    ? "Xifres validades."
                    : "Introdueix les xifres a partir de la foto."
            }
          >
            <ResumValidacio validacio={validacio} buits={buits.length} invalids={invalids.length} />
            <fieldset className="mt-14" disabled={!edita || tancada && !correccio}>
              <legend className="sr-only">Dades generals</legend>
              <Etiqueta>Dades de la mesa</Etiqueta>
              <div className="mt-6 divide-y divide-border">
                {CAMPS_GENERALS.map((k) => (
                  <CampNumeric key={k} clau={k} etiqueta={ETIQUETA_CAMP[k]} a={a} f={f} setF={setF} problemes={errorsPerCamp.get(k)} invalid={invalids.includes(k)} obligatori={["votants", "nuls", "blanc"].includes(k)} canviat={canviats.includes(k)} />
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-14" disabled={!edita || tancada && !correccio}>
              <legend className="sr-only">Vots per candidatura</legend>
              <Etiqueta>Vots per candidatura</Etiqueta>
              {cands.length === 0 ? (
                <p className="mt-6 text-[12px] text-amber-800">No hi ha candidatures configurades per a aquesta mesa.</p>
              ) : (
                <div className="mt-6 divide-y divide-border">
                  {cands.map((c) => (
                    <CampNumeric
                      key={c.id}
                      clau={clauCand(c.id)}
                      etiqueta={c.sigles}
                      sub={c.nom}
                      color={c.color}
                      a={a}
                      f={f}
                      setF={setF}
                      problemes={errorsPerCamp.get(clauCand(c.id))}
                      invalid={invalids.includes(clauCand(c.id))}
                      obligatori
                      canviat={canviats.includes(clauCand(c.id))}
                    />
                  ))}
                </div>
              )}
              <p className="mt-8 text-[12px] text-text-secondary tabular-nums">
                Suma de candidatures: <strong className="text-text-primary">{fmtNum(validacio.suma.candidatures)}</strong> · vàlids: <strong className="text-text-primary">{fmtNum(validacio.suma.valids)}</strong> · total: <strong className="text-text-primary">{fmtNum(validacio.suma.total)}</strong>
                {validacio.participacio !== null && ` · participació ${fmtPct(validacio.participacio * 100)}`}
              </p>
            </fieldset>
          </Panell>

          <Comparacions a={a} />

          {edita && (!tancada || correccio) && (
            <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] z-10 -mx-16 px-16 py-10 bg-background/95 border-t border-border lg:static lg:mx-0 lg:px-0 lg:bg-transparent lg:border-0 space-y-8">
              {canviats.length > 0 && <p className="text-[12px] text-text-secondary">{plural(canviats.length, "camp modificat", "camps modificats")} respecte de {inicial.origen === "IA" ? "la lectura automàtica" : inicial.origen === "VALIDADA" ? "l'acta validada" : "l'original"}.</p>}
              <div className="grid grid-cols-2 gap-8 sm:flex sm:flex-wrap sm:justify-end">
                {!correccio && (
                  <Button variant="danger" onClick={() => setDecisio("REBUTJA")} disabled={m.isPending}>
                    Rebutja
                  </Button>
                )}
                <Button variant="secondary" className={correccio ? "col-span-2" : ""} onClick={() => setDecisio("DISCREPANCIA")} disabled={!potEnviar && !correccio}>
                  <AlertTriangle size={14} aria-hidden="true" /> <span className="sm:hidden">Discrepància</span>
                  <span className="hidden sm:inline">Marca discrepància</span>
                </Button>
                <Button className="col-span-2 order-first sm:order-none" onClick={() => setDecisio("VALIDA")} disabled={!(potEnviar || (correccio && buits.length === 0 && invalids.length === 0))}>
                  <CheckCircle2 size={14} aria-hidden="true" /> {correccio ? "Corregeix i valida" : canviats.length ? "Corregeix i valida" : "Valida l'acta"}
                </Button>
              </div>
              {buits.length > 0 && <p className="text-[12px] text-amber-800 text-right">Omple tots els camps obligatoris per poder validar ({buits.length} buits).</p>}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialeg
        obert={decisio === "VALIDA"}
        onTanca={() => setDecisio(null)}
        titol={correccio ? "Corregir l'acta validada?" : "Validar l'acta?"}
        text={
          validacio.errors.length > 0
            ? `L'acta no quadra (${plural(validacio.errors.length, "error", "errors")}). Si l'acta en paper diu això, valida-la tal com és: quedarà marcada amb discrepàncies i caldrà una segona validació.`
            : a.requereixDobleValidacio
              ? "Aquesta acta requereix una segona validació independent."
              : "Les xifres quadren. Confirmes que coincideixen amb la foto de l'acta?"
        }
        textConfirma={correccio || canviats.length ? "Corregeix i valida" : "Valida"}
        motiu={calMotiuValida ? { etiqueta: "Motiu de la correcció", obligatori: true, placeholder: "Ex.: la IA ha llegit 47 on la foto diu 41" } : undefined}
        ocupat={m.isPending}
        onConfirma={(motiu) => m.mutate({ decisio: "VALIDA", motiu })}
      />
      <ConfirmDialeg
        obert={decisio === "DISCREPANCIA"}
        onTanca={() => setDecisio(null)}
        titol="Marcar discrepància?"
        text="Es registrarà una incidència de discrepància a la mesa perquè la coordinació i el jurídic la segueixin."
        textConfirma="Marca discrepància"
        motiu={{ etiqueta: "Quina discrepància hi ha?", obligatori: true }}
        ocupat={m.isPending}
        onConfirma={(motiu) => m.mutate({ decisio: "DISCREPANCIA", motiu })}
      />
      <ConfirmDialeg
        obert={decisio === "REBUTJA"}
        onTanca={() => setDecisio(null)}
        titol="Rebutjar l'acta?"
        text="Fes-ho si la foto és il·legible o correspon a una altra mesa. Demana una foto nova a l'interventor."
        textConfirma="Rebutja"
        perill
        motiu={{ etiqueta: "Motiu", obligatori: true, placeholder: "Foto il·legible, acta d'una altra mesa…" }}
        ocupat={m.isPending}
        onConfirma={(motiu) => m.mutate({ decisio: "REBUTJA", motiu })}
      />
    </div>
  );
}

function ResumValidacio({ validacio, buits, invalids }: { validacio: ReturnType<typeof validaAritmetica>; buits: number; invalids: number }) {
  const n = validacio.errors.length;
  return (
    <div aria-live="polite" className="space-y-6">
      {n === 0 && buits === 0 && invalids === 0 ? (
        <p className="flex items-center gap-6 rounded-small border border-emerald-200 bg-emerald-50 px-10 py-8 text-[13px] font-semibold text-emerald-800">
          <CheckCircle2 size={15} aria-hidden="true" /> Les xifres quadren
          {validacio.avisos.length ? ` · ${plural(validacio.avisos.length, "avís", "avisos")} per revisar` : ""}
        </p>
      ) : (
        <p className="flex items-center gap-6 rounded-small border border-red-200 bg-red-50 px-10 py-8 text-[13px] font-semibold text-red-700">
          <AlertOctagon size={15} aria-hidden="true" />
          {[n ? plural(n, "comprovació falla", "comprovacions fallen") : null, buits ? plural(buits, "camp buit", "camps buits") : null, invalids ? plural(invalids, "valor no vàlid", "valors no vàlids") : null].filter(Boolean).join(" · ")}
        </p>
      )}
      {(validacio.errors.length > 0 || validacio.avisos.length > 0) && (
        <ul className="space-y-2 text-[12px]">
          {validacio.errors.map((p) => (
            <li key={`e-${p.id}-${p.candidaturaId ?? ""}`} className="text-red-700">
              <span className="font-mono text-[11px]">{p.id}</span> {p.missatge}
            </li>
          ))}
          {validacio.avisos.map((p) => (
            <li key={`a-${p.id}-${p.candidaturaId ?? ""}`} className="text-amber-800">
              <span className="font-mono text-[11px]">{p.id}</span> {p.missatge}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CampNumeric({
  clau,
  etiqueta,
  sub,
  color,
  a,
  f,
  setF,
  problemes,
  invalid,
  obligatori,
  canviat,
}: {
  clau: string;
  etiqueta: string;
  sub?: string;
  color?: string | null;
  a: ActaDetall;
  f: Formulari;
  setF: React.Dispatch<React.SetStateAction<Formulari>>;
  problemes?: string[];
  invalid: boolean;
  obligatori?: boolean;
  canviat: boolean;
}) {
  const id = `camp-${clau.replace(":", "-")}`;
  const conf = confiancaCamp(a, clau);
  const baixa = conf !== null && conf < LLINDAR_CONFIANCA;
  const vi = valorInterventor(a, clau);
  const actual = (f[clau] ?? "").trim();
  const difInterventor = vi !== null && actual !== "" && String(vi) !== actual.replace(/\./g, "");
  const error = invalid || (problemes?.length ?? 0) > 0;
  const descId = `${id}-desc`;
  return (
    <div className="py-8 grid grid-cols-[1fr_120px] gap-x-12 items-center">
      <div className="min-w-0">
        <label htmlFor={id} className="flex items-center gap-6 text-[13px] font-medium text-text-primary">
          {color && <span className="w-[10px] h-[10px] rounded-pill shrink-0" style={{ backgroundColor: color }} aria-hidden="true" />}
          {etiqueta}
          {obligatori && <span className="sr-only">(obligatori)</span>}
          {baixa && (
            <StatusPill to="avis" petita senseIcona title={`Confiança de la lectura: ${Math.round((conf ?? 0) * 100)} %`}>
              Revisa&apos;l
            </StatusPill>
          )}
          {canviat && (
            <StatusPill to="marca" petita senseIcona>
              Modificat
            </StatusPill>
          )}
        </label>
        {sub && <p className="text-[11px] text-text-secondary truncate">{sub}</p>}
        <div id={descId}>
          {difInterventor && <p className="text-[11px] text-amber-800">L&apos;interventor va enviar {fmtNum(vi)}</p>}
          {invalid && (
            <p role="alert" className="text-[11px] font-medium text-red-700">
              Ha de ser un nombre enter
            </p>
          )}
          {problemes?.map((p) => (
            <p key={p} className="text-[11px] font-medium text-red-700">
              {p}
            </p>
          ))}
        </div>
      </div>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="next"
        aria-invalid={error ? true : undefined}
        aria-describedby={descId}
        value={f[clau] ?? ""}
        onChange={(e) => setF((x) => ({ ...x, [clau]: e.target.value.replace(/[^\d.]/g, "") }))}
        placeholder="—"
        className={`h-[40px] w-full px-10 rounded-small border-2 text-right text-[16px] font-bold tabular-nums outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-background ${
          error ? "border-red-400 bg-red-50 text-red-700" : baixa ? "border-amber-400 bg-amber-50 text-text-primary" : "border-border bg-surface text-text-primary focus:border-brand"
        }`}
      />
    </div>
  );
}

function VisorFoto({ a }: { a: ActaDetall }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [errorImg, setErrorImg] = useState(false);
  const [carregada, setCarregada] = useState(false);
  const [intent, setIntent] = useState(0);
  const fitxer = a.fitxersDetall[i];
  useEffect(() => {
    setErrorImg(false);
    setCarregada(false);
  }, [i, intent]);
  if (!a.fitxersDetall.length) {
    return (
      <Panell titol="Foto de l'acta">
        <p className="text-[13px] text-text-secondary">Aquesta acta no té fotos. Les xifres provenen del recompte de l&apos;interventor.</p>
      </Panell>
    );
  }
  return (
    <Panell
      titol={`Foto ${i + 1} de ${a.fitxersDetall.length}`}
      sub={fitxer?.capturatAt ? `Capturada ${fmtDataHora(fitxer.capturatAt)}` : undefined}
      accions={
        <>
          <BotoIcona etiqueta="Allunya" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>
            <ZoomOut size={14} aria-hidden="true" />
          </BotoIcona>
          <span className="text-[12px] tabular-nums w-[40px] text-center" aria-live="polite">
            {Math.round(zoom * 100)} %
          </span>
          <BotoIcona etiqueta="Apropa" onClick={() => setZoom((z) => Math.min(4, z + 0.25))}>
            <ZoomIn size={14} aria-hidden="true" />
          </BotoIcona>
          <BotoIcona etiqueta="Gira" onClick={() => setRot((r) => (r + 90) % 360)}>
            <RotateCw size={14} aria-hidden="true" />
          </BotoIcona>
          <BotoIcona etiqueta="Ajusta a la mida" onClick={() => (setZoom(1), setRot(0))}>
            <Maximize size={14} aria-hidden="true" />
          </BotoIcona>
        </>
      }
      padding="p-0"
    >
      <div className="relative max-h-[60vh] lg:max-h-[calc(100dvh-220px)] overflow-auto bg-background" tabIndex={0} aria-label="Foto de l'acta (desplaça't per moure-la)">
        {errorImg ? (
          <div role="alert" className="p-16 text-[13px] text-red-700 flex flex-wrap items-center gap-8">
            <span>No s&apos;ha pogut carregar la foto. Comprova el permís o torna-ho a provar.</span>
            <button type="button" onClick={() => setIntent((n) => n + 1)} className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:border-text-tertiary">
              <RotateCw size={12} aria-hidden="true" /> Torna-ho a provar
            </button>
          </div>
        ) : (
          <>
          {!carregada && (
            <div aria-busy="true" className="flex min-h-[280px] flex-col items-center justify-center gap-8 text-[12px] text-text-secondary">
              <div className="h-[200px] w-[70%] max-w-[360px] animate-pulse motion-reduce:animate-none rounded-small bg-border" aria-hidden="true" />
              <span role="status">Carregant la foto…</span>
            </div>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={`${fitxer.id}-${intent}`}
            src={intent ? `${fitxer.url}${fitxer.url.includes("?") ? "&" : "?"}r=${intent}` : fitxer.url}
            alt={`Acta de la mesa ${a.mesaCodi}, foto ${i + 1}`}
            onLoad={() => setCarregada(true)}
            onError={() => setErrorImg(true)}
            className="origin-top-left max-w-none select-none transition-transform motion-reduce:transition-none"
            style={{ width: `${zoom * 100}%`, transform: `rotate(${rot}deg)`, transformOrigin: "center center" }}
            draggable={false}
            hidden={!carregada}
          />
          </>
        )}
      </div>
      {a.fitxersDetall.length > 1 && (
        <ul className="flex gap-6 p-8 border-t border-border overflow-x-auto">
          {a.fitxersDetall.map((fx, n) => (
            <li key={fx.id}>
              <button type="button" onClick={() => setI(n)} aria-pressed={n === i} className={`h-[32px] px-10 rounded-small border text-[12px] ${n === i ? "border-brand bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary"}`}>
                {fx.tipusDocument ? `${n + 1} · ${fx.tipusDocument.toLowerCase()}` : `Foto ${n + 1}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {fitxer && <p className="px-12 py-6 border-t border-border text-[11px] text-text-secondary font-mono break-all">SHA-256 {fitxer.sha256}</p>}
    </Panell>
  );
}

function Comparacions({ a }: { a: ActaDetall }) {
  const d = a.discrepancies;
  return (
    <Panell titol="Comparació amb altres fonts">
      {!d || d.comparacions.length === 0 ? (
        <p className="text-[12px] text-text-secondary">
          {a.recomptes.length > 0
            ? "La comparació automàtica es fa quan l'acta té xifres llegides o validades. Mentrestant, aquí tens les xifres de cada font:"
            : "Encara no hi ha altres fonts per comparar (recompte de l'interventor o resultats provisionals)."}
        </p>
      ) : (
        <ul className="space-y-8">
          {d.comparacions.map((c) => (
            <li key={c.font} className="text-[13px]">
              <p className="flex items-center gap-6 font-semibold text-text-primary">
                {c.coincideix ? <CheckCircle2 size={14} className="text-emerald-600" aria-hidden="true" /> : <AlertTriangle size={14} className="text-amber-600" aria-hidden="true" />}
                {E.fontRecompte[c.font]}: {c.coincideix ? "coincideix" : "no coincideix"}
              </p>
              {c.problemes.map((p) => (
                <p key={`${p.id}-${p.candidaturaId ?? ""}`} className="ml-20 text-[12px] text-amber-800">
                  {p.missatge}
                </p>
              ))}
              {c.transposicions.map((t, i) => (
                <p key={i} className="ml-20 text-[12px] text-amber-800">
                  Possible transposició de xifres entre {t.a} i {t.b}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {a.recomptes.length > 0 && (
        <div className="mt-12 overflow-x-auto">
          <table className="w-full text-[12px]">
            <caption className="sr-only">Recomptes de la mesa per font</caption>
            <thead>
              <tr className="text-left text-text-secondary">
                <th scope="col" className="py-4 font-semibold">Font</th>
                <th scope="col" className="py-4 pl-8 font-semibold text-right">Votants</th>
                <th scope="col" className="py-4 pl-8 font-semibold text-right">Nuls</th>
                <th scope="col" className="py-4 pl-8 font-semibold text-right">Blancs</th>
                {a.candidatures.slice(0, 6).map((c) => (
                  <th key={c.id} scope="col" className="py-4 font-semibold text-right">
                    {c.sigles}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {a.recomptes.map((r) => (
                <tr key={r.id} className="border-t border-border tabular-nums">
                  <th scope="row" className="py-4 text-left font-medium">{E.fontRecompte[r.font]}</th>
                  <td className="py-4 pl-8 text-right">{fmtNum(r.votants)}</td>
                  <td className="py-4 pl-8 text-right">{fmtNum(r.nuls)}</td>
                  <td className="py-4 pl-8 text-right">{fmtNum(r.blanc)}</td>
                  {a.candidatures.slice(0, 6).map((c) => (
                    <td key={c.id} className="py-4 pl-8 text-right">
                      {fmtNum(r.linies.find((l) => l.candidaturaId === c.id)?.vots ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {a.validacionsDetall.length > 0 && (
        <p className="mt-10 text-[12px] text-text-secondary">
          Validacions: {a.validacionsDetall.map((v) => fmtDataHora(v.at)).join(", ")}
        </p>
      )}
    </Panell>
  );
}
