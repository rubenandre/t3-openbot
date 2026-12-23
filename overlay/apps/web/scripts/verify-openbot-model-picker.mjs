// After building the frontend, run node apps/web/scripts/verify-openbot-model-picker.mjs
// from t3code/ with Playwright Chromium installed (or set PLAYWRIGHT_CHANNEL=chrome).
import * as NodeAssert from "node:assert/strict";
import * as NodePath from "node:path";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 900 },
    locale: "en-US",
    hasTouch: true,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Run the real embed with a local catalog and no account or network access.
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") {
      return route.fulfill({
        contentType: "text/html",
        body: '<button>Outside</button><div id="mount" style="height:800px"></div>',
      });
    }
    if (pathname === "/openbot-embed.mjs" || pathname === "/openbot-embed.css") {
      return route.fulfill({
        path: NodePath.join(import.meta.dirname, "../dist/assets/vendor", pathname),
      });
    }
    return route.abort();
  });
  await page.goto("http://localhost/");
  await page.evaluate(async () => {
    const { mountOpenBotView } = await import("/openbot-embed.mjs");
    const screen = { kind: "new-agent" };
    const workspace = {
      agentCatalog: async () => ({
        models: ["Alpha", "Beta", "Gamma"].map((name) => ({
          name,
          id: name.toLowerCase(),
          provider: name === "Gamma" ? "claude" : "codex",
          defaultReasoningEffort: name === "Beta" ? "low" : "medium",
          supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max", "ultra"],
        })),
        status: {
          phase: "ready",
          providers: ["claude", "codex"].map((id) => ({ id, state: "available" })),
        },
      }),
      createAgent: async ({ provider, model, reasoningEffort }) => {
        window.submitted = { provider, model, reasoningEffort };
        return "mock-agent";
      },
    };
    const bridge = {
      getSnapshot: () => ({ activeView: screen, status: "ready" }),
      subscribe: () => () => {},
      getWorkspace: () => workspace,
      getScreen: () => screen,
      isPushed: () => true,
      openAgent() {},
      back() {
        throw new Error("Unexpected cancellation of the new agent form");
      },
    };
    const shadow = document.querySelector("#mount").attachShadow({ mode: "open" });
    mountOpenBotView(shadow, { bridge, colorScheme: "dark" });
  });

  const trigger = page.locator(".provider-model-trigger");
  const menu = page.locator(".provider-model-popover");
  await trigger.click();
  await menu.getByRole("tab", { name: /Codex/ }).click();
  await menu.locator(".provider-model-search:visible").fill("Beta");
  await menu.getByText("Beta", { exact: true }).click();
  const effort = menu.locator(".provider-model-effort-select button:visible");
  const options = page.locator(".provider-model-effort-content");
  await effort.getByText("Low", { exact: true }).waitFor();
  await effort.click();
  // A zero-delay click can commit before an erroneous pointerdown dismissal finishes.
  await options.getByText("High", { exact: true }).click({ delay: 150 });
  await options.waitFor({ state: "hidden" });
  await effort.getByText("High", { exact: true }).waitFor();
  NodeAssert.match(await trigger.getAttribute("aria-label"), /Beta · High/);
  await page.locator(".first-agent-fields textarea").click();
  await menu.waitFor({ state: "hidden" });
  await trigger.click();
  await menu.waitFor();
  await page.getByText("Outside", { exact: true }).click();
  await menu.waitFor({ state: "hidden" });
  await trigger.click();
  await menu.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  NodeAssert.equal(
    await trigger.evaluate((element) => element.getRootNode().activeElement === element),
    true,
  );
  // Kobalte handles a touch only after its event ended.
  await trigger.click();
  await menu.getByRole("tab", { name: /Claude/ }).tap();
  await page.waitForTimeout(300);
  await menu.getByText("Gamma", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await page.locator(".first-agent-fields input").first().fill("Test agent");
  await page.getByText("Create agent", { exact: true }).click();
  await page.waitForFunction(() => window.submitted);
  NodeAssert.deepEqual(await page.evaluate(() => window.submitted), {
    provider: "codex",
    model: "beta",
    reasoningEffort: "high",
  });
  NodeAssert.deepEqual(errors, []);
} finally {
  await browser.close();
}
