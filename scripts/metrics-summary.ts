// 計測（F-10）の全体の集計と、その Markdown の表。scripts/metrics.ts から使う
import type { PrRecord } from "./metrics-core.ts";

const hours = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / 3_600_000;

export function median(values: number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? hi : ((sorted[mid - 1] ?? 0) + hi) / 2;
}

/** 日本時間の日付（YYYY-MM-DD） */
export const jstDay = (iso: string): string =>
  new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);

export interface Summary {
  prs: number;
  days: number;
  cycleDays: number;
  merged: number;
  closed: number;
  open: number;
  blocked: number;
  stopped: number;
  judgmentGaps: number;
  leadHoursMedian: number | null;
  runMinutesMedian: number | null;
  changedLinesMedian: number | null;
  ciSuccess: number;
  ciKnown: number;
  findings: Record<string, number>;
  midSkipped: number;
  mid: number;
}

/** from（日本時間の日付）を渡すと、日数をその日から数える。渡さなければ最初の PR の日から */
export function summarize(
  records: PrRecord[],
  now: string,
  from?: string,
): Summary {
  const firstDay = from ?? records.map((r) => jstDay(r.createdAt)).sort()[0];
  const days =
    firstDay === undefined
      ? 0
      : Math.round(
          hours(`${firstDay}T00:00:00Z`, `${jstDay(now)}T00:00:00Z`) / 24,
        ) + 1;
  const count = (state: PrRecord["state"]): number =>
    records.filter((r) => r.state === state).length;
  const all = records.flatMap((r) => r.findings);
  const findings: Record<string, number> = {};
  for (const f of all)
    findings[f.difficulty] = (findings[f.difficulty] ?? 0) + 1;
  const mid = all.filter((f) => f.difficulty === "中");
  const known = records.filter((r) => r.ci === "success" || r.ci === "failure");
  const nums = (pick: (r: PrRecord) => number | null): number[] =>
    records.map(pick).filter((v): v is number => v !== null);
  return {
    prs: records.length,
    days,
    cycleDays: new Set(records.map((r) => jstDay(r.createdAt))).size,
    merged: count("merged"),
    closed: count("closed"),
    open: count("open"),
    blocked: count("blocked"),
    stopped: records.filter((r) => r.stopped).length,
    judgmentGaps: records.reduce((n, r) => n + r.judgmentGaps, 0),
    leadHoursMedian: median(nums((r) => r.leadHours)),
    runMinutesMedian: median(nums((r) => r.runMinutes)),
    changedLinesMedian: median(nums((r) => r.changedLines)),
    ciSuccess: known.filter((r) => r.ci === "success").length,
    ciKnown: known.length,
    findings,
    midSkipped: mid.filter((f) => f.action === "skipped").length,
    mid: mid.length,
  };
}

const fmt = (v: number | null, digits = 1): string =>
  v === null ? "-" : v.toFixed(digits);
const rate = (n: number, d: number): string =>
  d === 0
    ? "-"
    : `${String(n)} / ${String(d)}（${((n / d) * 100).toFixed(0)}%）`;

/** 集計を Markdown の表にする。GitHub に記録が無い指標は「未計測」と書く */
export function render(s: Summary): string {
  const f = (d: string): string => String(s.findings[d] ?? 0);
  const rows: [string, string][] = [
    ["1 日 1 サイクルの達成率", rate(s.cycleDays, s.days)],
    ["マージ率（マージ / 閉じた PR）", rate(s.merged, s.merged + s.closed)],
    ["マージまでの時間（中央値、時間）", fmt(s.leadHoursMedian)],
    [
      "未承認の PR（開いている / 止めた）",
      `${String(s.open)} / ${String(s.blocked)}`,
    ],
    ["何もしなかった回の数", "未計測"],
    ["PR の変更行数（中央値）", fmt(s.changedLinesMedian, 0)],
    ["CI の成功率", rate(s.ciSuccess, s.ciKnown)],
    ["テストのカバレッジ、マージ後の差し戻し", "未計測"],
    ["指摘の件数（高 / 中 / 低）", `${f("高")} / ${f("中")} / ${f("低")}`],
    ["中で見送った割合", rate(s.midSkipped, s.mid)],
    ["止めた回数（人が介入した回数）", String(s.stopped)],
    ["判定がずれた件数", String(s.judgmentGaps)],
    ["1 回分の時間（中央値、分）", fmt(s.runMinutesMedian)],
    ["利用枠の消費、エラーの件数", "未計測"],
  ];
  return [
    `自動ループの PR ${String(s.prs)} 件（${String(s.days)} 日間）`,
    "",
    "| 指標 | 値 |",
    "| --- | --- |",
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
  ].join("\n");
}
