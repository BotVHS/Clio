import { describe, it, expect } from "vitest";
import { configLocalDesDe, transcriptorDeFeina, triaTranscriptor } from "@/lib/municipi-plens-transcriptor";

describe("triaTranscriptor", () => {
  const tots = { local: true, localViu: true, runpod: true };
  it("AUTO: el servidor propi si respon; si no, RunPod", () => {
    expect(triaTranscriptor("AUTO", tots).transcriptor).toBe("LOCAL");
    expect(triaTranscriptor("AUTO", { ...tots, localViu: false }).transcriptor).toBe("RUNPOD");
    expect(triaTranscriptor("AUTO", { local: false, localViu: null, runpod: true }).transcriptor).toBe("RUNPOD");
    // Només el propi, encara que no respongui: la feina dirà que no respon
    expect(triaTranscriptor("AUTO", { local: true, localViu: false, runpod: false }).transcriptor).toBe("LOCAL");
    const cap = triaTranscriptor("AUTO", { local: false, localViu: null, runpod: false });
    expect(cap.transcriptor).toBeNull();
    expect(cap.motiu).toMatch(/cap transcriptor/i);
  });
  it("preferències explícites", () => {
    expect(triaTranscriptor("RUNPOD", tots).transcriptor).toBe("RUNPOD");
    expect(triaTranscriptor("LOCAL", { ...tots, localViu: false }).transcriptor).toBe("LOCAL");
    expect(triaTranscriptor("LOCAL", { ...tots, local: false }).transcriptor).toBeNull();
    expect(triaTranscriptor("RUNPOD", { ...tots, runpod: false }).transcriptor).toBeNull();
  });
  it("feines antigues sense transcriptor eren de RunPod", () => {
    expect(transcriptorDeFeina(null)).toBe("RUNPOD");
    expect(transcriptorDeFeina("LOCAL")).toBe("LOCAL");
  });
});

describe("configLocalDesDe", () => {
  const token = "x".repeat(32);
  it("URL i token", () => {
    expect(configLocalDesDe({ PLENS_LOCAL_URL: "https://plens-gpu.exemple.cat/", PLENS_LOCAL_TOKEN: token })).toEqual({
      baseUrl: "https://plens-gpu.exemple.cat",
      token,
      headers: {},
    });
  });
  it("Cloudflare Access opcional", () => {
    const c = configLocalDesDe({ PLENS_LOCAL_URL: "https://g.exemple.cat", PLENS_LOCAL_TOKEN: token, PLENS_LOCAL_CF_ACCESS_CLIENT_ID: "id.access", PLENS_LOCAL_CF_ACCESS_CLIENT_SECRET: "s" });
    expect(c?.headers).toEqual({ "CF-Access-Client-Id": "id.access", "CF-Access-Client-Secret": "s" });
  });
  it.each([
    [{}],
    [{ PLENS_LOCAL_URL: "https://g.exemple.cat" }],
    [{ PLENS_LOCAL_URL: "https://g.exemple.cat", PLENS_LOCAL_TOKEN: "curt" }],
    [{ PLENS_LOCAL_URL: "ftp://g.exemple.cat", PLENS_LOCAL_TOKEN: token }],
    [{ PLENS_LOCAL_URL: "https://u:p@g.exemple.cat", PLENS_LOCAL_TOKEN: token }],
    [{ PLENS_LOCAL_URL: "no és una url", PLENS_LOCAL_TOKEN: token }],
  ])("rebutja %j", (env) => {
    expect(configLocalDesDe(env as Record<string, string>)).toBeNull();
  });
});
