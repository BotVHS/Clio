"use client";

import { SelectHTMLAttributes, forwardRef } from "react";

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, placeholder, className = "", ...props }, ref) => {
    return (
      <div className="flex flex-col gap-4">
        {label && (
          <label className="text-section-label uppercase text-text-tertiary">
            {label}
          </label>
        )}
        <select
          ref={ref}
          className={`w-full px-12 py-8 bg-surface border rounded-small text-[15px] text-text-primary outline-none transition-colors duration-100 focus:border-text-primary ${
            error ? "border-red-500" : "border-border"
          } ${className}`}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && <p className="text-[12px] text-red-500">{error}</p>}
      </div>
    );
  }
);

Select.displayName = "Select";
