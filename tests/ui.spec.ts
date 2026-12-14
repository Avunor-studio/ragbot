import { expect, test } from "@playwright/test";

test.describe("College Info Chatbot v2 UI", () => {
  test("guest mode loads cleanly, supports language/personalize/embed, and protects /admin", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Guest Mode loads directly on / without login wall and without native <select>
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /What can I help with/i })).toBeVisible();
    await expect(page.locator("select")).toHaveCount(0);
    await expect(page.locator("text=Guest Preview Mode")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBeTruthy();

    // 2. Language switcher & Personalize modal open cleanly
    await page.getByRole("button", { name: "Switch response language" }).click();
    await expect(page.getByRole("button", { name: /Kannada/i })).toBeVisible();
    await page.getByRole("button", { name: /Hinglish/i }).click();

    await page.getByRole("button", { name: "Personalize campus profile" }).click();
    await expect(page.getByRole("dialog", { name: /Personalize campus assistant/i })).toBeVisible();
    await page.getByRole("button", { name: "Close personalization modal" }).click();

    // 3. Guest cannot access /admin (redirects to /login)
    await page.goto("/admin");
    await page.waitForURL("**/login");

    // 4. Embed widget route renders cleanly without sidebar
    await page.goto("/embed");
    await expect(page.getByRole("heading", { name: /JAIN FET Campus AI/i })).toBeVisible();
    await expect(page.locator("aside")).toHaveCount(0);

    // 5. Login page renders cleanly without overflow
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Jain University of Engineering/i })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBeTruthy();

    // 6. Register a fresh student account & verify full chat + admin protection
    await page.goto("/signup");
    const email = `pw_verify_${Date.now()}@gmail.com`;
    await page.fill('input[placeholder="Rahul Sharma"]', "Playwright Student");
    await page.fill('input[placeholder="e.g. 23BTRCS001"]', "23BTRCS888");
    await page.fill('input[placeholder="student@jainuniversity.ac.in"]', email);
    await page.fill('input[placeholder="Create a strong password"]', "StudentPass123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/");

    await expect(page.locator("select")).toHaveCount(0);
    await expect(page.locator("text=Owner Admin Dashboard")).toHaveCount(0);
    await page.goto("/admin");
    await page.waitForURL("**/");
    expect(new URL(page.url()).pathname).toBe("/");

    // Verify desktop sidebar and header do not overlap
    const sidebarBox = await page.locator("aside").boundingBox();
    const headerTitleBox = await page.locator("header h1").boundingBox();
    expect(sidebarBox).not.toBeNull();
    expect(headerTitleBox).not.toBeNull();
    expect(headerTitleBox!.x).toBeGreaterThanOrEqual(sidebarBox!.x + sidebarBox!.width);

    // Send starter prompt and verify streamed reply + saved session
    await page.locator("button:has-text('B.Tech Courses')").click();
    await expect(page.locator("div.markdown-body")).toBeVisible({ timeout: 25000 });
    await expect(page.locator("div.markdown-body")).not.toContainText(
      "Searching college records...",
      { timeout: 25000 }
    );
    await expect(page.locator("aside ul li")).toHaveCount(1, { timeout: 25000 });

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("aside")).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBeTruthy();

    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await menuBtn.click();
    await expect(page.getByRole("button", { name: "Close navigation" })).toBeVisible();
    await page.getByRole("button", { name: "Close navigation" }).click();
    await expect(page.getByRole("button", { name: "Close navigation" })).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
