import { chromium } from "playwright-core";
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.SITE_URL || "http://127.0.0.1:4467/";
const browser = await chromium.launch({ channel: process.env.BROWSER || "chrome" });
test.after(() => browser.close());

test("the first screen offers the npm package and copies the launch command", async () => {
  const page = await browser.newPage({ permissions: ["clipboard-read", "clipboard-write"] });
  await page.goto(url);
  const download = page.getByRole("link", { name: /Download package/i }).first();
  assert.ok(await download.isVisible());
  assert.equal(await download.getAttribute("href"), "https://reverlo.pages.dev/reverlo.tgz");
  const copy = page.getByRole("button", { name: /copy/i }).first();
  assert.ok((await copy.boundingBox()).y < page.viewportSize().height);
  await copy.click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "npx https://reverlo.pages.dev/reverlo.tgz");
  await page.close();
});

test("a keyboard user on mobile can skip to setup with reduced motion", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(url);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("href"), "#start");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/#start");
  assert.ok((await page.getByRole("heading", {name: "Install an agent"}).boundingBox()).y < 844);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && a.effect.getTiming().iterations === Infinity).length), 0);
  await page.close();
});

test("the reduced-motion mobile view stays still and exposes all setup commands", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  const frame = await page.screenshot();
  await page.waitForTimeout(500);
  assert.ok(frame.equals(await page.screenshot()), "first screen moved after loading");
  await page.getByRole("link", { name: "Get Reverlo" }).click();
  const setup = page.getByRole("region", { name: "Get Reverlo." });
  const commands = ["npm i -g @anthropic-ai/claude-code", "npm i -g @openai/codex", "claude", "codex login", "npx https://reverlo.pages.dev/reverlo.tgz"];
  const buttons = await setup.getByRole("button").all();
  assert.equal(buttons.length, commands.length);
  for (const [i, button] of buttons.entries()) {
    await button.click();
    await page.waitForFunction(text => navigator.clipboard.readText().then(value => value === text), commands[i], {timeout: 2000});
  }
  await page.close();
});

test("mobile keyboard navigation reaches the feature sections", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url);
  const menu = page.getByRole("button", { name: "Menu" });
  assert.ok(await menu.isVisible());
  await menu.press("Enter");
  for (const name of ["How it works", "Mobile", "Safety"]) {
    assert.ok(await page.getByRole("link", { name }).isVisible());
  }
  await page.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  await menu.click();
  await page.getByRole("link", { name: "Safety" }).click();
  await page.waitForURL("**/#save", {timeout: 4000});
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  await page.close();
});

test("visitors can preview all four Reverlo environments on desktop and phone", async () => {
  const page = await browser.newPage();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    const controls = page.getByRole("group", { name: "Workspace time of day" });
    assert.ok(await controls.isVisible());
    const scenes = new Set();
    for (const label of ["Morning", "Afternoon", "Night", "Evening"]) {
      const choice = controls.getByRole("button", { name: label });
      await choice.click();
      assert.equal(await choice.getAttribute("aria-pressed"), "true");
      const image = page.getByRole("img", { name: new RegExp("Reverlo workspace at " + label, "i") });
      await image.scrollIntoViewIfNeeded();
      const source = await image.evaluate(async img => {
        await img.decode();
        return { url: img.currentSrc, landscape: img.naturalWidth > img.naturalHeight };
      });
      assert.equal(source.landscape, width > 700);
      scenes.add(source.url);
    }
    assert.equal(scenes.size, 4);
  }
  await page.close();
});

test("terrace and initial gallery follow the local sun, even after a tab resumes", async () => {
  const page = await browser.newPage({ timezoneId: "UTC", reducedMotion: "reduce" });
  const at = time => new Date("2026-12-13T" + time + ":00Z");
  await page.clock.setFixedTime(at("09:00"));
  await page.goto(url);
  for (const [time, label] of [["09:00","Morning"], ["14:00","Afternoon"], ["17:00","Evening"], ["22:00","Night"], ["09:00","Morning"]]) {
    await page.clock.setFixedTime(at(time));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await page.waitForFunction(name => [...document.querySelectorAll(".terrace img")].some(img =>
      img.src.endsWith(name + ".jpg") && img.naturalWidth && Number(getComputedStyle(img).opacity) > .95 &&
      [...img.parentElement.children].every(other => Number(other.style.zIndex) <= Number(img.style.zIndex) ||
        Number(getComputedStyle(other).opacity) < .05)
    ), label.toLowerCase(), { timeout: 3500 });
    assert.equal(await page.getByRole("button", { name: label, exact: true }).getAttribute("aria-pressed"), "true");
  }
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await page.clock.setFixedTime(at("14:00"));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  assert.equal(await page.getByRole("button", { name: "Night", exact: true }).getAttribute("aria-pressed"), "true");
  await page.close();
});

test("the first daylight change fades both backgrounds through the app's noon blend", async () => {
  const page = await browser.newPage({ timezoneId: "UTC", reducedMotion: "no-preference" });
  await page.clock.setFixedTime(new Date("2026-12-13T10:00:00Z"));
  await page.goto(url);
  await page.waitForSelector('.terrace img[src$="morning.jpg"]');
  await page.clock.setFixedTime(new Date("2026-12-13T12:30:00Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  const afternoon = page.locator('img[src$="afternoon.jpg"]');
  await afternoon.first().waitFor({ state: "attached" });
  const weights = () => afternoon.evaluateAll(images => images.map(img => Number(getComputedStyle(img).opacity)));
  await page.waitForTimeout(350);
  const mid = await weights();
  assert.equal(mid.length, 2);
  assert.ok(mid.every(x => x > 0 && x < .5), "expected an intermediate frame, got " + mid);
  await page.waitForTimeout(2300);
  assert.deepEqual(await weights(), [.5, .5]);
  await page.close();
});
