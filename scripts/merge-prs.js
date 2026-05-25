const fs = require("fs");
const path = require("path");

const TMP = path.join(__dirname, "..", "tmp");
const p1 = JSON.parse(fs.readFileSync(path.join(TMP, "propostes-estructurades.json"), "utf8"));
const p2 = JSON.parse(fs.readFileSync(path.join(TMP, "propostes-estructurades-part2.json"), "utf8"));
const p3 = JSON.parse(fs.readFileSync(path.join(TMP, "propostes-estructurades-part3.json"), "utf8"));

const merged = {
  _meta: p1._meta,
  propostes: [...p1.propostes, ...p2.propostes, ...p3.propostes],
};
merged._meta.totalPropostes = merged.propostes.length;

const out = path.join(TMP, "propostes-final.json");
fs.writeFileSync(out, JSON.stringify(merged, null, 2), "utf8");
console.log(`✓ ${merged.propostes.length} propostes combinades a ${out}`);
