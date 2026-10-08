"use client";

import { useInterventionPreview } from "@/contexts/InterventionPreviewContext";

export function MainContentWrapper({ children }: { children: React.ReactNode }) {
  const { previewId } = useInterventionPreview();

  return (
    <div
      className={`pt-[48px] pb-[72px] lg:pt-[52px] lg:pb-0 lg:pl-[220px] print:!p-0 transition-[padding] duration-300 ${
        previewId ? "lg:pr-[360px] xl:pr-[420px]" : ""
      }`}
    >
      <main className="px-16 py-20 lg:px-32 lg:py-28 print:!p-0">
        {children}
      </main>
    </div>
  );
}
