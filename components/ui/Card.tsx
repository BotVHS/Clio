import { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
}

export function Card({ hover = false, className = "", children, ...props }: CardProps) {
  return (
    <div
      className={`bg-surface border border-border rounded-card p-16 ${
        hover ? "cursor-pointer transition-colors duration-100 hover:border-text-tertiary active:bg-background" : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
