import { describe, expect, it } from "vitest";
import {
  countJudgments,
  parseReview,
  toRecord,
  type PrInput,
} from "./metrics-core.ts";

const review = `<!-- loop-review:v1 -->

## レビュー結果

- レビュー: 2 回（再レビューの範囲: abc1234..def5678）
- CodeRabbit: reviewed

| 回  | 難易度 | 場所        | 指摘 | 対応               | 理由 |
| --- | ------ | ----------- | ---- | ------------------ | ---- |
| 1   | 中     | src/a.ts:10 | 境界 | 直した（abc1234）  | 再現した |
| 1, CR | 中   | src/b.ts:3  | 例外 | 見送った           | 起きない |
| CR  | 低     | src/c.ts:1  | 命名 | 直した（def5678）  | 低 |

### 提案

- なし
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

describe("parseReview", () => {
  it("CodeRabbit の結果と、表の行ごとの難易度と対応を読む", () => {
    expect(parseReview(review)).toEqual({
      coderabbit: "reviewed",
      findings: [
        { difficulty: "中", action: "fixed" },
        { difficulty: "中", action: "skipped" },
        { difficulty: "低", action: "fixed" },
      ],
    });
  });

  it("セルの中の \\| は区切りにしない", () => {
    const body =
      "| 回 | 難易度 | 場所 | 指摘 | 対応 | 理由 |\n| --- | --- | --- | --- | --- | --- |\n| 1 | 中 | a.ts:1 | `string \\| null` を返す | 直した | 再現した |\n";
    expect(parseReview(body).findings).toEqual([
      { difficulty: "中", action: "fixed" },
    ]);
  });

  it("「指摘なし」なら指摘は 0 件", () => {
    const body =
      "<!-- loop-review:v1 -->\n\n- CodeRabbit: no_findings\n\n指摘なし\n";
    expect(parseReview(body)).toEqual({
      coderabbit: "no_findings",
      findings: [],
    });
  });
});

describe("toRecord", () => {
  it("マージまでの時間と 1 回分の時間を出す", () => {
    const r = toRecord(base);
    expect(r).toMatchObject({
      item: "W-001",
      state: "merged",
      leadHours: 6,
      runMinutes: 30,
      changedLines: 25,
    });
  });

  it("止めた理由が書かれた開いている PR は止めた PR", () => {
    const r = toRecord({
      ...base,
      mergedAt: null,
      closedAt: null,
      body: "## 止めた理由\n\n高の指摘 1 件\n",
    });
    expect(r.state).toBe("blocked");
    expect(r.stopped).toBe(true);
    // 所有者が進めてマージした後も、止めた PR として残る
    expect(
      toRecord({ ...base, body: "## 止めた理由\n\n高の指摘 1 件\n" }),
    ).toMatchObject({ state: "merged", stopped: true });
    expect(r.leadHours).toBeNull();
  });

  it("雛形の説明コメントを残した「なし」は止めた PR ではない", () => {
    const r = toRecord({
      ...base,
      mergedAt: null,
      closedAt: null,
      body: "## 止めた理由\n\n<!-- 止めた回だけ書く。止めていなければ「なし」 -->\n\nなし\n",
    });
    expect(r.state).toBe("open");
  });

  it("マージせずに閉じた PR と、レビュー結果の無い PR", () => {
    const r = toRecord({ ...base, mergedAt: null, review: null });
    expect(r).toMatchObject({
      state: "closed",
      runMinutes: null,
      findings: [],
    });
  });
});

describe("判定のずれ", () => {
  const judgment = `<!-- loop-judgment:v1 -->

## 判定のずれ

| 指摘 | ループの判定 | 所有者の判断 | 理由 |
| ---- | ------------ | ------------ | ---- |
| a.ts:10 の境界 | 中、見送った | 中、直す | 起きる |
| \`string \\| null\` の扱い | 高、止めた | 中、直す | 局所的 |
`;

  it("表の行を数える", () => {
    expect(countJudgments(judgment)).toBe(2);
  });

  it("PR ごとの記録に件数を入れる", () => {
    expect(toRecord({ ...base, judgments: [judgment] }).judgmentGaps).toBe(2);
    expect(toRecord(base).judgmentGaps).toBe(0);
  });
});
