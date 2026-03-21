"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export function CollapsibleText({ label, text }: { label: string; text: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 300;
  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-8">{label}</p>
      <div className="relative">
        <p className={`text-[14px] leading-relaxed whitespace-pre-wrap ${isLong && !expanded ? "line-clamp-6" : ""}`}>
          {text}
        </p>
        {isLong && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-4 text-[13px] text-text-secondary hover:text-text-primary mt-8 transition-colors"
          >
            {expanded ? <><ChevronUp size={14} /> Llegir menys</> : <><ChevronDown size={14} /> Llegir més</>}
          </button>
        )}
      </div>
    </section>
  );
}
