// ABOUTME: SEO および AIO（LLMO）向けのメタ情報・構造化データ・llms.txt を生成する純粋関数群です。
// ABOUTME: Head.astro や llms.txt エンドポイントから共通利用し、ユニットテストで品質を担保します。

export const SITE_URL = "https://manabi.geeknees.com";
export const BASE_PATH = "";
export const SITE_ROOT_URL = `${SITE_URL}${BASE_PATH}/`;
export const SITE_NAME = "まなびコモンズ";
export const SITE_DESCRIPTION = "小中高生のための無料教科書";
export const SITE_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";
export const OG_IMAGE_URL = `${SITE_URL}${BASE_PATH}/og-image.png`;

export interface CategoryInfo {
  key: string;
  label: string;
  order: number;
  subject?: string;
  hasIndex?: boolean;
}

export const CATEGORIES: Record<string, CategoryInfo> = {
  "school-guide": { key: "school-guide", label: "学びのガイド", order: 1, subject: "学習ガイド" },
  math: { key: "math", label: "算数・数学", order: 2, subject: "算数・数学" },
  japanese: { key: "japanese", label: "国語", order: 3, subject: "国語", hasIndex: true },
  science: { key: "science", label: "理科", order: 4, subject: "理科", hasIndex: true },
  social: { key: "social", label: "社会", order: 5, subject: "社会", hasIndex: true },
  english: { key: "english", label: "外国語", order: 6, subject: "外国語" },
  music: { key: "music", label: "音楽", order: 7, subject: "音楽", hasIndex: true },
  art: { key: "art", label: "図工・アート", order: 8, subject: "図工・アート", hasIndex: true },
  "physical-education": {
    key: "physical-education",
    label: "体育",
    order: 9,
    subject: "体育",
    hasIndex: true,
  },
  "parent-guide": {
    key: "parent-guide",
    label: "おうちの方へ",
    order: 10,
    subject: "家庭学習ガイド",
    hasIndex: true,
  },
  lab: { key: "lab", label: "まなびコモンズ Lab", order: 11, subject: "理科・物理・化学・生物・地学", hasIndex: true },
  about: { key: "about", label: "このサイトについて", order: 12 },
};

export const SUBSECTIONS: Record<string, { label: string }> = {
  "japanese/grade-3-kanji-aquarium": { label: "3年生の漢字 水族館ドリル" },
};

export interface BreadcrumbItem {
  name: string;
  href: string;
  url: string;
  current?: boolean;
}

export interface PageMetaInput {
  id: string;
  title: string;
  description?: string;
  canonicalUrl: string;
  siteTitle: string;
}

export interface HeadTag {
  tag: string;
  attrs?: Record<string, string | boolean | undefined>;
  content?: string;
}

export interface DocEntrySummary {
  id: string;
  title: string;
  description?: string;
  draft?: boolean;
  body?: string;
}

export function isHomePage(id: string): boolean {
  return id === "" || id === "index" || id === "index.md" || id === "index.mdx";
}

export function normalizeDocPath(id: string): string {
  const cleaned = id.replace(/\.(md|mdx)$/, "").replace(/^\/+|\/+$/g, "");
  if (cleaned === "" || cleaned === "index") {
    return "";
  }
  return cleaned.replace(/\/index$/, "");
}

export function buildDocUrl(id: string): string {
  const path = normalizeDocPath(id);
  if (!path) {
    return SITE_ROOT_URL;
  }
  return `${SITE_ROOT_URL}${path}/`;
}

export function getCategoryForId(id: string): CategoryInfo | undefined {
  const path = normalizeDocPath(id);
  if (!path) return undefined;
  const segment = path.split("/")[0];
  return CATEGORIES[segment];
}

export function inferEducationalLevel(title: string, description = "", id = ""): string | undefined {
  const text = `${title} ${description} ${id}`;
  const hasElementary = /小学生|小学校|小学[1-6１-６]年|sho[1-6]|elementary/i.test(text);
  const hasJuniorHigh = /中学生|中学校|中学[1-3１-３]年|junior-high|chugak/i.test(text);
  if (hasElementary && hasJuniorHigh) {
    return "小学校・中学校";
  }
  if (hasElementary) {
    return "小学校";
  }
  if (hasJuniorHigh) {
    return "中学校";
  }
  return undefined;
}

export function normalizeHeadTags(head: HeadTag[], isHome: boolean): HeadTag[] {
  if (!isHome) {
    return head;
  }
  return head.map((entry) => {
    if (entry.tag === "title") {
      return { ...entry, content: `${SITE_NAME} | ${SITE_DESCRIPTION}` };
    }
    if (entry.tag === "meta" && entry.attrs?.property === "og:type") {
      return { ...entry, attrs: { ...entry.attrs, content: "website" } };
    }
    return entry;
  });
}

export function buildBreadcrumbs(
  id: string,
  title: string,
  canonicalUrl?: string
): BreadcrumbItem[] {
  if (isHomePage(id)) {
    return [];
  }

  const normalizedPath = normalizeDocPath(id);
  const segments = normalizedPath.split("/").filter(Boolean);
  const category = getCategoryForId(id);
  const isCategoryIndex = category !== undefined && normalizedPath === category.key;

  const items: BreadcrumbItem[] = [
    {
      name: SITE_NAME,
      href: `${BASE_PATH}/`,
      url: SITE_ROOT_URL,
    },
  ];

  if (category?.hasIndex && !isCategoryIndex) {
    items.push({
      name: category.label,
      href: `${BASE_PATH}/${category.key}/`,
      url: `${SITE_ROOT_URL}${category.key}/`,
    });
  }

  if (segments.length >= 3) {
    const subKey = `${segments[0]}/${segments[1]}`;
    const subsection = SUBSECTIONS[subKey];
    if (subsection && normalizedPath !== subKey) {
      items.push({
        name: subsection.label,
        href: `${BASE_PATH}/${subKey}/`,
        url: `${SITE_ROOT_URL}${subKey}/`,
      });
    }
  }

  const pageUrl = canonicalUrl || buildDocUrl(id);
  items.push({
    name: title,
    href: normalizedPath ? `${BASE_PATH}/${normalizedPath}/` : `${BASE_PATH}/`,
    url: pageUrl,
    current: true,
  });

  return items;
}

