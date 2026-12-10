// ABOUTME: Astro と Starlight のサイト設定をまとめる設定ファイルです。
// ABOUTME: サイドバーや編集リンクなど、公開サイト全体の基本動作を定義します。
// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://kotowari-modoki.github.io/",
  base: "/manabi-commons",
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
      },
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        {
          label: "学びのガイド",
          items: [{ autogenerate: { directory: "school-guide" } }],
        },
        {
          label: "算数・数学",
          items: [{ autogenerate: { directory: "math" } }],
        },
        {
          label: "国語",
          items: [
            "japanese",
            "japanese/grade-3-4/expository",
            "japanese/elementary-kanji-by-grade",
            {
              label: "3・4年生の国語",
              collapsed: true,
              items: [
                { autogenerate: { directory: "japanese/grade-3" } },
                { autogenerate: { directory: "japanese/grade-3-4" } },
              ],
            },
            {
              label: "3年生の漢字 水族館ドリル",
              collapsed: true,
              items: [
                { autogenerate: { directory: "japanese/grade-3-kanji-aquarium" } },
              ],
            },
            {
              label: "4年生の漢字 森の案内隊ドリル",
              collapsed: true,
              items: [
                { autogenerate: { directory: "japanese/grade-4-kanji-forest" } },
              ],
            },
            {
              label: "5年生の漢字 総復習ドリル（鉄道の旅）",
              collapsed: true,
              items: [
                { autogenerate: { directory: "japanese/grade-5-kanji-railway" } },
              ],
            },
            {
              label: "6年生の漢字 総復習ドリル ことばの博物館",
              collapsed: true,
              items: [
                { autogenerate: { directory: "japanese/grade-6-kanji-museum" } },
              ],
            },
            "japanese/hyakunin-isshu",
            "japanese/hyakunin-isshu-complete",
            {
              label: "5・6年生の国語",
              collapsed: true,
              items: [{ autogenerate: { directory: "japanese/grade-5-6" } }],
            },
            "japanese/junior-high-japanese-overview",
          ],
        },
        {
          label: "理科",
          items: [{ autogenerate: { directory: "science" } }],
        },
        {
          label: "社会",
          items: [{ autogenerate: { directory: "social" } }],
        },
        {
          label: "外国語",
          items: [{ autogenerate: { directory: "english" } }],
        },
        {
          label: "音楽",
          items: [{ autogenerate: { directory: "music" } }],
        },
        {
          label: "図工・アート",
          items: [{ autogenerate: { directory: "art" } }],
        },
        {
          label: "体育",
          items: [{ autogenerate: { directory: "physical-education" } }],
        },
        {
          label: "家庭科",
          items: [{ autogenerate: { directory: "home-economics" } }],
        },
        {
          label: "道徳",
          items: [{ autogenerate: { directory: "moral-education" } }],
        },
        {
          label: "特別活動・総合的な学習の時間",
          items: [
            { autogenerate: { directory: "special-activities" } },
            { autogenerate: { directory: "integrated-studies" } },
          ],
        },
        {
          label: "おうちの方へ",
          items: [{ autogenerate: { directory: "parent-guide" } }],
        },
        {
          label: "このサイトについて",
          items: [{ autogenerate: { directory: "about" } }],
        },
      ],
      head: [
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
          attrs: {
            rel: "alternate",
            type: "text/plain",
            href: "/manabi-commons/llms.txt",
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
