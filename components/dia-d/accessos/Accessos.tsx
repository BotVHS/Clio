"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban, CheckCircle2, Copy, KeyRound, Link2, MessageCircle, Search, ShieldAlert } from "lucide-react";
import { DIAD_RUTES, type Acces, type AccessosGenerats, type AccessosResposta, type AccessosRevocatsResposta, type EstatAcces, type Pagina, type PersonaMinima } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, ETIQUETA_ACCES, TO_ACCES } from "../etiquetes";
import { fmtDataHora, fmtNum, plural, tempsRelatiu } from "../format";
import { Avis, Camp, CapcaleraPagina, ConfirmDialeg, Dialeg, EsqueletLlista, EstatBuit, EstatError, Interruptor, Segmentat, SensePermis, StatusPill, classeControl, useAra, useCopia } from "../ui";

type Filtre = "tots" | "sense" | "ACTIU" | "inactius" | "BLOQUEJAT";

export function Accessos() {
  const { eleccioId, can } = useDiaD();
  const permis = can("diad.accessos", "EDIT");
  const qc = useQueryClient();
  const { success, error } = useToast();
  const ara = useAra(60_000);
  const qa = useQuery({ queryKey: claus(eleccioId).accessos, queryFn: () => diadFetch<AccessosResposta>(DIAD_RUTES.accessos(eleccioId)), enabled: permis });
  const qp = useInfiniteQuery({
    queryKey: claus(eleccioId).persones({ accessos: true }),
    queryFn: ({ pageParam }) => diadFetch<Pagina<PersonaMinima>>(ambParams(DIAD_RUTES.persones(eleccioId), { limit: 500, cursor: pageParam })),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.seguent,
    enabled: permis && can("diad.persones"),
  });
  const [filtre, setFiltre] = useState<Filtre>("tots");
  const [text, setText] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [genera, setGenera] = useState(false);
  const [revoca, setRevoca] = useState(false);
  const [resultat, setResultat] = useState<AccessosGenerats | null>(null);

  const darrerPerPersona = useMemo(() => {
    const m = new Map<string, Acces>();
    for (const a of qa.data?.items ?? []) {
      const prev = m.get(a.personaId);
      if (!prev || a.createdAt > prev.createdAt) m.set(a.personaId, a);
    }
    return m;
  }, [qa.data]);

  const persones = useMemo(() => qp.data?.pages.flatMap((p) => p.items) ?? [], [qp.data]);
  const estatDe = (p: PersonaMinima): EstatAcces | null => darrerPerPersona.get(p.id)?.estat ?? null;
  const comptes = useMemo(() => {
    const c = { tots: persones.length, sense: 0, ACTIU: 0, inactius: 0, BLOQUEJAT: 0 };
    for (const p of persones) {
      const e = darrerPerPersona.get(p.id)?.estat ?? null;
      if (!e) c.sense++;
      else if (e === "ACTIU") c.ACTIU++;
      else if (e === "BLOQUEJAT") c.BLOQUEJAT++;
      else c.inactius++;
    }
    return c;
  }, [persones, darrerPerPersona]);

  const visibles = persones.filter((p) => {
    const e = estatDe(p);
    if (filtre === "sense" && e) return false;
    if (filtre === "ACTIU" && e !== "ACTIU") return false;
    if (filtre === "BLOQUEJAT" && e !== "BLOQUEJAT") return false;
    if (filtre === "inactius" && !(e === "CADUCAT" || e === "REVOCAT")) return false;
    return !text.trim() || p.nom.toLowerCase().includes(text.trim().toLowerCase());
  });

  const rev = useMutation({
    mutationFn: () => diadFetch<AccessosRevocatsResposta>(DIAD_RUTES.accessos(eleccioId), { method: "DELETE", json: { personaIds: Array.from(sel) } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: claus(eleccioId).accessos });
      qc.invalidateQueries({ queryKey: claus(eleccioId).eleccio });
      success(`${plural(r.revocats, "accés revocat", "accessos revocats")}`);
      setSel(new Set());
      setRevoca(false);
    },
    onError: (err) => error(missatgeError(err)),
  });

  if (!permis) return <SensePermis text="Cal el permís «Accessos de camp» per generar enllaços i PIN." />;
  if (!can("diad.persones")) return <SensePermis text="Cal també el permís «Interventors i apoderats» per triar les persones." />;
  const totsSel = visibles.length > 0 && visibles.every((p) => sel.has(p.id));
  const seleccionades = persones.filter((p) => sel.has(p.id));
  const ambAccesActiu = seleccionades.filter((p) => estatDe(p) === "ACTIU").length;

  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol="Accessos de camp"
        icona={KeyRound}
        descripcio="Cada interventor, apoderat o coordinador entra a l'app de camp amb un enllaç personal i un PIN de 6 xifres. L'enllaç i el PIN només es mostren en generar-los: envia'ls per canals separats."
      />

      <Segmentat<Filtre>
        etiqueta="Filtra per estat d'accés"
        valor={filtre}
        onChange={setFiltre}
        opcions={[
          { valor: "tots", text: "Totes", comptador: comptes.tots },
          { valor: "sense", text: "Sense accés", comptador: comptes.sense },
          { valor: "ACTIU", text: "Actius", comptador: comptes.ACTIU },
          { valor: "BLOQUEJAT", text: "Bloquejats", comptador: comptes.BLOQUEJAT },
          { valor: "inactius", text: "Caducats o revocats", comptador: comptes.inactius },
        ]}
      />

      <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
        <div className="max-w-[360px] w-full">
          <label htmlFor="cerca-accessos" className="block text-[12px] font-semibold text-text-primary">
            Cerca
          </label>
          <div className="relative mt-4">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
            <input id="cerca-accessos" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nom" className={`${classeControl} pl-28`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-8">
          <span className="text-[12px] text-text-secondary" aria-live="polite">
            {sel.size ? plural(sel.size, "persona seleccionada", "persones seleccionades") : "Selecciona persones"}
          </span>
          <Button variant="danger" disabled={!sel.size} onClick={() => setRevoca(true)}>
            <Ban size={14} aria-hidden="true" /> Revoca
          </Button>
          <Button disabled={!sel.size} onClick={() => setGenera(true)}>
            <KeyRound size={14} aria-hidden="true" /> Genera l&apos;accés
          </Button>
        </div>
      </div>

      {qa.isLoading || qp.isLoading ? (
        <EsqueletLlista files={6} etiqueta="Carregant accessos…" />
      ) : qa.isError || qp.isError ? (
        <EstatError error={qa.error ?? qp.error} onRetry={() => (qa.refetch(), qp.refetch())} />
      ) : persones.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EstatBuit icona={KeyRound} titol="Encara no hi ha persones" text="Dona d'alta o importa les persones abans de generar-ne els accessos." />
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          <label className="flex items-center gap-8 px-14 py-8 border-b border-border bg-background text-[12px] font-semibold text-text-secondary min-h-[40px]">
            <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={totsSel} onChange={(e) => setSel(e.target.checked ? new Set(visibles.map((p) => p.id)) : new Set())} />
            Selecciona les visibles ({fmtNum(visibles.length)})
          </label>
          {visibles.length === 0 ? (
            <EstatBuit compacte icona={Search} titol="Cap persona en aquest filtre" />
          ) : (
            <ul className="divide-y divide-border">
              {visibles.map((p) => {
                const a = darrerPerPersona.get(p.id);
                return (
                  <li key={p.id}>
                    <label className="flex flex-col gap-6 px-14 py-10 sm:flex-row sm:items-center cursor-pointer hover:bg-background">
                      <span className="flex items-start gap-10 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          className="w-[16px] h-[16px] mt-2 accent-brand"
                          checked={sel.has(p.id)}
                          onChange={(e) =>
                            setSel((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(p.id);
                              else n.delete(p.id);
                              return n;
                            })
                          }
                        />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-text-primary">{p.nom}</span>
                          <span className="block text-[12px] text-text-secondary">
                            {E.rol[p.rolPrincipal]} · {p.telefonMascara ? <span className="font-mono">{p.telefonMascara}</span> : <span className="text-amber-800">sense telèfon (no es pot enviar per WhatsApp)</span>}
                          </span>
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-6 sm:justify-end pl-[26px] sm:pl-0">
                        {a ? (
                          <>
                            <StatusPill to={TO_ACCES[a.estat]} petita>
                              {ETIQUETA_ACCES[a.estat]}
                            </StatusPill>
                            <span className="text-[11px] text-text-secondary">
                              {a.estat === "BLOQUEJAT" && a.bloquejatFins
                                ? `fins a les ${fmtDataHora(a.bloquejatFins)}`
                                : a.darrerAccesAt
                                  ? `darrer accés ${tempsRelatiu(a.darrerAccesAt, ara)}`
                                  : a.estat === "ACTIU"
                                    ? `encara no hi ha entrat · caduca ${fmtDataHora(a.caducaAt)}`
                                    : `generat ${fmtDataHora(a.createdAt)}`}
                              {a.enviatPer === "WHATSAPP" ? " · enviat per WhatsApp" : ""}
                            </span>
                          </>
                        ) : (
                          <StatusPill to="avis" petita>
                            Sense accés
                          </StatusPill>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {qp.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => qp.fetchNextPage()} loading={qp.isFetchingNextPage}>
            Carrega&apos;n més
          </Button>
        </div>
      )}

      {genera && (
        <FormGenera
          persones={seleccionades}
          ambAccesActiu={ambAccesActiu}
          onTanca={() => setGenera(false)}
          onFet={(r) => {
            setGenera(false);
            setSel(new Set());
            setResultat(r);
            qc.invalidateQueries({ queryKey: claus(eleccioId).accessos });
            qc.invalidateQueries({ queryKey: claus(eleccioId).eleccio });
          }}
        />
      )}
      {resultat && <Resultat r={resultat} onTanca={() => setResultat(null)} />}
      <ConfirmDialeg
        obert={revoca}
        onTanca={() => setRevoca(false)}
        titol={`Revocar l'accés de ${plural(sel.size, "persona", "persones")}?`}
        text="Els seus enllaços deixaran de funcionar i es tancaran les sessions obertes a l'app de camp. Si cal, en podràs generar de nous."
        textConfirma="Revoca"
        perill
        ocupat={rev.isPending}
        onConfirma={() => rev.mutate()}
      />
    </div>
  );
}

function FormGenera({ persones, ambAccesActiu, onTanca, onFet }: { persones: PersonaMinima[]; ambAccesActiu: number; onTanca: () => void; onFet: (r: AccessosGenerats) => void }) {
  const { eleccioId } = useDiaD();
  const [whatsapp, setWhatsapp] = useState(true);
  const [dies, setDies] = useState("");
  const senseTelefon = persones.filter((p) => !p.telefonMascara).length;
  const diesValid = !dies || (/^\d+$/.test(dies) && Number(dies) >= 1 && Number(dies) <= 120);
  const m = useMutation({
    mutationFn: () =>
      diadFetch<AccessosGenerats>(DIAD_RUTES.accessos(eleccioId), {
        method: "POST",
        json: { personaIds: persones.map((p) => p.id), enviaWhatsApp: whatsapp, ...(dies ? { caducaDies: Number(dies) } : {}) },
      }),
    onSuccess: onFet,
  });
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      tancable={!m.isPending}
      titol={`Generar l'accés de ${plural(persones.length, "persona", "persones")}`}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={() => m.mutate()} loading={m.isPending} disabled={!diesValid}>
            Genera
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        {ambAccesActiu > 0 && (
          <Avis to="avis" icona={AlertTriangle}>
            {plural(ambAccesActiu, "persona ja té", "persones ja tenen")} un accés actiu: el nou el substituirà i l&apos;enllaç anterior deixarà de funcionar.
          </Avis>
        )}
        <div className="rounded-small border border-border p-12">
          <Interruptor
            actiu={whatsapp}
            onChange={setWhatsapp}
            etiqueta="Envia l'enllaç per WhatsApp"
            descripcio={`Només s'envia l'enllaç; el PIN l'hauràs de comunicar per un altre canal (trucada, SMS o en persona).${senseTelefon ? ` ${plural(senseTelefon, "persona no té", "persones no tenen")} telèfon.` : ""}`}
          />
        </div>
        <Camp etiqueta="Validesa (dies)" ajuda="Buit: fins a 4 dies després de la votació." error={diesValid ? null : "Entre 1 i 120 dies"}>
          {(p) => <input {...p} inputMode="numeric" value={dies} onChange={(e) => setDies(e.target.value.replace(/\D/g, ""))} placeholder="Per defecte" />}
        </Camp>
        <p className="flex items-start gap-6 text-[12px] text-text-secondary">
          <ShieldAlert size={13} className="shrink-0 mt-[2px]" aria-hidden="true" />
          Els PIN es mostraran una sola vegada. Tingues a punt on apuntar-los o comunicar-los.
        </p>
        {m.isPending && (
          <p role="status" className="text-[12px] text-sky-800">
            Generant {plural(persones.length, "accés", "accessos")}{whatsapp ? " i enviant els WhatsApp" : ""}… pot trigar uns segons.
          </p>
        )}
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </div>
    </Dialeg>
  );
}

/** Enllaços i PIN acabats de generar: es mostren UNA sola vegada. */
function Resultat({ r, onTanca }: { r: AccessosGenerats; onTanca: () => void }) {
  const [copiat, copia] = useCopia();
  const [entesos, setEntesos] = useState(false);
  const enviats = r.items.filter((i) => i.enviatWhatsApp).length;
  const errors = r.items.filter((i) => i.errorWhatsApp).length;
  const tot = r.items.map((i) => `${i.nom}\nEnllaç: ${i.enllac}\nPIN: ${i.pin}`).join("\n\n");
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      tancable={false}
      amplada="max-w-[720px]"
      titol="Accessos generats"
      descripcio={
        <>
          <strong className="text-red-700">Es mostren una sola vegada.</strong> Comunica l&apos;enllaç i el PIN per canals diferents. {enviats > 0 && `${plural(enviats, "enllaç enviat", "enllaços enviats")} per WhatsApp.`}
          {errors > 0 && ` ${plural(errors, "enviament ha fallat", "enviaments han fallat")}.`}
        </>
      }
      peu={
        <>
          <Button variant="secondary" onClick={() => copia("tot", tot)}>
            <Copy size={14} aria-hidden="true" /> {copiat === "tot" ? "Copiat" : "Copia-ho tot"}
          </Button>
          <Button onClick={onTanca} disabled={!entesos}>
            Tanca
          </Button>
        </>
      }
    >
      <ul className="space-y-10">
        {r.items.map((i) => (
          <li key={i.accesId} className="rounded-small border border-border p-12 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <p className="text-[14px] font-semibold text-text-primary">{i.nom}</p>
              {i.enviatWhatsApp ? (
                <StatusPill to="ok" petita icona={CheckCircle2}>
                  Enllaç enviat per WhatsApp
                </StatusPill>
              ) : i.errorWhatsApp ? (
                <StatusPill to="error" petita title={i.errorWhatsApp}>
                  {/^whatsapp\b/i.test(i.errorWhatsApp) ? i.errorWhatsApp : `WhatsApp: ${i.errorWhatsApp}`}
                </StatusPill>
              ) : null}
            </div>
            <div className="flex flex-col gap-8 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-text-secondary">Enllaç</p>
                <p className="text-[12px] font-mono text-text-primary break-all">{i.enllac}</p>
              </div>
              <div className="flex gap-6 shrink-0">
                <Button size="sm" variant="secondary" onClick={() => copia(`e-${i.accesId}`, i.enllac)}>
                  <Link2 size={13} aria-hidden="true" /> {copiat === `e-${i.accesId}` ? "Copiat" : "Copia"}
                </Button>
                {!i.enviatWhatsApp && (
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Hola! Aquest és el teu accés al Dia D: ${i.enllac}\nEl PIN te'l donarem per un altre canal. No comparteixis l'enllaç.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-6 px-10 py-5 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background"
                  >
                    <MessageCircle size={13} aria-hidden="true" /> WhatsApp
                  </a>
                )}
              </div>
            </div>
            <div className="flex items-center gap-12">
              <div>
                <p className="text-[11px] font-semibold text-text-secondary">PIN</p>
                <p className="text-[22px] font-bold font-mono tracking-[4px] text-text-primary tabular-nums">{i.pin}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => copia(`p-${i.accesId}`, i.pin)}>
                <Copy size={13} aria-hidden="true" /> {copiat === `p-${i.accesId}` ? "Copiat" : "Copia el PIN"}
              </Button>
              <p className="text-[11px] text-text-secondary ml-auto">Caduca {fmtDataHora(i.caducaAt)}</p>
            </div>
          </li>
        ))}
      </ul>
      <label className="mt-14 flex items-center gap-8 text-[13px] font-semibold text-text-primary min-h-[40px]">
        <input type="checkbox" className="w-[18px] h-[18px] accent-brand" checked={entesos} onChange={(e) => setEntesos(e.target.checked)} />
        He desat o comunicat els PIN. Entenc que no es podran tornar a veure.
      </label>
    </Dialeg>
  );
}
