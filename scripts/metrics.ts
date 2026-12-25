// 計測（F-10）。自動ループの PR（`loop/` のブランチ）を GitHub から集め、PR ごとの記録を
// local/metrics.json（Git の管理外）に書き、全体の集計を Markdown の表で出す
// 使い方: node scripts/metrics.ts / node scripts/metrics.ts --report reports/<日本時間の日付>.md（週次レポート、F-15）
// クラウドでは GraphQL を使う gh pr が拒否されるので、REST の gh api だけを使う
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseRepo } from "./coderabbit.ts";
import { toRecord, type PrInput } from "./metrics-core.ts";
import { weeklyReport } from "./metrics-report.ts";
import { jstDay, render, summarize } from "./metrics-summary.ts";

type Json = Record<string, unknown>;

function api(path: string): unknown {
  return JSON.parse(
    execFileSync("gh", ["api", "--paginate", "--slurp", path], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
}

/** --slurp はページの配列を返すので、1 つの配列にする */
const list = (path: string): Json[] =>
  (api(path) as unknown[][]).flat() as Json[];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : 0);

function ciOf(repo: string, sha: string): PrInput["ci"] {
  const pages = api(`repos/${repo}/commits/${sha}/check-runs?per_page=100`) as {
    check_runs: Json[];
  }[];
  const runs = pages.flatMap((p) => p.check_runs);
  if (runs.length === 0) return null;
  const ends = runs.map((r) => r.conclusion);
  if (ends.some((c) => c === null)) return "pending";
  const ok = ["success", "skipped", "neutral"];
  return ends.every((c) => ok.includes(str(c))) ? "success" : "failure";
}

const repo =
  parseRepo(
    execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }),
  ) ??
  (() => {
    throw new Error("origin の URL からリポジトリが分かりません");
  })();

const records = list(`repos/${repo}/pulls?state=all&per_page=100`)
  .filter((p) => str((p.head as Json).ref).startsWith("loop/"))
  .map((p) => {
    const n = num(p.number);
    const detail = api(`repos/${repo}/pulls/${String(n)}`) as Json[];
    const d = detail[0] ?? {};
    const commits = list(
      `repos/${repo}/pulls/${String(n)}/commits?per_page=100`,
    );
    const comments = list(
      `repos/${repo}/issues/${String(n)}/comments?per_page=100`,
    );
    const review = comments
      .filter((c) => str(c.body).startsWith("<!-- loop-review:v1 -->"))
      .at(-1);
    const judgments = comments
      .map((c) => str(c.body))
      .filter((b) => b.startsWith("<!-- loop-judgment:v1 -->"));
    const first = commits[0]?.commit as Json | undefined;
    const input: PrInput = {
      number: n,
      branch: str((p.head as Json).ref),
      body: str(p.body),
      createdAt: str(p.created_at),
      mergedAt: p.merged_at === null ? null : str(p.merged_at),
      closedAt: p.closed_at === null ? null : str(p.closed_at),
      additions: num(d.additions),
      deletions: num(d.deletions),
      changedFiles: num(d.changed_files),
      firstCommitAt: first ? str((first.committer as Json).date) : null,
      review: review
        ? { body: str(review.body), at: str(review.created_at) }
        : null,
      judgments,
      ci: ciOf(repo, str((p.head as Json).sha)),
    };
    return toRecord(input);
  })
  .sort((a, b) => a.number - b.number);

mkdirSync("local", { recursive: true });
writeFileSync("local/metrics.json", `${JSON.stringify(records, null, 2)}\n`);
console.log(render(summarize(records, new Date().toISOString())));
const [flag, out] = process.argv.slice(2);
if (flag === "--report" && out !== undefined) {
  writeFileSync(out, weeklyReport(records, jstDay(new Date().toISOString())));
  console.log(`週次レポートを ${out} に書いた`);
}
console.log("\nPR ごとの記録は local/metrics.json に書いた");
