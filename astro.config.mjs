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
      defaultLocale: "root",
      locales: {
        root: {
          label: "日本語",
          lang: "ja",
        },
      },
      components: {
        Head: "./src/components/Head.astro",
      },
      head: [
        {
          tag: "meta",
          attrs: { property: "og:locale", content: "ja_JP" },
        },
        {
          tag: "meta",
          attrs: {
            property: "og:image",
            content: "https://kotowari-modoki.github.io/manabi-commons/og-image.png",
          },
        },
        {
          tag: "meta",
          attrs: { property: "og:image:width", content: "1200" },
        },
        {
          tag: "meta",
          attrs: { property: "og:image:height", content: "630" },
        },
        {
          tag: "meta",
          attrs: {
            property: "og:image:alt",
            content: "まなびコモンズ — 小学生・中学生のための無料教科書サイト",
          },
        },
        {
          tag: "meta",
          attrs: {
            name: "twitter:image",
            content: "https://kotowari-modoki.github.io/manabi-commons/og-image.png",
          },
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
      // logo: {
      //   src: "./public/logo.svg",
      // },
      //
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/kotowari-modoki/manabi-commons",
        },
      ],
      sidebar: [
        {
          label: "算数・数学",
          autogenerate: { directory: "math" },
        },
        {
          label: "国語",
          autogenerate: { directory: "japanese" },
        },
        {
          label: "理科",
          autogenerate: { directory: "science" },
        },
        {
          label: "社会",
          autogenerate: { directory: "social" },
        },
        {
          label: "外国語",
          autogenerate: { directory: "english" },
        },
        {
          label: "図工・アート",
          autogenerate: { directory: "art" },
        },
        {
          label: "学びのガイド",
          autogenerate: { directory: "school-guide" },
        },
        {
          label: "このサイトについて",
          autogenerate: { directory: "about" },
        },
      ],
      // customCss: ["./src/styles/custom.css"],
      editLink: {
        baseUrl: "https://github.com/kotowari-modoki/manabi-commons/edit/main/",
      },
    }),
  ],
});
