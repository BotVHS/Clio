"use client";

import { useState, useEffect, useRef } from "react";

interface Props {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  field: "politic" | "grup";
  error?: string;
}

export function AutocompleteInput({ label, value, onChange, placeholder, field, error }: Props) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value || value.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/intervencions/suggest?q=${encodeURIComponent(value)}&field=${field}`);
        if (res.ok) {
          const data: string[] = await res.json();
          setSuggestions(data.filter((s) => s !== value));
          setOpen(data.length > 0 && data.some((s) => s !== value));
        }
      } catch {
        setSuggestions([]);
      }
    }, 200);
  }, [value, field]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const select = (s: string) => {
    onChange(s);
    setOpen(false);
    setSuggestions([]);
  };

  return (
    <div className="flex flex-col gap-4" ref={containerRef}>
      {label && (
        <label className="text-section-label uppercase text-text-tertiary">{label}</label>
      )}
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={placeholder}
          className={`w-full px-12 py-8 bg-surface border rounded-small text-[14px] outline-none focus:border-text-primary transition-colors ${error ? "border-red-400" : "border-border"}`}
        />
        {open && suggestions.length > 0 && (
          <ul className="absolute z-20 left-0 right-0 top-full mt-4 bg-white border border-border rounded-small shadow-sm max-h-[200px] overflow-y-auto">
            {suggestions.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onMouseDown={() => select(s)}
                  className="w-full text-left px-12 py-8 text-[13px] hover:bg-background transition-colors"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="text-[12px] text-red-500">{error}</p>}
    </div>
  );
}
