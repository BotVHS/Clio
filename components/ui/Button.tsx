"use client";

import { ButtonHTMLAttributes, forwardRef } from "react";

type Variant = "primary" | "secondary" | "ghost" | "dashed";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  primary: "bg-text-primary text-white hover:bg-black/80",
  secondary: "bg-surface border border-border text-text-primary hover:bg-background",
  ghost: "text-text-secondary hover:text-text-primary hover:bg-background",
  dashed: "border border-dashed border-text-tertiary text-text-secondary hover:border-text-primary hover:text-text-primary",
};

const sizes: Record<Size, string> = {
  sm: "px-12 py-4 text-[13px]",
  md: "px-16 py-8 text-[14px]",
  lg: "px-24 py-12 text-[15px]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", size = "md", loading, className = "", children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={`inline-flex items-center justify-center gap-8 font-medium rounded-small transition-colors duration-100 disabled:opacity-50 disabled:pointer-events-none ${variants[variant]} ${sizes[size]} ${className}`}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span className="w-[16px] h-[16px] border-2 border-current border-t-transparent rounded-full animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
