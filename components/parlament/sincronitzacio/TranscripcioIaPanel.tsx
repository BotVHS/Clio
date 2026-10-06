"use client";

/**
 * Transcripció pròpia amb IA (WhisperX a RunPod + Qwen) — Configuració →
 * Sincronització / IA (API .../transcripcio-ia, lib/parlament-transcripcio-ia.ts
 * i lib/parlament-transcripcio-revisio.ts):
 *  - resum i «Transcriu en bloc» dels vídeos sense torns del Canal (la font
 *    horària «transcripcio-ia» ja n'encua alguns sols);
 *  - campanyes «Transcriu tots els plens / totes les comissions amb IA» (del més
 *    nou al més antic, amb progrés, hores estimades, pausa, cancel·lació i
 *    límit diari d'hores propi);
 *  - «Corregir i identificar parlants amb Qwen» en bloc.
 */

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Sparkles, Users, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { CapMeter, ConfirmDialog, JobPanel, SectionCard, StatGrid, StatTile, controlCls, type JobEstat, type JobView } from "../ui";

interface ProgresCampanya {
  total: number;
  fets: number;
  revisatsQwen: number;
  enCurs: number;
  aLaCua: number;
  errors: number;
  pendents: number;
  horesPendents: number;
  horesFetes: number;
  percent: number;
}

interface CampanyaDTO {
  ambit: "PLE" | "COMISSIONS";
  estat: string | null;
  maxHoresDia: number | null;
  revisaQwen: boolean;
  creadaAt: string | null;
  actualitzadaAt: string | null;
  progres: ProgresCampanya;
}

interface ResumIaDTO {
  disponible: boolean;
  motiu: string | null;
  candidats: number;
  maxHoresDia: number;
  maxHoresDiaEntorn: number;
  auto: boolean;
  resum: { pendents: number; enCurs: number; fets: number; errors: number; horesAudio: number; horesUltimes24h: number };
  campanyes: CampanyaDTO[];
  revisio: { disponible: boolean; motiu: string | null; model: string | null; pendents: number; enCurs: number; propostes: number; aplicades: number; errors: number; senseRevisar: number };
}

const NOM: Record<CampanyaDTO["ambit"], { titol: string; boto: string; plural: string }> = {
  PLE: { titol: "Tots els plens", boto: "Transcriu tots els plens amb IA", plural: "plens" },
  COMISSIONS: { titol: "Totes les comissions", boto: "Transcriu totes les comissions amb IA", plural: "comissions" },
};

function estatJob(c: CampanyaDTO): JobEstat {
  if (c.estat === "ACTIVA") return c.progres.enCurs > 0 ? "running" : "queued";
  if (c.estat === "PAUSADA") return "paused";
  if (c.estat === "CANCELLADA") return "cancelled";
  if (c.estat === "COMPLETADA") return c.progres.errors ? "partial" : "done";
  return "idle";
}

