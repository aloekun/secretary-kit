import { describe, expect, it } from "vitest";
import type { PrRecord } from "./metrics-core.ts";
import { weeklyReport } from "./metrics-report.ts";

const record = (number: number, createdAt: string): PrRecord => ({
  number,
  item: `W-${String(number).padStart(3, "0")}`,
  state: "merged",
  stopped: false,
  createdAt,
  leadHours: 2,
  runMinutes: 4,
  changedLines: 30,
  changedFiles: 3,
  ci: "success",
  coderabbit: "no_findings",
  findings: [],
  judgmentGaps: 0,
});

describe("weeklyReport", () => {
  // 2026-12-28（月）に作るレポートの「この週」は、日本時間の 12-21 から 12-27
  const records = [
    record(1, "2026-12-20T14:00:00Z"), // 日本時間 12-20 23:00。週の外
    record(2, "2026-12-20T16:00:00Z"), // 日本時間 12-21 01:00。週の中
    { ...record(3, "2026-12-27T14:00:00Z"), stopped: true }, // 日本時間 12-27 23:00
    record(4, "2026-12-27T15:30:00Z"), // 日本時間 12-28 00:30。週の外
  ];
  const report = weeklyReport(records, "2026-12-28");

  it("日本時間の前の 7 日間の PR だけを、この週に数える", () => {
    expect(report).toContain("対象: 2026-12-21 から 2026-12-27");
    expect(report).toContain("自動ループの PR 2 件（7 日間）");
    expect(report).toContain("| 1 日 1 サイクルの達成率 | 2 / 7（29%） |");
    expect(report).not.toContain("| #1 |");
    expect(report).not.toContain("| #4 |");
  });

  it("累計は前日までの PR で数え、PR の一覧に一度止めた印を付ける", () => {
    // #4 はレポートを作る日の PR なので、累計にも入れない
    expect(report).toContain("自動ループの PR 3 件（8 日間）");
    expect(report).toContain("| #3 | W-003 | マージ（一度止めた） |");
  });

  it("その週に PR が無ければ一覧は「なし」", () => {
    expect(weeklyReport([], "2026-12-28")).toContain("## この週の PR\n\nなし");
  });
});
