// ABOUTME: AI クローラー・LLM 向けの全文テキスト（llms-full.txt）をビルド時に生成する Astro エンドポイントです。
// ABOUTME: docs コレクションから下書きを除いた全教材の本文を Markdown 形式で連結します。
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { buildLlmsFullTxt } from "../scripts/seo";

export const GET: APIRoute = async () => {
  const docs = await getCollection("docs");
  const body = buildLlmsFullTxt(
    docs.map((doc) => ({
      id: doc.id,
      title: doc.data.title,
      description: doc.data.description,
      draft: doc.data.draft,
      body: doc.body,
    }))
  );

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
