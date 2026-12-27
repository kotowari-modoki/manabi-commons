// ABOUTME: frontmatter の published と updated から、見出し下に並べる日付を作ります。
// ABOUTME: 日付は書いた日のまま出すためにUTCで読み、前後が逆の日付はビルドで止めます。

export interface PageDate {
  label: '公開日' | '更新日';
  iso: string;
  text: string;
}

function toPageDate(label: PageDate['label'], date: Date): PageDate {
  return {
    label,
    iso: date.toISOString().slice(0, 10),
    text: `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`,
  };
}

export function getPageDates({ published, updated }: { published?: Date; updated?: Date }): PageDate[] {
  if (!published) {
    if (updated) throw new Error('updated を書くページには published も書いてください。');
    return [];
  }
  if (updated && updated < published) {
    throw new Error('updated は published と同じ日か、それよりあとの日にしてください。');
  }

  const dates = [toPageDate('公開日', published)];
  if (updated && updated > published) dates.push(toPageDate('更新日', updated));
  return dates;
}
