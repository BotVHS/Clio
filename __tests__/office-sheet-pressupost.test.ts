import { describe, it, expect } from "vitest";
import { fillFormulaResults, writeWorkbook } from "@/lib/office/sheet/server";
import type { WorkbookModel } from "@/lib/office/sheet/model";

// Un model enviat pel client no és de confiança: el càlcul al servidor té pressupost
describe("full de càlcul: pressupost de càlcul al servidor", () => {
  it("una fórmula enorme no penja el servidor (es desa sense resultat)", async () => {
    const cells: WorkbookModel["sheets"][number]["cells"] = { E1000000: { v: 1 } };
    for (let i = 1; i <= 10; i++) cells[`F${i}`] = { f: "SUMPRODUCT(A1:E1000000,A1:E1000000)", v: null };
    const wb = { sheets: [{ name: "Full1", cells }] } as unknown as WorkbookModel;
    const t0 = Date.now();
    const out = fillFormulaResults(wb);
    expect(Date.now() - t0).toBeLessThan(12_000);
    expect(out.sheets[0].cells.F1.f).toBe("SUMPRODUCT(A1:E1000000,A1:E1000000)");
    const buf = await writeWorkbook(wb, "xlsx");
    expect(buf.length).toBeGreaterThan(0);
  }, 60_000);
  it("les fórmules normals es continuen calculant", () => {
    const wb = { sheets: [{ name: "Full1", cells: { A1: { v: 2 }, A2: { v: 3 }, A3: { f: "SUM(A1:A2)", v: null } } }] } as unknown as WorkbookModel;
    expect(fillFormulaResults(wb).sheets[0].cells.A3.v).toBe(5);
  });
});
