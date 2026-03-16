"use client";

import { InputHTMLAttributes, forwardRef } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, className = "", ...props }, ref) => {
    return (
      <div className="flex flex-col gap-4">
        {label && (
          <label className="text-section-label uppercase text-text-tertiary">
            {label}
          </label>
        )}
        <input
          ref={ref}
          className={`w-full px-12 py-8 bg-surface border rounded-small text-[15px] text-text-primary placeholder:text-text-tertiary outline-none transition-colors duration-100 focus:border-text-primary ${
            error ? "border-red-500" : "border-border"
          } ${className}`}
          {...props}
        />
        {error && <p className="text-[12px] text-red-500">{error}</p>}
      </div>
    );
  }
);

Input.displayName = "Input";