function Campanya({
  c,
  d,
  potGestionar,
  fent,
  accio,
}: {
  c: CampanyaDTO;
  d: ResumIaDTO;
  potGestionar: boolean;
  fent: boolean;
  accio: (body: Record<string, unknown>, ok: string) => Promise<void>;
}) {
  const [limit, setLimit] = useState<string>(c.maxHoresDia ? String(c.maxHoresDia) : "");
  const [qwen, setQwen] = useState(c.revisaQwen);
  const [confirma, setConfirma] = useState<null | "inicia" | "cancella">(null);
  useEffect(() => {
    setLimit(c.maxHoresDia ? String(c.maxHoresDia) : "");
    setQwen(c.revisaQwen);
  }, [c.maxHoresDia, c.revisaQwen]);
  const n = NOM[c.ambit];
  const p = c.progres;
  const pendentsVideos = p.total - p.fets;
  const limitNum = limit.trim() ? Math.max(1, Math.min(240, parseInt(limit, 10) || 0)) : null;
  const dies = Math.ceil(p.horesPendents / Math.max(1, limitNum ?? d.maxHoresDia));
  const job: JobView = {
    id: c.ambit,
    titol: n.titol,
    estat: estatJob(c),
    estatLabel: c.estat === "ACTIVA" ? (p.enCurs ? "Transcrivint" : "A la cua") : undefined,
    fet: p.fets,
    total: p.total,
    unitat: "vídeos",
    fase: c.estat === "ACTIVA" ? `${p.enCurs} en curs · ${p.aLaCua} a la cua · queden ≈ ${p.horesPendents} h d'àudio` : null,
    iniciat: c.creadaAt,
    actualitzat: c.actualitzadaAt,
    stats: [
      { label: "Transcrits", value: `${p.fets} / ${p.total}` },
      { label: "Hores pendents", value: `≈ ${p.horesPendents} h` },
      { label: "Revisats amb Qwen", value: p.revisatsQwen },
      { label: "Errors", value: p.errors },
    ],
    caps: [{ key: "24h", label: "Àudio enviat a RunPod", usat: d.resum.horesUltimes24h, max: d.maxHoresDia, unitat: "h", periode: "darreres 24 h" }],
  };
  const cos = { accio: "campanya", ambit: c.ambit };
  return (
    <>
      <JobPanel
        job={job}
        icon={c.ambit === "PLE" ? <Landmark size={16} /> : <Users size={16} />}
        description={`Transcriu amb WhisperX tots els vídeos de ${n.plural} (tinguin o no torns del Canal; sense les còpies en llengua de signes), del més nou al més antic, i n'identifica els parlants. ${pendentsVideos} vídeos pendents, ≈ ${p.horesPendents} h d'àudio${dies > 0 ? ` (≈ ${dies} ${dies === 1 ? "dia" : "dies"} al límit actual)` : ""}.`}
        busy={fent}
        disabled={!potGestionar || !d.disponible || pendentsVideos === 0}
        disabledReason={!d.disponible ? d.motiu ?? undefined : !potGestionar ? "Cal el permís «Transcripció amb IA» (Configuració)" : "No hi ha vídeos pendents"}
        startLabel={c.estat ? "Torna a engegar" : `${n.boto} (${pendentsVideos})`}
        startIcon={<Sparkles size={12} aria-hidden />}
        onStart={potGestionar ? () => setConfirma("inicia") : undefined}
        onPause={potGestionar ? () => accio({ ...cos, operacio: "pausa" }, "Campanya en pausa") : undefined}
        onResume={potGestionar ? () => accio({ ...cos, operacio: "repren", maxHoresDia: limitNum, revisaQwen: qwen }, "Campanya represa") : undefined}
        onCancel={potGestionar ? () => setConfirma("cancella") : undefined}
      >
        {potGestionar && (
          <div className="flex flex-wrap items-end gap-12 pt-12 border-t border-border">
            <label className="space-y-4">
              <span className="block text-[11px] font-semibold text-text-secondary">Límit d&apos;hores d&apos;àudio cada 24 h</span>
              <input
                type="number"
                min={1}
                max={240}
                inputMode="numeric"
                placeholder={`${d.maxHoresDiaEntorn} (per defecte)`}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                className={`${controlCls} !h-[32px] w-[160px] text-[12px]`}
              />
            </label>
            <label className="flex items-center gap-6 text-[12px] text-text-primary h-[32px]">
              <input type="checkbox" checked={qwen} onChange={(e) => setQwen(e.target.checked)} />
              Corregeix i identifica parlants amb Qwen en acabar cada vídeo
            </label>
            {c.estat && (
              <Button size="sm" variant="secondary" disabled={fent} onClick={() => accio({ ...cos, operacio: "configura", maxHoresDia: limitNum, revisaQwen: qwen }, "Configuració desada")}>
                Desa
              </Button>
            )}
          </div>
        )}
      </JobPanel>
      <ConfirmDialog
        open={confirma !== null}
        onClose={() => setConfirma(null)}
        title={confirma === "cancella" ? `Cancel·lar la campanya (${n.plural})?` : n.boto}
        tone={confirma === "cancella" ? "danger" : "primary"}
        confirmLabel={confirma === "cancella" ? "Cancel·la la campanya" : "Engega"}
        loading={fent}
        onConfirm={async () => {
          const op = confirma;
          setConfirma(null);
          if (op === "cancella") await accio({ ...cos, operacio: "cancella" }, "Campanya cancel·lada");
          else await accio({ ...cos, operacio: "inicia", maxHoresDia: limitNum, revisaQwen: qwen }, "Campanya engegada");
        }}
      >
        {confirma === "cancella" ? (
          <p>S&apos;aturaran totes les transcripcions de la campanya, també les que ja són a RunPod. Les ja fetes es conserven.</p>
        ) : (
          <p>
            S&apos;encuaran {pendentsVideos} vídeos (≈ {p.horesPendents} h d&apos;àudio a la GPU de RunPod), del més nou al més antic, amb un màxim de{" "}
            {limitNum ?? d.maxHoresDia} h d&apos;àudio cada 24 h.{qwen ? " Cada transcripció es corregirà amb Qwen i se n'identificaran els parlants." : ""} La transcripció pròpia passarà a ser la
            font principal del visor i del cercador.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}

export function TranscripcioIaPanel({ apiBase, potExecutar, potGestionar = false }: { apiBase: string; potExecutar: boolean; potGestionar?: boolean }) {
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [fent, setFent] = useState(false);
  const url = `${apiBase}/transcripcio-ia`;
  const q = useQuery({
    queryKey: ["parlament-transcripcio-ia-resum", url],
    queryFn: async (): Promise<ResumIaDTO> => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
    refetchInterval: (x) => {
      const d = x.state.data;
      if (!d) return false;
      const actiu = d.resum.pendents + d.resum.enCurs > 0 || d.campanyes?.some((c) => c.estat === "ACTIVA") || d.revisio?.pendents + d.revisio?.enCurs > 0;
      return actiu ? 15_000 : false;
    },
  });
  const d = q.data;
  if (!d) return null;

  async function crida(body: Record<string, unknown>, ok: (j: Record<string, unknown>) => string) {
    setFent(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      success(ok(j ?? {}));
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(false);
      qc.invalidateQueries({ queryKey: ["parlament-transcripcio-ia-resum", url] });
    }
  }

  const rv = d.revisio;
  return (
    <div className="space-y-16">
      <SectionCard
        title="Transcripció pròpia amb IA"
        icon={<Sparkles size={15} />}
        description={`La transcripció pròpia (WhisperX a RunPod, amb diarització i identificació de parlants) és la font principal del visor i del cercador; la del Parlament queda aparcada. La font horària transcriu sola els vídeos sense torns del Canal. Límit: ${d.maxHoresDia} h d'àudio cada 24 h${d.auto ? "" : " · selecció automàtica desactivada"}.`}
        actions={
          potExecutar && d.disponible ? (
            <Button size="sm" variant="secondary" loading={fent} disabled={d.candidats === 0} onClick={() => crida({}, (j) => (j.encuats ? `${j.encuats} vídeos encuats per transcriure (queden ${j.restantHores} h d'àudio avui)` : "Cap vídeo encuat: límit diari d'hores o cap candidat"))}>
              Transcriu en bloc els vídeos sense torns ({d.candidats})
            </Button>
          ) : undefined
        }
      >
        {!d.disponible && d.motiu && <p className="text-[12px] text-amber-700 mb-10">{d.motiu}</p>}
        <StatGrid cols={5}>
          <StatTile label="Sense torns del Canal" value={d.candidats} />
          <StatTile label="A la cua" value={d.resum.pendents} />
          <StatTile label="En curs" value={d.resum.enCurs} />
          <StatTile label="Fets" value={d.resum.fets} detail={`${d.resum.horesAudio} h d'àudio`} />
          <StatTile label="Errors" value={d.resum.errors} />
        </StatGrid>
        <CapMeter className="mt-12" cap={{ key: "24h", label: "Àudio enviat a RunPod", usat: d.resum.horesUltimes24h, max: d.maxHoresDia, unitat: "h", periode: "darreres 24 h" }} />
      </SectionCard>

      {(d.campanyes ?? []).map((c) => (
        <Campanya key={c.ambit} c={c} d={d} potGestionar={potGestionar} fent={fent} accio={(body, ok) => crida(body, () => ok)} />
      ))}

      {rv && (
        <SectionCard
          title="Corregir i identificar parlants amb Qwen"
          icon={<Wand2 size={15} />}
          description={`Revisa les transcripcions fetes amb el model propi (${rv.model ?? "Qwen"} a RunPod) per trossos amb solapament: corregeix noms, termes parlamentaris i errors de reconeixement i identifica qui parla a cada veu amb la composició, l'ordre del dia, el Canal i el text oficial com a pista. En bloc, les correccions s'apliquen soles com a versió nova (la crua de WhisperX es conserva i es pot restaurar a cada sessió).`}
        >
          {!rv.disponible && rv.motiu && <p className="text-[12px] text-amber-700 mb-10">{rv.motiu}</p>}
          <StatGrid cols={5}>
            <StatTile label="Sense revisar" value={rv.senseRevisar} />
            <StatTile label="A la cua / en curs" value={rv.pendents + rv.enCurs} />
            <StatTile label="Propostes per revisar" value={rv.propostes} />
            <StatTile label="Revisades" value={rv.aplicades} />
            <StatTile label="Errors" value={rv.errors} />
          </StatGrid>
          {potGestionar && rv.disponible && (
            <div className="flex flex-wrap gap-8 mt-12">
              {(["PLE", "COMISSIONS"] as const).map((a) => (
                <Button key={a} size="sm" disabled={fent} onClick={() => crida({ accio: "revisa", ambit: a, auto: true }, (j) => `${j.encuats ?? 0} transcripcions encuades per revisar amb Qwen`)}>
                  <Wand2 size={13} aria-hidden className="mr-6" /> Corregir i identificar parlants: {a === "PLE" ? "plens" : "comissions"}
                </Button>
              ))}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}
