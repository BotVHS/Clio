"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Llegeix i escriu paràmetres de l'URL (router.replace, sense scroll) */
export function useParamsUrl() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = useCallback(
    (canvis: Record<string, string | null | undefined>) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(canvis)) {
        if (v) sp.set(k, v);
        else sp.delete(k);
      }
      const s = sp.toString();
      router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
    },
    [params, pathname, router]
  );
  return { params, set };
}
