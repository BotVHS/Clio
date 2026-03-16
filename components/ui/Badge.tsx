interface BadgeProps {
  label: string;
  color?: string;
  size?: "sm" | "md";
}

export function Badge({ label, color, size = "md" }: BadgeProps) {
  const sizeClasses = size === "sm" ? "px-8 py-[2px] text-[10px]" : "px-8 py-4 text-[11px]";

  return (
    <span
      className={`inline-flex items-center rounded-pill font-semibold tracking-wide ${sizeClasses}`}
      style={
        color
          ? { backgroundColor: `${color}15`, color }
          : { backgroundColor: "#F0F0F0", color: "#888888" }
      }
    >
      {label}
    </span>
  );
}
