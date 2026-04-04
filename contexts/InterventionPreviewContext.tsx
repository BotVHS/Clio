"use client";

import { createContext, useContext, useState, ReactNode } from "react";

interface ContextValue {
  previewId: string | null;
  setPreviewId: (id: string | null) => void;
}

const Ctx = createContext<ContextValue>({ previewId: null, setPreviewId: () => {} });

export function InterventionPreviewProvider({ children }: { children: ReactNode }) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  return <Ctx.Provider value={{ previewId, setPreviewId }}>{children}</Ctx.Provider>;
}

export const useInterventionPreview = () => useContext(Ctx);
