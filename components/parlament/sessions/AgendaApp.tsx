"use client";

/**
 * Agenda parlamentària: sessions convocades del Ple, les comissions i la resta
 * d'òrgans, per setmanes (vista setmanal a escriptori, llista per dies a
 * mòbil) o en llista dels propers 30 dies. Filtres: només els òrgans on hi ha
 * diputats del grup i tipus d'òrgan. L'estat (setmana, vista, filtres) viu a l'URL.
 */

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Star } from "lucide-react";
import { useParlament } from "../ParlamentContext";
import { ErrorState, FilterBar, FilterChip, FilterSelect, PageHeader, SegmentedControl } from "../ui";
import { AgendaList, AgendaWeek, MiniCalendar, SkeletonAgendaWeek, clauDia, type AgendaEvent } from "../ui/viz";
import { avuiIso, dillunsDe, sessioAEvent, sumaDiesIso, useAgenda } from "./dades";

type Vista = "setmana" | "llista";
type FiltreTipus = "tots" | "ple" | "comissions" | "altres";

const TIPUS_OPCIONS: Array<{ value: FiltreTipus; label: string }> = [
  { value: "tots", label: "Tots els òrgans" },
  { value: "ple", label: "Ple" },
  { value: "comissions", label: "Comissions" },
  { value: "altres", label: "Mesa, JP, ponències..." },
];

export function AgendaApp() {
  const { apiBase, basePath } = useParlament();
  const router = useRouter();
  const sp = useSearchParams();
  const vista: Vista = sp.get("vista") === "llista" ? "llista" : "setmana";
  const nostres = sp.get("nostres") === "1";
  const tipus = (sp.get("tipus") as FiltreTipus) || "tots";
  const avui = avuiIso();
  const setmana = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("setmana") ?? "") ? dillunsDe(sp.get("setmana")!) : dillunsDe(avui);

  const desde = vista === "setmana" ? setmana : avui;
  const dies = vista === "setmana" ? 7 : 30;
  const agenda = useAgenda(apiBase, { desde, dies, nostres });

  const setParam = (canvis: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(canvis)) {
      if (v === null || v === "") p.delete(k);
      else p.set(k, v);
    }
    router.replace(`${basePath}/agenda${p.toString() ? `?${p}` : ""}`, { scroll: false });
  };

  const events: AgendaEvent[] = useMemo(() => {
    const files = agenda.data?.sessions ?? [];
    return files
      .filter((s) => {
        if (tipus === "ple") return s.organTipus === "PLE";
        if (tipus === "comissions") return !["PLE", "MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT", "PONENCIA", "ALTRE"].includes(s.organTipus);
        if (tipus === "altres") return ["MESA", "JUNTA_PORTAVEUS", "DIPUTACIO_PERMANENT", "PONENCIA", "ALTRE"].includes(s.organTipus);
        return true;
      })
      .map((s) => sessioAEvent(s, basePath));
  }, [agenda.data, tipus, basePath]);

  const obre = (e: AgendaEvent) => e.href && router.push(e.href);
  const grupPropi = agenda.data?.grupPropi ?? null;

  const filtres = (
    <FilterBar>
      <SegmentedControl
        label="Vista"
        size="sm"
        value={vista}
        onChange={(v) => setParam({ vista: v === "setmana" ? null : v })}
        options={[
          { value: "setmana", label: "Setmana" },
          { value: "llista", label: "Propers 30 dies" },
        ]}
      />
      <FilterChip active={nostres} onClick={() => setParam({ nostres: nostres ? null : "1" })}>
        <Star size={12} aria-hidden className={nostres ? "fill-current" : ""} /> Només òrgans on som
      </FilterChip>
      <FilterSelect label="Tipus d'òrgan" value={tipus} onChange={(v) => setParam({ tipus: v === "tots" ? null : v })} active={tipus !== "tots"}>
        {TIPUS_OPCIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </FilterSelect>
    </FilterBar>
  );

  return (
    <div className="max-w-[1280px] space-y-16">
      <PageHeader
        title="Agenda parlamentària"
        icon={<CalendarDays size={20} />}
        subtitle="Sessions convocades del Ple, les comissions i la resta d'òrgans, amb l'ordre del dia. Es sincronitza cada hora amb parlament.cat."
        meta={
          agenda.data?.darreraSync ? (
            <span className="text-[11.5px] text-text-secondary">Darrera actualització: {new Date(agenda.data.darreraSync).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })}</span>
          ) : undefined
        }
      />
      {filtres}
      {nostres && agenda.data && !agenda.data.teNostres && (
        <p className="text-[12.5px] px-14 py-10 rounded-card border border-amber-200 bg-amber-50 text-amber-800" role="status">
          No consta cap diputat del grup a cap òrgan: marca el grup propi a Composició i sincronitza «Òrgans i composició».
        </p>
      )}
      {agenda.isError ? (
        <ErrorState title="No s'ha pogut carregar l'agenda" message={(agenda.error as Error)?.message} onRetry={() => agenda.refetch()} />
      ) : agenda.isLoading ? (
        <SkeletonAgendaWeek />
      ) : vista === "setmana" ? (
        <div className="grid xl:grid-cols-[minmax(0,1fr)_272px] gap-16 items-start">
          <AgendaWeek
            events={events}
            setmana={setmana}
            grupPropi={grupPropi}
            onOpen={obre}
            onPrev={() => setParam({ setmana: sumaDiesIso(setmana, -7) })}
            onNext={() => setParam({ setmana: sumaDiesIso(setmana, 7) })}
            onToday={() => setParam({ setmana: null })}
          />
          {/* Navegador mensual (els punts marquen les sessions de la setmana carregada) */}
          <MiniCalendar
            className="hidden xl:block"
            mes={`${setmana}`}
            seleccionat={setmana}
            events={events}
            onSelect={(dia) => setParam({ setmana: clauDia(dia) })}
            onMonthChange={(delta) => {
              const [y, m] = setmana.split("-").map(Number);
              setParam({ setmana: clauDia(new Date(y, m - 1 + delta, 1)) });
            }}
          />
        </div>
      ) : (
        <AgendaList events={events} grupPropi={grupPropi} onOpen={obre} />
      )}
    </div>
  );
}
