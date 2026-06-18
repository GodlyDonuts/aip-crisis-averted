/**
 * Capture README/demo screenshots of the running app.
 *
 * Prereqs: backend on :8000, frontend on :3000, and
 *   `npm i -D playwright && npx playwright install chromium` in frontend/.
 *
 * Usage: node scripts/capture_screenshots.mjs
 * Output: docs/screenshots/*.png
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
const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 });

async function shot(name) {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
}

// 1. Landing
await page.goto(BASE, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await shot("landing");

// 2. Globe — severity topography
await page.goto(`${BASE}/globe`, { waitUntil: "networkidle" });
await page.waitForTimeout(9000); // globe + geojson + extrusion settle
await shot("globe-severity");

// 3. Globe — country detail overlay (real click on Ethiopia)
await page.mouse.move(890, 480);
await page.waitForTimeout(600);
await page.mouse.click(890, 480);
await page.waitForTimeout(2500);
await shot("globe-country-detail");
await page.keyboard.press("Escape");

// 4. Globe — Capital Flows (arcs + camera glide)
await page.getByRole("button", { name: /capital flows/i }).click();
await page.waitForTimeout(4000); // camera glide + arcs
await shot("globe-capital-flows");

// 5. Decision Center
await page.goto(`${BASE}/operations`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await shot("operations");

// 6. Analytics
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await shot("analytics");

await browser.close();
console.log("Done.");
