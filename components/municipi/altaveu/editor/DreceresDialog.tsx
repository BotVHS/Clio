"use client";

import { Modal } from "@/components/municipi/tauler/ui";
import { DRECERES } from "./useDreceres";

/** Ajuda de dreceres de teclat (diàleg clar, per sobre de l'estudi). */
export function DreceresDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Dreceres de teclat" subtitle="Funcionen quan el focus no és en un camp de text." width={640}>
      <div className="grid sm:grid-cols-2 gap-x-24 gap-y-16">
        {DRECERES.map((g) => (
          <section key={g.grup}>
            <h3 className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">{g.grup}</h3>
            <dl className="space-y-6">
              {g.items.map(([tecla, accio]) => (
                <div key={tecla} className="flex items-center justify-between gap-12">
                  <dt className="text-[12px] text-text-secondary">{accio}</dt>
                  <dd className="shrink-0">
                    <kbd className="inline-flex items-center h-[22px] min-w-[22px] px-6 rounded-[5px] border border-border bg-background text-[11px] font-semibold text-text-primary whitespace-nowrap">{tecla}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