export function buildStructuredData(input: PageMetaInput): Record<string, unknown>[] {
  const publisher = {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_ROOT_URL,
  };

  if (isHomePage(input.id)) {
    return [
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: SITE_NAME,
        description: input.description || SITE_DESCRIPTION,
        url: SITE_ROOT_URL,
        inLanguage: "ja",
        license: SITE_LICENSE_URL,
        isAccessibleForFree: true,
        publisher,
      },
    ];
  }

  const category = getCategoryForId(input.id);
  const breadcrumbs = buildBreadcrumbs(input.id, input.title, input.canonicalUrl);
  const breadcrumbItems = breadcrumbs.map((crumb, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: crumb.name,
    item: crumb.url,
  }));

  const isAboutPage = category?.key === "about";
  const educationalLevel = isAboutPage
    ? undefined
    : inferEducationalLevel(input.title, input.description, input.id);

  const mainEntity: Record<string, unknown> = isAboutPage
    ? {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: input.title,
        description: input.description || SITE_DESCRIPTION,
        url: input.canonicalUrl,
        inLanguage: "ja",
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_ROOT_URL,
        },
      }
    : {
        "@context": "https://schema.org",
        "@type": "LearningResource",
        name: input.title,
        description: input.description || SITE_DESCRIPTION,
        url: input.canonicalUrl,
        inLanguage: "ja",
        isAccessibleForFree: true,
        license: SITE_LICENSE_URL,
        learningResourceType: "教科書・学習ガイド",
        ...(category?.subject ? { about: category.subject } : {}),
        ...(educationalLevel ? { educationalLevel } : {}),
        publisher,
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_ROOT_URL,
        },
      };

  const breadcrumb: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems,
  };

  return [mainEntity, breadcrumb];
}

function sortPublishedDocs(entries: DocEntrySummary[]): DocEntrySummary[] {
  return entries
    .filter((entry) => !entry.draft && !isHomePage(entry.id))
    .slice()
    .sort((a, b) => {
      const catA = getCategoryForId(a.id)?.order ?? 99;
      const catB = getCategoryForId(b.id)?.order ?? 99;
      if (catA !== catB) return catA - catB;
      return normalizeDocPath(a.id).localeCompare(normalizeDocPath(b.id));
    });
}

export function buildLlmsTxt(entries: DocEntrySummary[]): string {
  const docs = sortPublishedDocs(entries);
  const grouped = new Map<string, { label: string; items: DocEntrySummary[] }>();

  for (const doc of docs) {
    const category = getCategoryForId(doc.id);
    const key = category?.key ?? "other";
    const label = category?.label ?? "その他";
    const group = grouped.get(key) ?? { label, items: [] };
    group.items.push(doc);
    grouped.set(key, group);
  }

  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> 小学生・中学生向けの無料教科書サイトです。学習指導要領を参考に、算数・数学、国語、理科、社会、外国語、図工・アート、学びのガイドを平易な日本語で公開しています。すべての教材は CC BY 4.0 ライセンスで利用できます。`,
    "",
    `- サイトURL: ${SITE_ROOT_URL}`,
    `- ライセンス: CC BY 4.0 (${SITE_LICENSE_URL})`,
    `- 全文テキスト: ${SITE_ROOT_URL}llms-full.txt`,
    `- サイトマップ: ${SITE_ROOT_URL}sitemap-index.xml`,
    "",
  ];

  for (const { label, items } of grouped.values()) {
    lines.push(`## ${label}`);
    lines.push("");
    for (const item of items) {
      const url = buildDocUrl(item.id);
      const desc = item.description ? `: ${item.description}` : "";
      lines.push(`- [${item.title}](${url})${desc}`);
    }
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

function stripMdxImports(body: string): string {
  return body
    .replace(/^import\s+.*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function buildLlmsFullTxt(entries: DocEntrySummary[]): string {
  const docs = sortPublishedDocs(entries);
  const lines: string[] = [
    `# ${SITE_NAME} 全文コンテンツ`,
    "",
    `> 小学生・中学生向けの無料教科書サイト「${SITE_NAME}」（${SITE_ROOT_URL}）の公開教材全文です。`,
    `> ライセンス: CC BY 4.0 (${SITE_LICENSE_URL})`,
    "",
  ];

  for (const doc of docs) {
    const category = getCategoryForId(doc.id);
    const url = buildDocUrl(doc.id);
    lines.push("---");
    lines.push("");
    lines.push(`## ${doc.title}`);
    lines.push("");
    lines.push(`- URL: ${url}`);
    if (category) {
      lines.push(`- カテゴリ: ${category.label}`);
    }
    if (doc.description) {
      lines.push(`- 概要: ${doc.description}`);
    }
    lines.push("");
    if (doc.body) {
      lines.push(stripMdxImports(doc.body));
      lines.push("");
    }
  }

  return lines.join("\n").trimEnd() + "\n";
}
