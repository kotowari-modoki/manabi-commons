// ABOUTME: Astro と Starlight のサイト設定をまとめる設定ファイルです。
// ABOUTME: サイドバーや編集リンクなど、公開サイト全体の基本動作を定義します。
// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import { unified } from "@astrojs/markdown-remark";
import remarkCjkStrong from "./src/lib/remark-cjk-strong.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// 教科フォルダの中身からサイドバーのグループを作る。
// 教科のトップと単発ページ → 学年フォルダ（日本語ラベル、3年→6年）→ ドリルなどのフォルダ → 中学のページ、の順に並べる。
const docsDir = fileURLToPath(new URL("./src/content/docs/", import.meta.url));

function frontmatter(file) {
  const text = readFileSync(file, "utf8");
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const sidebar = fm.match(/^sidebar:\r?\n((?:[ \t]+.*\r?\n?)*)/m)?.[1] ?? "";
  return {
    title: fm.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? "",
    label: sidebar.match(/^\s+label:\s*["']?(.+?)["']?\s*$/m)?.[1],
    order: Number(sidebar.match(/^\s+order:\s*([\d.]+)/m)?.[1] ?? Infinity),
  };
}

function gradeRange(name) {
  const m = name.match(/^grade-(\d)(?:-(\d))?$/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
}

function gradeLabel([from, to]) {
  if (from === to) return `${from}年生`;
  return to - from === 1 ? `${from}・${to}年生` : `${from}〜${to}年生`;
}

function folderLabel(subject, name) {
  const index = ["index.md", "index.mdx"].map((f) => join(docsDir, subject, name, f)).find(existsSync);
  if (!index) return name;
  const fm = frontmatter(index);
  return fm.title || name;
}

function pageEntries(subject) {
  return readdirSync(join(docsDir, subject))
    .filter((f) => /\.mdx?$/.test(f))
    .map((f) => {
      const slug = f.replace(/\.mdx?$/, "");
      const fm = frontmatter(join(docsDir, subject, f));
      return { slug: slug === "index" ? subject : `${subject}/${slug}`, isIndex: slug === "index", isJuniorHigh: slug.startsWith("junior-high"), ...fm };
    })
    .sort((a, b) => Number(b.isIndex) - Number(a.isIndex) || a.order - b.order || a.title.localeCompare(b.title, "ja"));
}

function subjectGroup(label, subjects, { folderGroups = {} } = {}) {
  const pages = subjects.flatMap(pageEntries);
  const folders = subjects.flatMap((subject) =>
    readdirSync(join(docsDir, subject), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => ({ subject, name: d.name, range: gradeRange(d.name) })),
  );
  const grades = new Map();
  for (const f of folders.filter((f) => f.range)) {
    const key = f.range.join("-");
    grades.set(key, [...(grades.get(key) ?? []), f]);
  }
  const gradeItems = [...grades.values()]
    .sort((a, b) => a[0].range[0] - b[0].range[0] || a[0].range[1] - b[0].range[1])
    .map((group) => ({
      label: gradeLabel(group[0].range),
      collapsed: true,
      items: group.map((f) => ({ autogenerate: { directory: `${f.subject}/${f.name}` } })),
    }));
  const otherFolders = folders.filter((f) => !f.range);
  const otherItems = [];
  for (const [groupLabel, match] of Object.entries(folderGroups)) {
    const members = otherFolders.filter((f) => match.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
    if (members.length) {
      otherItems.push({
        label: groupLabel,
        collapsed: true,
        items: members.map((f) => ({ label: folderLabel(f.subject, f.name), collapsed: true, items: [{ autogenerate: { directory: `${f.subject}/${f.name}` } }] })),
      });
    }
  }
  for (const f of otherFolders.filter((f) => !Object.values(folderGroups).some((m) => m.test(f.name)))) {
    otherItems.push({ label: folderLabel(f.subject, f.name), collapsed: true, items: [{ autogenerate: { directory: `${f.subject}/${f.name}` } }] });
  }
  return {
    label,
    collapsed: true,
    items: [
      ...pages.filter((p) => !p.isJuniorHigh).map((p) => p.slug),
      ...gradeItems,
      ...otherItems,
      ...pages.filter((p) => p.isJuniorHigh).map((p) => p.slug),
    ],
  };
}


// 移転前のパス（/manabi-commons/…）を開いても、開発サーバーでは今のパスへ送る。公開サイトの転送は GitHub Pages が行う。
const redirectOldBasePath = {
  name: "redirect-old-base-path",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const match = req.url?.match(/^\/manabi-commons(?:\/+(.*)|(\?.*)?)$/);
      if (!match) return next();
      res.writeHead(302, { Location: `/${match[1] ?? match[2] ?? ""}` });
      res.end();
    });
  },
};

export default defineConfig({
  site: "https://manabi.geeknees.com/",
  base: "/",
  vite: { plugins: [redirectOldBasePath] },
  // 日本語の文で「**子葉（しよう）**といいます」のような太字が記号のまま出ないようにする（src/lib/remark-cjk-strong.mjs）
  // .mdx も extendMarkdownConfig でこの processor の remarkPlugins を受け取る。
  markdown: {
    processor: unified({ remarkPlugins: [remarkCjkStrong] }),
  },
  integrations: [
    starlight({
      title: "まなびコモンズ",
      description: "小中高生のための無料教科書",
      locales: {
        root: {
          label: "日本語",
          lang: "ja",
        },
      },
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/kotowari-modoki/manabi-commons",
        },
      ],
      components: {
        Head: "./src/components/overrides/Head.astro",
        PageTitle: "./src/components/overrides/PageTitle.astro",
        SiteTitle: "./src/components/overrides/SiteTitle.astro",
      },
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        {
          label: "学びのガイド",
          items: [{ autogenerate: { directory: "school-guide" } }],
        },
        subjectGroup("算数・数学", ["math"]),
        subjectGroup("国語", ["japanese"], { folderGroups: { "漢字ドリル": /-kanji-/ } }),
        subjectGroup("理科", ["science"]),
        subjectGroup("社会", ["social"]),
        subjectGroup("外国語", ["english"]),
        subjectGroup("音楽", ["music"]),
        subjectGroup("図工・アート", ["art"]),
        subjectGroup("体育", ["physical-education"]),
        subjectGroup("家庭科", ["home-economics"]),
        subjectGroup("道徳", ["moral-education"]),
        subjectGroup("特別活動・総合的な学習の時間", ["special-activities", "integrated-studies"]),
        {
          label: "まなびコモンズ Lab",
          items: [{ autogenerate: { directory: "lab" } }],
        },
        {
          label: "おうちの方へ",
          items: [{ autogenerate: { directory: "parent-guide" } }],
        },
        {
          label: "AIゼミ（実験PoC）",
          collapsed: true,
          items: [
            "ai-zemi",
            "ai-zemi/day-1-foundations",
            "ai-zemi/unit-logic-puzzle",
            "ai-zemi/unit-prompt-design",
            "ai-zemi/unit-words-3",
            "ai-zemi/unit-words-4",
            "ai-zemi/unit-words-5",
            "ai-zemi/unit-words-5-speed",
            "ai-zemi/unit-words-6",
            "ai-zemi/unit-words-6-fraction",
            "ai-zemi/unit-reading-story",
            "ai-zemi/unit-reading-explain",
            "ai-zemi/day-2-ai-detective",
            "ai-zemi/unit-graph-detective",
            "ai-zemi/unit-source-check",
            "ai-zemi/unit-research-skills",
            "ai-zemi/day-3-world-simulator",
            "ai-zemi/unit-eco-power-lab",
            "ai-zemi/unit-ecosystem-lab",
            "ai-zemi/unit-garden-lab",
            "ai-zemi/unit-lever-lab",
            "ai-zemi/unit-town-systems-lab",
            "ai-zemi/unit-pattern-lab",
            "ai-zemi/day-4-real-world",
            "ai-zemi/unit-hypothesis-lab",
            "ai-zemi/unit-design-solution",
            "ai-zemi/unit-adult-check",
            "ai-zemi/day-5-future-news",
            "ai-zemi/unit-real-news-1",
            "ai-zemi/unit-real-news-2",
            "ai-zemi/unit-future-report",
            "ai-zemi/unit-real-news-3",
            "ai-zemi/unit-real-news-4",
            "ai-zemi/parent-guide",
          ],
        },
        {
          label: "このサイトについて",
          items: [{ autogenerate: { directory: "about" } }],
        },
      ],
      head: [
        {
          tag: "script",
          attrs: { src: "/analytics.js", defer: true },
        },
        {
          tag: "meta",
          attrs: {
            name: "google-site-verification",
            content: "ysuEj023oFjddObiBNrkXRESp6QvqewPEAm0d0Ak61c",
          },
        },
        {
          tag: "meta",
          attrs: { property: "og:locale", content: "ja_JP" },
        },
        {
          tag: "link",
          attrs: { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
        },
        {
          tag: "link",
          attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        },
        {
          tag: "link",
          attrs: {
            rel: "alternate",
            type: "text/plain",
            href: "/llms.txt",
            title: "LLMs.txt",
          },
        },
      ],
      editLink: {
        baseUrl: "https://github.com/kotowari-modoki/manabi-commons/edit/main/",
      },
    }),
  ],
});
