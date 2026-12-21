# 人間レビューの進め方（案）

> この文書は T341 の案です（2026-12-22 作成）。決まるまでは、いまの運用（全ページ `human_review: required` のまま公開）を続けます。

## いまの状態（2026-12-22、main）

- 教材ページは363ページあります。362ページが `human_review: required`、1ページは review がありません。`completed` は0ページです。
- `safety_review: required` は254ページです。
- `claim_status` は342ページが `tentative` で、21ページには値がありません。
- review の値は frontmatter にあるだけで、画面には出ていません。読者からは、どのページが確認済みかは見えません。

全部を一度に見るのは無理なので、**子どもがまねして体を動かすページ**から順に見ます。

## 進め方の決まり（案）

### 1. 3つの印を、分けて完了にしてよい

| 印 | 見る人 | 完了にしてよい条件 |
| --- | --- | --- |
| `safety_review` | 教員・保護者など、子どもの活動を見たことのある人 | 下の「安全」の項目をすべて確かめた |
| `age_level_review` | 対象学年の子に教えた経験のある人 | 下の「学年」の項目をすべて確かめた |
| `human_review` | 教科の内容が分かる人 | 「事実」「問題と答え」を含む全項目を確かめ、上の2つも完了している |

- 安全だけ先に見終えたページは、`safety_review: completed` にして、`human_review` は `required` のまま残せます。
- `human_review: completed` にしたら、`content_status.claim_status` を `reviewed` にします。
- 直すところが見つかったら、`claim_status: needs_revision` にします。update_note に、何がおかしいかを書きます。

### 2. 記録の残し方

いまのスキーマには、だれがいつ見たかを書く欄がありません。当面は次の2つで残します。

- `content_status.update_note` に「2026-MM-DD：〇〇の観点で人が確認し、safety_review を completed にした（確認者のイニシャル）」と書き足す。
- 変更は1回のレビューごとに PR にまとめる。PR には、見たページの一覧と、見られなかった点を書く。

`review.reviewed_by` / `review.reviewed_at` の欄をスキーマに足す案もあります。ただ、`src/content.config.ts` の変更になるので、別に決めます。

### 3. 1ページで確かめること

`docs/source-and-review-policy.md` の「レビュー観点」を、次のように具体的にします。

- **安全**
  - 火・刃物・薬品・電気・水・高い所を使う場面に、大人の付きそいと、してはいけないことが書いてある。
  - 家でまねできる書き方の手順に、危ない省略がない。
  - 体調・アレルギー・家庭の事情で参加できない子への別の道がある。
  - ネットの活動に、個人情報を入れない注意がある。
- **事実**
  - 出典（`review.source_ref` と本文の参考の節）を開いて、本文の数字・年・用語と合っている。
  - 古くなる数字には、何年の値かが書いてある。
- **学年**
  - 語彙・ルビ・文の長さが対象学年に合っている（ルビは `gotchas.md` の方針に従う）。
- **問題と答え**
  - 例題・練習と、答え・解説が合っている。
  - 答えが一つに決まらない問いを、一つの正解として扱っていない。
- **かたより**
  - 特定の家庭・地域・立場を悪く見せていない。
  - 意見が分かれることを断定していない。

## 見る順番（案）

### 第1波　けが・やけど・事故につながる実験と運動（43ページ）

**1a　火・薬品・電気・水・調理（いちばん先、20ページ）**

- 理科（14ページ）
  - `science/grade-6/combustion.md`
  - `science/grade-6/solutions.md`
  - `science/grade-6/plant-transport.md`
  - `science/grade-5/dissolving.md`
  - `science/grade-4/states-of-water.md`
  - `science/grade-4/heat.md`
  - `science/grade-3/circuits.md`
  - `science/grade-4/current.md`
  - `science/grade-5/electromagnet.md`
  - `science/grade-6/electricity.md`
  - `science/grade-3/light.md`（太陽の光を集める）
  - `science/grade-6/moon-phases.md`、`science/grade-3/shadows.md`（太陽を見ない）
  - `science/grade-5/rivers.md`（増水した川）
- 家庭科（4ページ）
  - `home-economics/grade-5-6/cooking.md`
  - `home-economics/grade-5-6/rice-and-soup.md`
  - `home-economics/grade-5-6/sewing.md`
  - `home-economics/grade-5-6/cleaning.md`（洗剤）
- 水泳（2ページ）
  - `physical-education/grade-3-4/swimming.md`
  - `physical-education/grade-5-6/swimming.md`

**1b　器械運動・用具・工作（23ページ）**

