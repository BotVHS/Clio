"use client";

import { ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "primary" | "secondary" | "ghost" | "dashed" | "danger";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  primary:   "bg-brand text-white hover:bg-brand-hover active:scale-[0.97] shadow-sm hover:shadow-card",
  secondary: "bg-surface border border-border text-text-primary hover:bg-background hover:border-text-tertiary active:scale-[0.97] shadow-card",
  ghost:     "text-text-secondary hover:text-text-primary hover:bg-background active:scale-[0.97]",
  dashed:    "border border-dashed border-border text-text-secondary hover:border-brand hover:text-brand hover:bg-brand-light active:scale-[0.97]",
  danger:    "bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 hover:border-red-300 active:scale-[0.97]",
};

const sizes: Record<Size, string> = {
  sm: "px-10 py-5 text-[12px] gap-6",
  md: "px-14 py-8 text-[13px] gap-8",
  lg: "px-20 py-11 text-[14px] gap-8",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, className = "", children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={`inline-flex items-center justify-center font-medium rounded-small transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none ${variants[variant]} ${sizes[size]} ${className}`}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span className="w-[14px] h-[14px] border-2 border-current border-t-transparent rounded-full animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
