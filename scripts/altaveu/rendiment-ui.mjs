/**
 * Banc de proves de rendiment de la UI de l'editor d'Altaveu (docs/altaveu/rendiment.md).
 *
 *   node scripts/altaveu/rendiment-ui.mjs <url-base> [sortida.json]
 *
 * Obre `<url-base>?mock=1&gran=1[&media=...]` (projecte sintètic gran) amb
 * Chromium (Playwright) i mesura, per escenari: temps de fotograma (rAF), long
 * tasks (> 50 ms) i memòria JS. Escenaris: obrir l'editor, zoom de la línia de
 * temps, desplaçar-la, arrossegar un clip, retallar-ne la vora, scrub al regle i
 * reproduir. Cal una ruta de prova que munti `<EditorAltaveu id="mock" mock />`
 * (vegeu el document).
 */
// PLAYWRIGHT=<camí a playwright/index.js> si no és a node_modules
const pw = await import(process.env.PLAYWRIGHT ?? "playwright");
const chromium = pw.chromium ?? pw.default.chromium;
import { writeFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000/share/altaveu-rendiment";
const sortida = process.argv[3];
const media = process.env.MEDIA ?? "";
const url = `${base}?mock=1&gran=1${media ? `&media=${encodeURIComponent(media)}` : ""}`;

const exe = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required", "--js-flags=--expose-gc"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
await page.addInitScript(() => {
  const w = window;
  w.__lt = [];
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__lt.push({ t: e.startTime, d: e.duration });
    }).observe({ type: "longtask", buffered: true });
  } catch {}
  w.__inicia = () => {
    w.__fr = [];
    w.__lt = [];
    let prev = performance.now();
    const pas = (t) => {
      w.__fr.push(t - prev);
      prev = t;
      w.__raf = requestAnimationFrame(pas);
    };
    w.__raf = requestAnimationFrame(pas);
    w.__t0 = performance.now();
  };
  w.__atura = () => {
    cancelAnimationFrame(w.__raf);
    const fr = w.__fr.slice(1).sort((a, b) => a - b);
    const lt = w.__lt;
    const q = (p) => (fr.length ? fr[Math.min(fr.length - 1, Math.floor(p * fr.length))] : 0);
    const mitja = fr.reduce((a, b) => a + b, 0) / Math.max(1, fr.length);
    return {
      durada: Math.round(performance.now() - w.__t0),
      fotogrames: fr.length,
      mitjana: +mitja.toFixed(1),
      p95: +q(0.95).toFixed(1),
      max: +(fr[fr.length - 1] ?? 0).toFixed(1),
      tard: fr.filter((x) => x > 20).length,
      longTasks: lt.length,
      longTasksMs: Math.round(lt.reduce((a, b) => a + b.d, 0)),
      longTaskMax: Math.round(Math.max(0, ...lt.map((x) => x.d))),
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  };
});

const res = {};
const t0 = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.evaluate(() => window.__inicia());
const bloc = page.locator('section[aria-label="Línia de temps"] div[role="button"][aria-pressed]').first();
await bloc.waitFor({ timeout: 240000 });
await page.waitForTimeout(1500);
res.obrir = { ...(await page.evaluate(() => window.__atura())), msFinsBlocs: Date.now() - t0 };
res.obrir.blocsDom = await page.locator('section[aria-label="Línia de temps"] div[role="button"][aria-pressed]').count();
res.obrir.nodesDom = await page.evaluate(() => document.getElementsByTagName("*").length);

const tl = page.locator('section[aria-label="Línia de temps"] .overflow-auto').first();
const box = await tl.boundingBox();

// Zoom: 30 passos de Ctrl+roda
await page.mouse.move(box.x + box.width / 2, box.y + 80);
await page.evaluate(() => window.__inicia());
await page.keyboard.down("Control");
for (let i = 0; i < 30; i++) {
  await page.mouse.wheel(0, i < 15 ? -120 : 120);
  await page.waitForTimeout(16);
}
await page.keyboard.up("Control");
await page.waitForTimeout(500);
res.zoom = await page.evaluate(() => window.__atura());

// Desplaçament horitzontal
await page.evaluate(() => window.__inicia());
for (let i = 0; i < 40; i++) {
  await page.evaluate(() => {
    const el = document.querySelector('section[aria-label="Línia de temps"] .overflow-auto');
    el.scrollLeft += 200;
  });
  await page.waitForTimeout(16);
}
await page.waitForTimeout(400);
res.desplacament = await page.evaluate(() => window.__atura());
await page.evaluate(() => {
  document.querySelector('section[aria-label="Línia de temps"] .overflow-auto').scrollLeft = 0;
});
await page.waitForTimeout(300);

// Arrossegar un clip d'una superposició
const blocs = page.locator('section[aria-label="Línia de temps"] div[role="button"][aria-pressed]');
const n = await blocs.count();
let objectiu = null;
for (let i = 0; i < n && !objectiu; i++) {
  const b = await blocs.nth(i).boundingBox();
  if (b && b.width > 60 && b.height < 45 && b.x > box.x + 150 && b.x + b.width < box.x + box.width - 50) objectiu = b;
}
if (objectiu) {
  const x = objectiu.x + objectiu.width / 2;
  const y = objectiu.y + objectiu.height / 2;
  await page.mouse.move(x, y);
  await page.evaluate(() => window.__inicia());
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) {
    await page.mouse.move(x + i * 3, y);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await page.waitForTimeout(500);
  res.arrossega = await page.evaluate(() => window.__atura());
  // Retallar la vora dreta
  const b2 = objectiu;
  const xv = b2.x + b2.width + 180 - 3;
  await page.mouse.move(xv, y);
  await page.evaluate(() => window.__inicia());
  await page.mouse.down();
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(xv - i * 2, y);
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await page.waitForTimeout(500);
  res.retalla = await page.evaluate(() => window.__atura());
}

// Scrub al regle
const rb = await page.locator('[aria-label="Regle: arrossega per moure el capçal"]').boundingBox();
await page.mouse.move(rb.x + 50, rb.y + 10);
await page.evaluate(() => window.__inicia());
await page.mouse.down();
for (let i = 1; i <= 60; i++) {
  await page.mouse.move(rb.x + 50 + i * 8, rb.y + 10);
  await page.waitForTimeout(8);
}
await page.mouse.up();
await page.waitForTimeout(500);
res.scrub = await page.evaluate(() => window.__atura());

// Reproduir 5 s
await page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
await page.evaluate(() => window.__inicia());
await page.keyboard.press("Space");
await page.waitForTimeout(5000);
await page.keyboard.press("Space");
await page.waitForTimeout(300);
res.reproduir = await page.evaluate(() => window.__atura());

await page.evaluate(() => window.gc?.());
res.memoriaFinalMB = await page.evaluate(() => (performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null));
console.log(JSON.stringify(res, null, 1));
if (sortida) writeFileSync(sortida, JSON.stringify(res, null, 1));
await browser.close();
