/**
 * Takes the README screenshots with your installed Chrome or Edge.
 *   1. npm run dev   (in another terminal)
 *   2. npm run screenshots
 * Optional env: BASE_URL (default http://localhost:3000), CHROME_PATH, SHOT_EMAIL, SHOT_PASSWORD
 */
import "dotenv/config";
import { existsSync, mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const OUT = "docs/screenshots";
const browsers = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

const shots = [
  { file: "landing.png", path: "/", height: 900 },
  { file: "overview.png", path: "/dashboard", height: 1250 },
  { file: "inbox.png", path: "/dashboard/inbox?c=CONV", height: 900 },
  { file: "simulator.png", path: "/dashboard/simulator", height: 980 },
  { file: "orders.png", path: "/dashboard/orders", height: 820 },
  { file: "order.png", path: "/dashboard/orders/ORDER", height: 820 },
  { file: "products.png", path: "/dashboard/products", height: 900 },
  { file: "import.png", path: "/dashboard/products/import", height: 700 },
  { file: "knowledge.png", path: "/dashboard/knowledge", height: 900 },
  { file: "settings-ai.png", path: "/dashboard/settings?tab=ai", height: 1100 },
  { file: "settings-whatsapp.png", path: "/dashboard/settings?tab=whatsapp", height: 1000 },
];

async function main() {
  const executablePath = browsers.find((p) => existsSync(p));
  if (!executablePath) throw new Error("No Chrome/Edge found. Set CHROME_PATH.");
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ executablePath, headless: true, defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 } });
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);

  // Sign in
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.locator("#email").fill(process.env.SHOT_EMAIL || process.env.DEMO_EMAIL || "demo@wasla.app");
  await page.locator("#password").fill(process.env.SHOT_PASSWORD || process.env.DEMO_PASSWORD || "demo1234");
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("button[type=submit], form button")]);

  // Pick a conversation and an order that make good examples
  const convs = await page.evaluate(async () => (await (await fetch("/api/conversations")).json()).conversations);
  // SHOT_PHONE picks the conversation to show; otherwise the newest test chat handled by the AI
  const conv =
    convs.find((c) => process.env.SHOT_PHONE && c.phone === process.env.SHOT_PHONE) ??
    convs.find((c) => c.channel === "simulator" && c.mode === "ai") ??
    convs.find((c) => c.mode === "ai") ??
    convs[0];
  if (conv?.channel === "simulator") {
    await page.evaluate((c) => localStorage.setItem("wasla-sim", JSON.stringify({ phone: c.phone, name: c.customerName ?? "Test Customer", convId: c.id })), conv);
  }
  const orderHref = await page.evaluate(async () => {
    const html = await (await fetch("/dashboard/orders?status=pending")).text();
    return /href="\/dashboard\/orders\/(\d+)"/.exec(html)?.[1] ?? "1";
  });

  for (const s of shots) {
    await page.setViewport({ width: 1440, height: s.height ?? 900, deviceScaleFactor: 1 });
    const url = `${BASE}${s.path.replace("CONV", String(conv?.id ?? 1)).replace("ORDER", orderHref)}`;
    await page.goto(url, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 1800)); // charts, polling, fonts
    await page.screenshot({ path: `${OUT}/${s.file}` });
    console.log("✓", s.file);
  }
  // Arabic (right-to-left) dashboard
  await page.setCookie({ name: "wasla_lang", value: "ar", url: BASE });
  for (const [file, path, height] of [
    ["overview-ar.png", "/dashboard", 1250],
    ["inbox-ar.png", `/dashboard/inbox?c=${conv?.id ?? 1}`, 900],
  ]) {
    await page.setViewport({ width: 1440, height, deviceScaleFactor: 1 });
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 1800));
    await page.screenshot({ path: `${OUT}/${file}` });
    console.log("✓", file);
  }
  // Phone views, Arabic and English
  for (const lang of ["ar", "en"]) {
    await page.setCookie({ name: "wasla_lang", value: lang, url: BASE });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/dashboard/inbox?c=${conv?.id ?? 1}`, { waitUntil: "networkidle0" });
    await new Promise((r) => setTimeout(r, 1800));
    await page.screenshot({ path: `${OUT}/mobile-chat-${lang}.png` });
    console.log("✓", `mobile-chat-${lang}.png`);
  }
  await page.setCookie({ name: "wasla_lang", value: "en", url: BASE });
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
