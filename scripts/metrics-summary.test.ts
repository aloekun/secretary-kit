import { describe, expect, it } from "vitest";
import { toRecord, type PrInput } from "./metrics-core.ts";
import { median, render, summarize } from "./metrics-summary.ts";

const review = `<!-- loop-review:v1 -->

- CodeRabbit: reviewed

| 回  | 難易度 | 場所        | 指摘 | 対応              | 理由     |
| --- | ------ | ----------- | ---- | ----------------- | -------- |
| 1   | 中     | src/a.ts:10 | 境界 | 直した（abc1234） | 再現した |
| 1, CR | 中   | src/b.ts:3  | 例外 | 見送った          | 起きない |
| CR  | 低     | src/c.ts:1  | 命名 | 直した（def5678） | 低       |
`;

const base: PrInput = {
  number: 12,
  branch: "loop/W-001",
  body: "## 止めた理由\n\nなし\n",
  createdAt: "2026-12-24T00:00:00Z",
  mergedAt: "2026-12-24T06:00:00Z",
  closedAt: "2026-12-24T06:00:00Z",
  additions: 20,
  deletions: 5,
  changedFiles: 3,
  firstCommitAt: "2026-12-24T00:00:00Z",
  review: { body: review, at: "2026-12-24T00:30:00Z" },
  judgments: [],
  ci: "success",
};

describe("summarize と render", () => {
  it("日本時間の日付で 1 日 1 サイクルの達成率を数える", () => {
    const records = [
      toRecord(base),
      // 日本時間では 12-25 の 0 時 30 分
      toRecord({ ...base, number: 13, createdAt: "2026-12-24T15:30:00Z" }),
    ];
    const s = summarize(records, "2026-12-26T03:00:00Z");
    expect(s).toMatchObject({
      days: 3,
      cycleDays: 2,
      merged: 2,
      mid: 4,
      midSkipped: 2,
    });
    const table = render(s);
    expect(table).toContain("| 1 日 1 サイクルの達成率 | 2 / 3（67%） |");
    expect(table).toContain("| 指摘の件数（高 / 中 / 低） | 0 / 4 / 2 |");
    expect(table).toContain("| 何もしなかった回の数 | 未計測 |");
  });

  it("止めた回数は、止めた後にマージした PR も数える", () => {
    const stopped = toRecord({
      ...base,
      body: "## 止めた理由\n\n高の指摘 1 件\n",
    });
    const s = summarize([stopped, toRecord(base)], "2026-12-24T12:00:00Z");
    expect(s).toMatchObject({ blocked: 0, stopped: 1 });
    expect(render(s)).toContain("| 止めた回数（人が介入した回数） | 1 |");
  });

  it("PR が無ければ割合は「-」", () => {
    expect(render(summarize([], "2026-12-24T00:00:00Z"))).toContain(
      "| マージ率（マージ / 閉じた PR） | - |",
    );
  });

  it("中央値", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
