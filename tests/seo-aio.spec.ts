// ABOUTME: SEO および AIO（LLMO）対策の E2E テストです。
// ABOUTME: 言語属性・OGP・JSON-LD 構造化データ・アイコン・robots.txt・llms.txt の出力を検証します。
import { expect, test } from "@playwright/test";

test.describe("SEO & AIO metadata", () => {
  test("pages link icons under the base path so browsers do not probe the domain root", async ({
    page,
  }) => {
    await page.goto("/manabi-commons/");

    const touchIcon = page.locator('link[rel="apple-touch-icon"]');
    await expect(touchIcon).toHaveAttribute("href", "/manabi-commons/apple-touch-icon.png");
    const icoIcon = page.locator('link[rel="icon"][href$=".ico"]');
    await expect(icoIcon).toHaveAttribute("href", "/manabi-commons/favicon.ico");

    const png = await page.request.get("/manabi-commons/apple-touch-icon.png");
    expect(png.status()).toBe(200);
    const pngBody = await png.body();
    expect(pngBody.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(pngBody.readUInt32BE(16)).toBe(180);

    const ico = await page.request.get("/manabi-commons/favicon.ico");
    expect(ico.status()).toBe(200);
    expect((await ico.body()).subarray(0, 4).toString("hex")).toBe("00000100");
  });

  test("homepage has Japanese lang, OGP, deduplicated title, and WebSite JSON-LD", async ({
    page,
  }) => {
    await page.goto("/manabi-commons/");

    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(page).toHaveTitle("まなびコモンズ | 小中高生のための無料教科書");
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "ja_JP");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      "https://kotowari-modoki.github.io/manabi-commons/og/index.png"
    );

    const jsonLdScripts = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(jsonLdScripts.length).toBeGreaterThanOrEqual(1);
    const schemas = jsonLdScripts.map((text) => JSON.parse(text));
    expect(schemas.some((s) => s["@type"] === "WebSite" && s.inLanguage === "ja")).toBe(true);
  });

  test("textbook page has LearningResource and BreadcrumbList JSON-LD", async ({ page }) => {
    await page.goto("/manabi-commons/japanese/hyakunin-isshu/");

    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");

    const jsonLdScripts = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    const schemas = jsonLdScripts.map((text) => JSON.parse(text));
    const resource = schemas.find((s) => s["@type"] === "LearningResource");
    const breadcrumb = schemas.find((s) => s["@type"] === "BreadcrumbList");

    expect(resource).toBeDefined();
    expect(resource.isAccessibleForFree).toBe(true);
    expect(resource.about).toBe("国語");
    expect(breadcrumb).toBeDefined();
    expect(breadcrumb.itemListElement).toHaveLength(3);

    const visualBreadcrumb = page.getByRole("navigation", { name: "パンくずリスト" });
    await expect(visualBreadcrumb).toBeVisible();
    await expect(visualBreadcrumb.getByRole("link", { name: "国語" })).toBeVisible();
  });

  test("nested drill page shows 4-level breadcrumb navigation", async ({ page }) => {
    await page.goto("/manabi-commons/japanese/grade-3-kanji-aquarium/area-01/");

    const visualBreadcrumb = page.getByRole("navigation", { name: "パンくずリスト" });
    await expect(visualBreadcrumb).toBeVisible();
    await expect(
      visualBreadcrumb.getByRole("link", { name: "3年生の漢字 水族館ドリル" })
    ).toBeVisible();
  });

  test("robots.txt, llms.txt, and llms-full.txt are served", async ({ request }) => {
    const robots = await request.get("/manabi-commons/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("Sitemap:");

    const llms = await request.get("/manabi-commons/llms.txt");
    expect(llms.status()).toBe(200);
    const llmsText = await llms.text();
    expect(llmsText).toContain("# まなびコモンズ");
    expect(llmsText).toContain("llms-full.txt");

    const llmsFull = await request.get("/manabi-commons/llms-full.txt");
    expect(llmsFull.status()).toBe(200);
    expect(await llmsFull.text()).toContain("# まなびコモンズ 全文コンテンツ");
  });
});
