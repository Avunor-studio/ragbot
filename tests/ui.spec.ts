import { expect, test } from "@playwright/test";

test.describe("College Info Chatbot UI", () => {
  test("student signup, chat UI without model selector, mobile drawer, and admin protection", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Login page renders cleanly without overflow
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Jain University of Engineering/i })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBeTruthy();

    // 2. Register a fresh student account
    await page.goto("/signup");
    const email = `pw_verify_${Date.now()}@gmail.com`;
    await page.fill('input[placeholder="Rahul Sharma"]', "Playwright Student");
    await page.fill('input[placeholder="e.g. 23BTRCS001"]', "23BTRCS888");
    await page.fill('input[placeholder="student@jainuniversity.ac.in"]', email);
    await page.fill('input[placeholder="Create a strong password"]', "StudentPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/");

    // 3. Verify model selector is removed (only topic filter select exists)
    await expect(page.locator("text=Free OpenRouter Model")).toHaveCount(0);
    await expect(page.locator('select[aria-label="Filter by college topic"]')).toBeVisible();
    await expect(page.locator("select")).toHaveCount(1);

    // 4. Verify student cannot see Owner Admin Dashboard link and /admin redirects to /
    await expect(page.locator("text=Owner Admin Dashboard")).toHaveCount(0);
    await page.goto("/admin");
    await page.waitForURL("**/");
    expect(new URL(page.url()).pathname).toBe("/");

    // 5. Verify desktop header and sidebar do not overlap
    const sidebarBox = await page.locator("aside").boundingBox();
    const headerTitleBox = await page.locator("header h1").boundingBox();
    expect(sidebarBox).not.toBeNull();
    expect(headerTitleBox).not.toBeNull();
    expect(headerTitleBox!.x).toBeGreaterThanOrEqual(sidebarBox!.x + sidebarBox!.width);

    // 6. Send a college question and confirm full streamed reply + saved session in sidebar
    await page.locator("button:has-text('B.Tech Courses')").click();
    await expect(page.locator("div.markdown-body")).toBeVisible({ timeout: 25000 });
    await expect(page.locator("div.markdown-body")).not.toContainText("Searching college records...", {
      timeout: 25000,
    });
    await expect(page.locator("aside ul li")).toHaveCount(1, { timeout: 25000 });
    await page.screenshot({
      path: "C:/Users/SAI SHARAAN/.gemini/antigravity-cli/brain/707eb9f0-00cd-4111-8303-d573804b4efd/scratch/ui-fixed-desktop.png",
      fullPage: true,
    });

    // 7. Mobile viewport: no overflow, sidebar completely hidden, drawer opens & closes cleanly
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBeTruthy();
    await page.screenshot({
      path: "C:/Users/SAI SHARAAN/.gemini/antigravity-cli/brain/707eb9f0-00cd-4111-8303-d573804b4efd/scratch/ui-fixed-mobile.png",
      fullPage: true,
    });

    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await menuBtn.click();
    await expect(page.getByRole("button", { name: "Close navigation" })).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: "C:/Users/SAI SHARAAN/.gemini/antigravity-cli/brain/707eb9f0-00cd-4111-8303-d573804b4efd/scratch/ui-fixed-mobile-drawer.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close navigation" }).click();
    await expect(page.getByRole("button", { name: "Close navigation" })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
