"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export function BackButton() {
  const router = useRouter();
  return (
    <button
      onClick={() => router.back()}
      className="flex items-center gap-4 text-text-secondary text-[14px] hover:text-text-primary transition-colors"
    >
      <ArrowLeft size={16} /> Tornar
    </button>
  );
}
