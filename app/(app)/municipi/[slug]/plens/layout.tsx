import { PlensSubTabs } from "@/components/municipi/plens/PlensSubTabs";

/** Pestanya «Plens»: subseccions (cerca global, llista, grups municipals, estadístiques, anàlisi IA). */
export default function MunicipiPlensLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-16">
      <PlensSubTabs />
      {children}
    </div>
  );
}
