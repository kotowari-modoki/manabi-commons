// ABOUTME: AI クローラー・LLM 向けのサイト目次（llms.txt）をビルド時に生成する Astro エンドポイントです。
// ABOUTME: docs コレクションから下書きを除いた公開教材をカテゴリ別に一覧化します。
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { buildLlmsTxt } from "../scripts/seo";

export const GET: APIRoute = async () => {
  const docs = await getCollection("docs");
  const body = buildLlmsTxt(
    docs.map((doc) => ({
      id: doc.id,
      title: doc.data.title,
      description: doc.data.description,
      draft: doc.data.draft,
    }))
  );

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
