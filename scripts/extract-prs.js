// Extreu text de tots els .docx de A:\Attachments-Fwd_ PRs i ho guarda a tmp/prs-raw.json
const fs = require("fs");
const path = require("path");
const mammoth = require("mammoth");

const SRC = "A:\\Attachments-Fwd_ PRs";
const OUT = path.join(__dirname, "..", "tmp", "prs-raw.json");

(async () => {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const files = fs.readdirSync(SRC).filter((f) => f.toLowerCase().endsWith(".docx"));
  const result = [];
  for (const f of files) {
    const buf = fs.readFileSync(path.join(SRC, f));
    const r = await mammoth.extractRawText({ buffer: buf });
    result.push({ filename: f, text: r.value });
    console.log(`OK ${f}`);
  }
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2), "utf8");
  console.log(`\n✓ ${result.length} fitxers a ${OUT}`);
})();
