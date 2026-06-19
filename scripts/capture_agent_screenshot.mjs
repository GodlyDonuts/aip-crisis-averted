/**
 * Capture the AIP Agent reasoning trace for the README (the centerpiece image).
 *
 * Prereqs: backend on :8000, frontend on :3000, playwright in frontend/.
 * Usage: node scripts/capture_agent_screenshot.mjs
 * Output: docs/screenshots/agent.png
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
// Tall viewport so the full trace (plan → tool cards → answer → governed
// action) fits inside the scroll container without clipping.
const page = await browser.newPage({
  viewport: { width: 1500, height: 2100 },
  deviceScaleFactor: 2,
});

await page.goto(`${BASE}/agent`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);

// Fire the reallocation mission (the governed-action centerpiece).
await page
  .getByRole("button", { name: /where is humanitarian funding most unfair/i })
  .click();

// Let the staged reveal finish (plan → 2 tools → answer → action card).
await page.waitForTimeout(8000);

await page.screenshot({ path: join(OUT, "agent.png") });
console.log("  agent.png");

await browser.close();
console.log("Done.");