- 体育
  - 跳び箱：`physical-education/grade-3-4/vault.md`、`grade-5-6/vault.md`
  - マット・鉄棒：`grade-5-6/apparatus-sequences.md`、`mat-undou.md`、`tetsubo-kihon.md`、`sakaagari-no-kotsu.md`
  - 跳ぶ運動：`grade-3-4/jumping.md`、`grade-5-6/jumping.md`
  - そのほか：`grade-3-4/body-movement.md`、`grade-5/injury-prevention.md`、`hajimete-no-jitensha-renshu.md`、`undokai-chokuzen-zenjitsu.md`
- 図工
  - `art/home-art-activities.md`
  - `art/parent-prep-guide.md`
  - `art/grade-5-6/functional-craft.md`
  - `art/grade-5-6/sculpture.md`
  - `art/grade-3-4/printmaking.md`
  - `art/paper-light-window.md`
  - `art/pop-up-town-card.md`
- 理科の野外観察
  - `science/grade-6/geology.md`
  - `science/caterpillar-butterfly-observation.md`
  - `science/grade-5/fish-eggs.md`
- 家庭科：`home-economics/grade-5-6/practice.md`

### 第2波　災害・健康・ネットの判断（約18ページ）

- 災害・防犯
  - `social/grade-4/disasters.md`
  - `social/grade-4/hazard-maps.md`
  - `social/grade-5/national-disasters.md`
  - `social/grade-3/local-safety.md`
  - `science/grade-5/forecasts.md`（台風への備え）
- 体と心
  - `physical-education/grade-6/disease-prevention.md`
  - `physical-education/grade-6/public-health.md`（薬物）
  - `physical-education/grade-5/mental-health.md`
  - `physical-education/grade-4/growth.md`
  - `physical-education/grade-3/healthy-life.md`
  - `science/grade-5/human-development.md`
- ネット・相談
  - `special-activities/grade-3-6/before-sharing.md`
  - `special-activities/grade-3-6/asking-for-help.md`
  - `japanese/grade-5-6/online-sources.md`
  - `integrated-studies/grade-3-6/search-words.md`
  - `school-guide/self-study-notebook-guide.mdx`（生成AIの使い方）
  - `school-guide/research-path.md`

### 第3波　事実の正確さが大事な社会と道徳（39ページ）

- 歴史（11ページ）
  - `social/grade-6/early-japan.md`
  - `social/grade-6/ancient-state.md`
  - `social/grade-6/court-culture.md`
  - `social/grade-6/samurai.md`
  - `social/grade-6/unification.md`
  - `social/grade-6/edo.md`
  - `social/grade-6/meiji.md`
  - `social/grade-6/modern-conflicts.md`
  - `social/grade-6/postwar.md`
  - 公民と国際：`social/grade-6/international-cooperation.md`、`social/grade-6/world-cultures.md`
- 政治（2ページ）
  - `social/grade-6/constitution.md`
  - `social/grade-6/public-services.md`
- 国土・統計（5ページ）
  - `social/grade-5/national-land.md`（領土）
  - `social/grade-5/agriculture.md`（食料自給率）
  - `social/grade-5/pollution.md`
  - `social/grade-5/industry.md`
  - `social/grade-5/information-industry.md`
- 道徳：`moral-education/` の21ページ（価値のかたより）。この波の終わりに、まとめて読みます。

### 第4波　そのほか（約260ページ）

算数・国語・英語・音楽・漢字ドリルなどです。安全の心配は小さく、まちがいは「問題と答えの不一致」が主になります。そこで、次のように進めます。

- 単元のまとまりごとに、1ページずつ抜き出して見る。
- 先生や保護者から指摘が来たページは、先に見る。

## 決めてほしいこと

1. **だれが見るか。** 第1波を見られる人（教員経験者など）がいるか。いなければ、「保護者が読んで確かめた」でよいとするか。
2. **どれくらいの速さで進めるか。** たとえば週に10ページなら、第1波は1か月あまり、第3波までで3か月ほどかかります。
3. ~~印を分けて完了にしてよいか。~~ **決定（2026-12-22, masumi）：安全だけ先に完了にしてよい。** 第1波 1a の確認シートは `docs/review-sheets/safety-wave-1a.md`。
4. **記録の欄。** だれがいつ見たかを update_note の文で残すか、スキーマに欄を足すか。
5. **画面への表示。** 確認済みのページに「人が確認しました」と出すか。いまは画面に何も出ていません。
6. **AIゼミ（未公開）。** AIゼミを公開する条件として、どこまで見るか。たとえば、安全に関わる実験室と、外の資料を使うページだけを先に見る、など。
