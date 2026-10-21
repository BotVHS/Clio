import { describe, expect, it } from "vitest";
import { categoriaCarrec, dataIso, normalitzaCarrec } from "@/lib/investigacio/carrecs";

describe("càrrecs", () => {
  it.each([
    ["Consejero", "Consejero"], ["Consej.", "Consejero"], ["Vicepresiden", "Vicepresidente"], ["VicePres.", "Vicepresidente"],
    ["CONS. DELEG.", "Consejero Delegado"], ["Consej. Del.", "Consejero Delegado"], ["Cons.Del.Sol", "Consejero Delegado Solidario"],
    ["Consej. Del. Solid.", "Consejero Delegado Solidario"], ["Cons.Del.Man", "Consejero Delegado Mancomunado"], ["CONS.DEL.M/S", "Consejero Delegado Mancomunado y Solidario"],
    ["Co.De.Ma.So", "Consejero Delegado Mancomunado y Solidario"], ["ADM.UNICO", "Administrador Único"], ["Adm. unico", "Administrador Único"],
    ["ADM.SOLIDAR.", "Administrador Solidario"], ["Adm. Mancom.", "Administrador Mancomunado"], ["ADM.CONCURS.", "Administrador Concursal"],
    ["APODERAD.SOL", "Apoderado Solidario"], ["Apo.Sol.", "Apoderado Solidario"], ["APOD.SOL/MAN", "Apoderado Mancomunado y Solidario"],
    ["Apo.Man.Soli", "Apoderado Mancomunado y Solidario"], ["APOD.MANCOMU", "Apoderado Mancomunado"], ["Apo.Manc.", "Apoderado Mancomunado"],
    ["Apoderado", "Apoderado"], ["AUDIT.CUENT.", "Auditor"], ["AUDT.CTS.CON", "Auditor de Cuentas Consolidadas"], ["Aud.C.Con.", "Auditor de Cuentas Consolidadas"],
    ["AUDIT.INDIV.", "Auditor Individual"], ["MBRO.COM.EJE", "Miembro Comisión Ejecutiva"], ["MRO.COMS.EJE", "Miembro Comisión Ejecutiva"],
    ["Secretario", "Secretario"], ["Secret.", "Secretario"], ["SECR.NO CONS", "Secretario No Consejero"], ["SecreNoConsj", "Secretario No Consejero"],
    ["VsecrNoConsj", "Vicesecretario No Consejero"], ["Vicesecret.", "Vicesecretario"], ["Dtor.General", "Director General"], ["DTOR.GEN.ADM", "Director General Adjunto"],
    ["LiquiSoli", "Liquidador Solidario"], ["Liquidador", "Liquidador"], ["REPR.143 RRM", "Representante"], ["Socio Unico", "Socio Único"], ["VOCAL 1", "Vocal"],
    ["ADMINISTR.", "Administrador"], ["REP.ADM.CONC", "Representante Administrador Concursal"], ["ADM.CONJUNTO", "Administrador Conjunto"],
  ])("%s → %s", (a, b) => expect(normalitzaCarrec(a)).toBe(b));

  it("categories i dates", () => {
    expect(categoriaCarrec("ADM.UNICO")).toBe("ADMINISTRACIO");
    expect(categoriaCarrec("APODERAD.SOL")).toBe("APODERAT");
    expect(categoriaCarrec("AUDIT.CUENT.")).toBe("AUDITOR");
    expect(dataIso("8/1/2025")).toBe("2025-01-08");
    expect(dataIso("2025-01-08")).toBe("2025-01-08");
  });
});
