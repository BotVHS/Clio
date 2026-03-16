import { describe, it, expect } from "vitest";

// Pure helper functions extracted for testing (mirror logic from agenda/page.tsx)
const tipusPleLabels: Record<string, string> = {
  ORDINARI: "Ple Ordinari",
  EXTRAORDINARI: "Ple Extraordinari",
  CONTROL: "Ple de Control",
  PRESSUPOSTOS: "Ple de Pressupostos",
  MONOGRAFIC: "Ple Monogràfic",
  INVESTIDURA: "Ple d'Investidura",
};

const PLE_COLOR = "#374151";

function sessioLabel(s: {
  comissio: { nom: string } | null;
  tipusPle: string | null;
  tipusSessio: string;
}): string {
  if (s.comissio) return s.comissio.nom;
  if (s.tipusPle && tipusPleLabels[s.tipusPle]) return tipusPleLabels[s.tipusPle];
  return s.tipusSessio === "PLE" ? "Ple" : "Sessió";
}

function sessioColor(s: { comissio: { color: string } | null }): string {
  return s.comissio?.color ?? PLE_COLOR;
}

describe("sessioLabel", () => {
  it("returns commission name when comissio is set", () => {
    const label = sessioLabel({ comissio: { nom: "Salut" }, tipusPle: null, tipusSessio: "COMISSIO" });
    expect(label).toBe("Salut");
  });

  it("returns tipusPle label for Ple with tipusPle", () => {
    const label = sessioLabel({ comissio: null, tipusPle: "ORDINARI", tipusSessio: "PLE" });
    expect(label).toBe("Ple Ordinari");
  });

  it("falls back to 'Ple' for Ple without tipusPle", () => {
    const label = sessioLabel({ comissio: null, tipusPle: null, tipusSessio: "PLE" });
    expect(label).toBe("Ple");
  });

  it("falls back to 'Sessió' for unknown type", () => {
    const label = sessioLabel({ comissio: null, tipusPle: null, tipusSessio: "COMISSIO" });
    expect(label).toBe("Sessió");
  });

  it("comissio takes precedence over tipusPle", () => {
    const label = sessioLabel({ comissio: { nom: "Economia" }, tipusPle: "ORDINARI", tipusSessio: "PLE" });
    expect(label).toBe("Economia");
  });

  it("handles unknown tipusPle gracefully", () => {
    const label = sessioLabel({ comissio: null, tipusPle: "UNKNOWN_TYPE", tipusSessio: "PLE" });
    expect(label).toBe("Ple");
  });
});

describe("sessioColor", () => {
  it("returns comissio color when available", () => {
    const color = sessioColor({ comissio: { color: "#2563EB" } });
    expect(color).toBe("#2563EB");
  });

  it("falls back to PLE_COLOR when comissio is null", () => {
    const color = sessioColor({ comissio: null });
    expect(color).toBe(PLE_COLOR);
  });
});

describe("tipusPleLabels", () => {
  it("covers all expected tipus", () => {
    const expected = ["ORDINARI", "EXTRAORDINARI", "CONTROL", "PRESSUPOSTOS", "MONOGRAFIC", "INVESTIDURA"];
    expected.forEach((key) => {
      expect(tipusPleLabels[key]).toBeTruthy();
    });
  });
});
