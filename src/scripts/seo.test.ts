// ABOUTME: src/scripts/seo.ts のユニットテストです。
// ABOUTME: 構造化データ・ヘッドタグ正規化・llms.txt / llms-full.txt の出力を検証します。
import { describe, it, expect } from "vitest";
import {
  SITE_DESCRIPTION,
  SITE_LICENSE_URL,
  SITE_NAME,
  SITE_ROOT_URL,
  buildBreadcrumbs,
  buildDocUrl,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildStructuredData,
  inferEducationalLevel,
  normalizeHeadTags,
} from "./seo";

describe("buildDocUrl", () => {
  it("resolves root index to site root URL", () => {
    expect(buildDocUrl("")).toBe(SITE_ROOT_URL);
    expect(buildDocUrl("index")).toBe(SITE_ROOT_URL);
    expect(buildDocUrl("index.mdx")).toBe(SITE_ROOT_URL);
  });

  it("resolves nested index and content pages with trailing slash", () => {
    expect(buildDocUrl("japanese/index.md")).toBe(`${SITE_ROOT_URL}japanese/`);
    expect(buildDocUrl("math/sho2-kuku-oboekata.mdx")).toBe(
      `${SITE_ROOT_URL}math/sho2-kuku-oboekata/`
    );
  });
});

describe("inferEducationalLevel", () => {
  it("detects elementary, junior high, and combined levels", () => {
    expect(inferEducationalLevel("九九を覚えるコツまとめ", "小学2年生のかけ算九九")).toBe("小学校");
    expect(inferEducationalLevel("中学校数学で学ぶこと", "中学1年生から3年生まで")).toBe("中学校");
    expect(inferEducationalLevel("学びまとめ", "小学校と中学校で学ぶ内容")).toBe("小学校・中学校");
    expect(inferEducationalLevel("利用ライセンス", "CC BY 4.0")).toBeUndefined();
  });
});

describe("normalizeHeadTags", () => {
  const sampleHead = [
    { tag: "title", content: `${SITE_NAME} | ${SITE_NAME}` },
    { tag: "meta", attrs: { property: "og:type", content: "article" } },
    { tag: "meta", attrs: { name: "description", content: "説明" } },
  ];

  it("deduplicates title and sets og:type=website on homepage", () => {
    const result = normalizeHeadTags(sampleHead, true);
    expect(result[0].content).toBe(`${SITE_NAME} | ${SITE_DESCRIPTION}`);
    expect(result[1].attrs?.content).toBe("website");
  });

  it("leaves non-home pages unchanged", () => {
    const result = normalizeHeadTags(sampleHead, false);
    expect(result).toEqual(sampleHead);
  });
});

describe("buildStructuredData", () => {
  it("returns WebSite schema for homepage", () => {
    const schemas = buildStructuredData({
      id: "",
      title: SITE_NAME,
      description: "トップ説明",
      canonicalUrl: SITE_ROOT_URL,
      siteTitle: SITE_NAME,
    });

    expect(schemas).toHaveLength(1);
    expect(schemas[0]["@type"]).toBe("WebSite");
    expect(schemas[0]["inLanguage"]).toBe("ja");
    expect(schemas[0]["license"]).toBe(SITE_LICENSE_URL);
  });

  it("returns LearningResource and 2-level BreadcrumbList when category has no index page", () => {
    const canonicalUrl = `${SITE_ROOT_URL}math/sho2-kuku-oboekata/`;
    const schemas = buildStructuredData({
      id: "math/sho2-kuku-oboekata",
      title: "九九を覚えるコツまとめ",
      description: "小学2年生のかけ算九九をまとめたページです。",
      canonicalUrl,
      siteTitle: SITE_NAME,
    });

    expect(schemas).toHaveLength(2);
    const [resource, breadcrumb] = schemas;
    expect(resource["@type"]).toBe("LearningResource");
    expect(resource["about"]).toBe("算数・数学");
    expect(resource["educationalLevel"]).toBe("小学校");
    expect(resource["isAccessibleForFree"]).toBe(true);
    expect(breadcrumb["@type"]).toBe("BreadcrumbList");
    expect(breadcrumb["itemListElement"]).toHaveLength(2);
  });

  it("returns 3-level BreadcrumbList when category has an index page", () => {
    const canonicalUrl = `${SITE_ROOT_URL}japanese/hyakunin-isshu/`;
    const schemas = buildStructuredData({
      id: "japanese/hyakunin-isshu",
      title: "百人一首って何？",
      description: "百人一首の成り立ちや楽しみ方",
      canonicalUrl,
      siteTitle: SITE_NAME,
    });

    expect(schemas[1]["@type"]).toBe("BreadcrumbList");
    expect(schemas[1]["itemListElement"]).toHaveLength(3);
  });

  it("returns 4-level breadcrumbs for nested subsection pages", () => {
    const crumbs = buildBreadcrumbs(
      "japanese/grade-3-kanji-aquarium/area-01",
      "エリア1 水族館の入り口（ミッション1〜5）"
    );
    expect(crumbs.map((c) => c.name)).toEqual([
      SITE_NAME,
      "国語",
      "3年生の漢字 水族館ドリル",
      "エリア1 水族館の入り口（ミッション1〜5）",
    ]);
    expect(crumbs.at(-1)?.current).toBe(true);
  });

  it("returns WebPage and 2-level BreadcrumbList for about pages", () => {
    const canonicalUrl = `${SITE_ROOT_URL}about/license/`;
    const schemas = buildStructuredData({
      id: "about/license",
      title: "利用ライセンス",
      description: "CC BY 4.0 のルール",
      canonicalUrl,
      siteTitle: SITE_NAME,
    });

    expect(schemas[0]["@type"]).toBe("WebPage");
    expect(schemas[1]["@type"]).toBe("BreadcrumbList");
    expect(schemas[1]["itemListElement"]).toHaveLength(2);
  });
});

describe("buildLlmsTxt and buildLlmsFullTxt", () => {
  const sampleDocs = [
    { id: "index", title: SITE_NAME, description: "トップ" },
    { id: "test/interactive", title: "テスト", description: "下書き", draft: true, body: "draft body" },
    {
      id: "japanese/index",
      title: "小学校の国語で学ぶこと",
      description: "国語のまとめ",
      body: "国語の本文です。",
    },
    {
      id: "math/sho2-kuku-oboekata",
      title: "九九を覚えるコツまとめ",
      description: "九九のまとめ",
      body: "import Quiz from '../../components/Quiz.astro'\n\n## 九九\n2の段から覚えよう。",
    },
  ];

  it("excludes drafts and homepage and groups pages by category in llms.txt", () => {
    const txt = buildLlmsTxt(sampleDocs);
    expect(txt).toContain(`# ${SITE_NAME}`);
    expect(txt).toContain("## 算数・数学");
    expect(txt).toContain("## 国語");
    expect(txt).toContain(
      `- [九九を覚えるコツまとめ](${SITE_ROOT_URL}math/sho2-kuku-oboekata/): 九九のまとめ`
    );
    expect(txt).not.toContain("テスト");
    expect(txt.indexOf("## 算数・数学")).toBeLessThan(txt.indexOf("## 国語"));
  });

  it("strips MDX imports and includes body text in llms-full.txt", () => {
    const full = buildLlmsFullTxt(sampleDocs);
    expect(full).toContain("## 九九を覚えるコツまとめ");
    expect(full).toContain("2の段から覚えよう。");
    expect(full).not.toContain("import Quiz");
    expect(full).not.toContain("draft body");
  });
});
