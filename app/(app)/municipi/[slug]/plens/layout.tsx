import { PlensSubTabs } from "@/components/municipi/plens/PlensSubTabs";

/** Pestanya «Plens»: subseccions (llista, grups municipals, estadístiques). */
export default function MunicipiPlensLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-16">
      <PlensSubTabs />
      {children}
    </div>
  );
}
