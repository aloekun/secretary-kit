// 週次レポート（F-15）。PR ごとの記録から、その週と累計の集計と、その週の PR の一覧を Markdown にする
import type { PrRecord } from "./metrics-core.ts";
import { jstDay, render, summarize } from "./metrics-summary.ts";

const DAY = 86_400_000;

const stateName: Record<PrRecord["state"], string> = {
  merged: "マージ",
  open: "開いている",
  closed: "閉じた",
  blocked: "止めた",
};

const fmt = (v: number | null): string => (v === null ? "-" : v.toFixed(1));

/** today（日本時間の日付）の前の 7 日間を「この週」とする */
export function weeklyReport(records: PrRecord[], today: string): string {
  const end = Date.parse(`${today}T00:00:00Z`);
  const from = new Date(end - 7 * DAY).toISOString().slice(0, 10);
  const last = new Date(end - DAY).toISOString().slice(0, 10);
  // 累計もこの週も、レポートを作る日（today）の PR は入れない
  const upToLast = records.filter((r) => jstDay(r.createdAt) <= last);
  const week = upToLast.filter((r) => jstDay(r.createdAt) >= from);
  // 日本時間の last の日の正午。summarize は日本時間の日付で数える
  const lastNoon = new Date(end - DAY / 2 - 9 * 3_600_000).toISOString();
  const rows = week.map((r) => {
    const gaps = r.judgmentGaps > 0 ? String(r.judgmentGaps) : "-";
    return `| #${String(r.number)} | ${r.item ?? "-"} | ${stateName[r.state]}${r.stopped && r.state !== "blocked" ? "（一度止めた）" : ""} | ${fmt(r.leadHours)} | ${fmt(r.runMinutes)} | ${String(r.findings.length)} | ${gaps} |`;
  });
  return [
    `# 週次レポート ${today}`,
    "",
    `対象: ${from} から ${last}（日本時間）の自動ループの PR。\`pnpm metrics --report\` で作った。`,
    "",
    "## この週",
    "",
    render(summarize(week, lastNoon, from)),
    "",
    "## 累計",
    "",
    render(summarize(upToLast, lastNoon)),
    "",
    "## この週の PR",
    "",
    ...(rows.length === 0
      ? ["なし"]
      : [
          "| PR | 項目 | 状態 | マージまで（時間） | 1 回分（分） | 指摘 | 判定のずれ |",
          "| --- | --- | --- | --- | --- | --- | --- |",
          ...rows,
        ]),
    "",
  ].join("\n");
}
