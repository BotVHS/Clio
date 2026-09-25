import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/drive-access", () => ({ getNodesAccess: vi.fn() }));

import { matchFolderAnswer } from "@/lib/drive-folder-suggest";

const folders = [
  { id: "f1", nom: "Pressupostos 2026" },
  { id: "f2", nom: "Educació" },
];

describe("matchFolderAnswer", () => {
  it("accepta text pla amb cometes i puntuació", () => {
    expect(matchFolderAnswer('"Educació".', folders)).toEqual(folders[1]);
    expect(matchFolderAnswer("pressupostos 2026\nPerquè parla de...", folders)).toEqual(folders[0]);
  });
  it("accepta JSON (Ollama amb format json)", () => {
    expect(matchFolderAnswer('{"carpeta": "Educació"}', folders)).toEqual(folders[1]);
  });
  it("retorna null per a \"cap\" o noms desconeguts", () => {
    expect(matchFolderAnswer('{"carpeta": "cap"}', folders)).toBeNull();
    expect(matchFolderAnswer("Cap.", folders)).toBeNull();
    expect(matchFolderAnswer("Altres", folders)).toBeNull();
    expect(matchFolderAnswer(null, folders)).toBeNull();
  });
});
