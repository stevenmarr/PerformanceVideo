/**
 * Smoke the main pages. Uses the dev server when one is already up.
 * With auth disabled, a signed-in dev user can open every show page.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { describe, it } from "node:test";
import { chromium } from "playwright";

const BASE = process.env.UI_SMOKE_URL || "http://127.0.0.1:8080";

async function serverUp() {
  try {
    const response = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

describe("main pages", () => {
  it("renders shows, design, catalog, title block, account, and admin", async () => {
    let child = null;
    if (!(await serverUp())) {
      child = spawn("npm", ["run", "dev"], {
        env: { ...process.env, VITE_AUTH_ENABLED: "false" },
        stdio: "ignore",
      });
      const started = Date.now();
      while (!(await serverUp())) {
        if (Date.now() - started > 40000) throw new Error("The app did not start.");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || "/usr/local/bin/chrome",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));

    const expectText = async (path, text) => {
      await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 30000 });
      await page.getByText(text, { exact: false }).first().waitFor({ timeout: 15000 });
    };

    try {
      await expectText("/", "New design");
      await expectText("/draw", "Gear");
      await page.getByRole("tab", { name: "Patch" }).waitFor();
      await page.getByRole("tab", { name: "IP / VLAN" }).waitFor();
      await expectText("/library", "Equipment and signals");
      await expectText("/company", "Your company on the drawing");
      await expectText("/account", "Patch line");
      await expectText("/admin", "Studio control");
      const login = await page.goto(BASE + "/login", { waitUntil: "networkidle", timeout: 30000 });
      assert.ok(login && login.status() < 500);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      if (child) {
        child.kill("SIGTERM");
        await once(child, "exit");
      }
    }
  });
});
