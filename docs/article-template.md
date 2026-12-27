# 教材ページ作成テンプレート

下の見出しは、教材に入れる要素の一覧です。本文の見出しの文言は、子どもが読んで意味を取りやすい言葉に変えてかまいません。ページ名は Starlight が大見出し（H1）として出すので、本文に `#` の見出しは書きません。

## 対象

- 学年:
- 教科:
- 単元:
- 学習指導要領との対応:

## このページで学ぶこと

## まず例から考える

## やさしい説明

## 例題

算数などの練習は、見出しを「自分でやってみよう」にし、答えは `<details><summary>答えと考え方</summary>` で折りたたみます。`<summary>` の中にはルビを付けません（上の学年の漢字はひらがなにします）。

## 解き方

## よくあるつまずき（任意）

## まとめ（任意）

「よくあるつまずき」と「まとめ」は任意です。説明や答えの解説の中でつまずきに触れている場合や、ページが短く要点がすぐ見える場合は、節として立てなくてかまいません。既存のページへ一括で足す必要もありません。

## 参考にした資料

本文に節を立てる場合、見出しは「参考にした資料」にそろえます。frontmatter の `review.source_ref` にも同じ資料を書きます。

## 編集メモ

- AI process:
- confidence:
- review_needed:
- related_pages:
- update_note:

## 公開日と更新日の frontmatter

```yaml
published: 2026-12-27 # 公開する日
# updated: 説明・問題・答えを変えたときだけ、その日を書く
```

書き方は[コンテンツ作成ガイド](content-authoring.md)の「公開日と更新日」を見てください。

## optional frontmatter

```yaml
learning_context:
  grade: # 小学4年 / 小学5〜6年 の形（gotchas.md を参照）
  subject:
  unit:
  curriculum_ref:
  prerequisite:

review:
  source_ref:
  ai_process:
    - structure
    - rewrite
    - fact_check
  confidence: medium
  human_review: required
  safety_review: required
  age_level_review: required

content_status:
  claim_status: tentative
  related_pages:
  update_note:
```
