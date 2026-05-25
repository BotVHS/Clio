const fs = require("fs");
const path = require("path");

const IN = path.join(__dirname, "..", "tmp", "prs-raw.json");
const OUT_DIR = path.join(__dirname, "..", "tmp", "prs-text");
fs.mkdirSync(OUT_DIR, { recursive: true });

const data = JSON.parse(fs.readFileSync(IN, "utf8"));
data.forEach((item, i) => {
  const n = String(i + 1).padStart(2, "0");
  const slug = item.filename.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 60);
  const out = path.join(OUT_DIR, `${n}_${slug}.txt`);
  fs.writeFileSync(out, `=== FILENAME: ${item.filename} ===\n\n${item.text}`, "utf8");
});
console.log(`✓ ${data.length} fitxers creats a ${OUT_DIR}`);
