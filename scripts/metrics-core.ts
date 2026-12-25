// 計測（F-10）の集計。GitHub から集めた自動ループの PR を、PR ごとの記録と全体の集計にする
// 入出力を持たない部分だけをここに置き、scripts/metrics.ts から使う

export interface PrInput {
  number: number;
  branch: string;
  body: string;
  createdAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  firstCommitAt: string | null;
  review: { body: string; at: string } | null;
  /** 判定のずれのコメント（1 行目が <!-- loop-judgment:v1 -->）の本文 */
  judgments: string[];
  ci: "success" | "failure" | "pending" | null;
}

export type Action = "fixed" | "skipped" | "stopped" | "other";

export interface Finding {
  difficulty: string;
  action: Action;
}

export interface PrRecord {
  number: number;
  item: string | null;
  state: "merged" | "open" | "closed" | "blocked";
  /** 一度でも止めた PR（マージや取り下げの後も残る。止めた回数に数える） */
  stopped: boolean;
  createdAt: string;
  leadHours: number | null;
  runMinutes: number | null;
  changedLines: number;
  changedFiles: number;
  ci: PrInput["ci"];
  coderabbit: string | null;
  findings: Finding[];
  /** 所有者の判断とずれた判定の件数（F-14） */
  judgmentGaps: number;
}

const hours = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / 3_600_000;

function toAction(text: string): Action {
  if (text.startsWith("直した")) return "fixed";
  if (text.startsWith("見送")) return "skipped";
  if (text.startsWith("止め")) return "stopped";
  return "other";
}

/** レビュー結果のコメント（1 行目が <!-- loop-review:v1 -->）の CodeRabbit の結果と表を読む */
export function parseReview(body: string): {
  coderabbit: string | null;
  findings: Finding[];
} {
  const coderabbit = /^- CodeRabbit:\s*(.+)$/m.exec(body)?.[1]?.trim() ?? null;
  const findings: Finding[] = [];
  for (const line of body.split("\n")) {
    // セルの中の `\|` は区切りではない（GitHub の表の書き方）
    const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
    // | 回 | 難易度 | 場所 | 指摘 | 対応 | 理由 | を分けると、前後の空を含めて 8 個になる
    if (cells.length !== 8) continue;
    const [, round, difficulty, , , action] = cells;
    if (round === undefined || difficulty === undefined) continue;
    if (round === "回" || /^-+$/.test(round)) continue;
    findings.push({ difficulty, action: toAction(action ?? "") });
  }
  return { coderabbit, findings };
}

/** 判定のずれのコメントの表の行（見出しと区切りを除く）を数える */
export function countJudgments(body: string): number {
  return body
    .split("\n")
    .map((line) => line.split(/(?<!\\)\|/).map((c) => c.trim()))
    .filter(
      (c) => c.length === 6 && c[1] !== "指摘" && !/^-+$/.test(c[1] ?? ""),
    ).length;
}

/** PR の本文の「止めた理由」の節が「なし」以外なら止めた PR */
function isBlocked(body: string): boolean {
  // 雛形の説明コメント（<!-- -->）は除いて見る
  const m = /^## 止めた理由\s*\n+([^\n]*)/m.exec(
    body.replace(/<!--[\s\S]*?-->\s*/g, ""),
  );
  return m?.[1] !== undefined && m[1].trim() !== "" && m[1].trim() !== "なし";
}

export function toRecord(pr: PrInput): PrRecord {
  const review = pr.review ? parseReview(pr.review.body) : null;
  const state =
    pr.mergedAt !== null
      ? "merged"
      : pr.closedAt !== null
        ? "closed"
        : isBlocked(pr.body)
          ? "blocked"
          : "open";
  return {
    number: pr.number,
    item: /^loop\/(W-\d{3})$/.exec(pr.branch)?.[1] ?? null,
    state,
    stopped: isBlocked(pr.body),
    createdAt: pr.createdAt,
    leadHours: pr.mergedAt === null ? null : hours(pr.createdAt, pr.mergedAt),
    runMinutes:
      pr.firstCommitAt !== null && pr.review !== null
        ? hours(pr.firstCommitAt, pr.review.at) * 60
        : null,
    changedLines: pr.additions + pr.deletions,
    changedFiles: pr.changedFiles,
    ci: pr.ci,
    coderabbit: review?.coderabbit ?? null,
    findings: review?.findings ?? [],
    judgmentGaps: pr.judgments.reduce((n, b) => n + countJudgments(b), 0),
  };
}
