/**
 * Capture README screenshots of the new intelligence modules.
 *
 * Prereqs: backend on :8000, frontend on :3000, playwright installed in
 * frontend/ (npx playwright install chromium).
 *
 * Usage: node scripts/capture_intel_screenshots.mjs
 * Output: docs/screenshots/{synthesis,globe-maritime,network,disruption}.png
 */

import { chromium } from "../frontend/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "screenshots");
mkdirSync(OUT, { recursive: true });

const BASE = "http://localhost:3000";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

// 1. Synthesis watch-floor (board + chokepoint risk + overlooked)
await page.goto(`${BASE}/synthesis`, { waitUntil: "networkidle" });
await page.waitForTimeout(2500);
await shot("synthesis");

// 2. Disruption simulator — close three straits, capture the cascade
for (const name of ["Bab-el-Mandeb", "Strait of Hormuz", "Turkish Straits (Bosphorus)"]) {
  await page.getByRole("button", { name, exact: false }).first().click();
}
await page.waitForTimeout(1800);
const sim = page.locator("section", { hasText: "Trade Disruption Simulator" }).first();
await sim.scrollIntoViewIfNeeded();
await page.waitForTimeout(600);
await sim.screenshot({ path: join(OUT, "disruption.png") });
console.log("  disruption.png");

// 3. Network entity graph (let the force sim settle)
await page.goto(`${BASE}/network`, { waitUntil: "networkidle" });
await page.waitForTimeout(5500);
await shot("network");

// 4. Globe with maritime layer + Threat Index mode
await page.goto(`${BASE}/globe`, { waitUntil: "networkidle" });
await page.waitForTimeout(9000);
await page.getByRole("button", { name: /threat index/i }).click();
await page.waitForTimeout(3500);
await shot("globe-maritime");

await browser.close();
console.log("Done.");
