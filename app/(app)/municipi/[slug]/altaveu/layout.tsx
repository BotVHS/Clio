import { AltaveuSubTabs } from "@/components/municipi/altaveu/AltaveuSubTabs";

/** Pestanya «Altaveu»: clips dels plens per a xarxes (cua, biblioteca i editor a pantalla completa). */
export default function MunicipiAltaveuLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-16">
      <AltaveuSubTabs />
      {children}
    </div>
  );
}
