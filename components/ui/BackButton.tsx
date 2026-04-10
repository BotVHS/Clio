"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function BackButton({ href }: { href?: string } = {}) {
  const router = useRouter();
  const cls = "flex items-center gap-4 text-text-secondary text-[14px] hover:text-text-primary transition-colors";
  if (href) return <Link href={href} className={cls}><ArrowLeft size={16} /> Tornar</Link>;
  return (
    <button onClick={() => router.back()} className={cls}>
      <ArrowLeft size={16} /> Tornar
    </button>
  );
}
