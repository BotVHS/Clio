import { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
}

export function Card({ hover = false, className = "", children, ...props }: CardProps) {
  return (
    <div
      className={`bg-surface border border-border rounded-card p-16 shadow-card ${
        hover
          ? "cursor-pointer transition-all duration-150 hover:border-text-tertiary hover:shadow-card-hover active:bg-background"
          : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
