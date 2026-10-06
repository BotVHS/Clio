/**
 * Skeletons específics de les visualitzacions (mateixa forma que el
 * contingut real, per evitar salts en carregar).
 */

const P = "bg-slate-100 animate-pulse motion-reduce:animate-none";

/** Stepper de tramitació. */
export function SkeletonStepper({ steps = 6 }: { steps?: number }) {
  return (
    <div className="flex flex-col md:flex-row gap-16 md:gap-0" aria-busy="true" aria-label="Carregant">
      {Array.from({ length: steps }, (_, i) => (
        <div key={i} className="flex md:flex-col md:items-center gap-10 md:flex-1">
          <span className={`w-[28px] h-[28px] rounded-full ${P}`} />
          <span className="space-y-4 md:flex md:flex-col md:items-center">
            <span className={`block h-[10px] w-[80px] rounded ${P}`} />
            <span className={`block h-[8px] w-[50px] rounded ${P}`} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Setmana d'agenda (5 columnes a escriptori, llista a mòbil). */
export function SkeletonAgendaWeek() {
  return (
    <div aria-busy="true" aria-label="Carregant">
      <span className={`block h-[32px] w-[260px] rounded-small ${P}`} />
      <div className="hidden md:grid grid-cols-5 gap-8 mt-12">
        {Array.from({ length: 5 }, (_, d) => (
          <div key={d} className="rounded-card border border-border bg-background/60 p-6 space-y-6">
            <span className={`block h-[18px] w-[50%] rounded ${P}`} />
            {Array.from({ length: (d % 3) + 1 }, (_, i) => (
              <span key={i} className={`block h-[72px] rounded-small ${P}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="md:hidden space-y-8 mt-12">
        {Array.from({ length: 3 }, (_, i) => (
          <span key={i} className={`block h-[96px] rounded-small ${P}`} />
        ))}
      </div>
    </div>
  );
}

/** Pista de vídeo amb el detall. */
export function SkeletonVideoTimeline() {
  return (
    <div aria-busy="true" aria-label="Carregant" className="space-y-8">
      <div className="flex gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`h-[28px] w-[70px] rounded-pill ${P}`} />
        ))}
      </div>
      <span className={`block h-[40px] rounded-small ${P}`} />
      <span className={`block h-[52px] rounded-small ${P}`} />
    </div>
  );
}

/** Punts de l'ordre del dia. */
export function SkeletonOrdreDia({ punts = 4 }: { punts?: number }) {
  return (
    <div aria-busy="true" aria-label="Carregant" className="divide-y divide-border">
      {Array.from({ length: punts }, (_, i) => (
        <div key={i} className="grid grid-cols-[32px_1fr] md:grid-cols-[32px_1fr_220px] gap-12 py-14">
          <span className={`w-[28px] h-[28px] rounded-full ${P}`} />
          <span className="space-y-6">
            <span className={`block h-[11px] w-[85%] rounded ${P}`} />
            <span className={`block h-[9px] w-[40%] rounded ${P}`} />
          </span>
          <span className={`hidden md:block h-[22px] rounded ${P}`} />
        </div>
      ))}
    </div>
  );
}
