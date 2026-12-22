// CodeRabbit を起動して結果を待つ（F-13）。loop/RUN.md の「6. レビューを受ける」で使う
// 使い方: node scripts/coderabbit-wait.ts start <PR 番号>
//         node scripts/coderabbit-wait.ts wait <PR 番号> <start が出した時刻>
// クラウドでは GraphQL を使う gh pr が拒否されるので、REST の gh api だけを使う
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { judge, parseRepo, toItems, type Snapshot } from "./coderabbit.ts";

/** 1 回の wait の長さ。Bash の 1 回のコマンドの上限（10 分）より短くする */
const perCallMs = 9 * 60_000;
const intervalMs = 30_000;

const [command, pr, since] = process.argv.slice(2);
const usage =
  "使い方: node scripts/coderabbit-wait.ts start <PR 番号> / wait <PR 番号> <start が出した時刻>";

function fail(what: string): never {
  console.error(
    `${what}\nCodeRabbit を待てないので、PR の本文に「CodeRabbit 未レビュー」と書いて進む（F-13）。この検査やスクリプトを書き換えて通さない。`,
  );
  process.exit(1);
}

function api(path: string, ...args: string[]): unknown {
  try {
    return JSON.parse(
      execFileSync("gh", ["api", path, ...args], { encoding: "utf8" }),
    );
  } catch (error) {
    return fail(
      `GitHub の API を呼べませんでした（gh api ${path}）: ${String(error)}`,
    );
  }
}

function items(value: unknown, at: string): Snapshot["comments"] {
  return toItems(value, at) ?? fail("GitHub の API が配列を返しませんでした");
}

if ((command !== "start" && command !== "wait") || !/^\d+$/.test(pr ?? ""))
  fail(usage);
const url = execFileSync("git", ["remote", "get-url", "origin"], {
  encoding: "utf8",
});
const repo =
  parseRepo(url) ?? fail(`origin の URL からリポジトリが分かりません: ${url}`);
const issue = `repos/${repo}/issues/${String(pr)}/comments`;

if (command === "start") {
  const created = toItems(
    [api(issue, "-f", "body=@coderabbitai review")],
    "created_at",
  );
  const at = created?.[0]?.at ?? "";
  if (Number.isNaN(Date.parse(at))) {
    fail("起動のコメントの時刻が分かりませんでした");
  }
  console.log(at);
  console.log(
    "起動しました。Claude のレビューを進め、その後に wait でこの時刻を渡して待ってください。",
  );
  process.exit(0);
}

const start = Date.parse(since ?? "");
if (Number.isNaN(start)) fail(usage);
const end = Date.now() + perCallMs;
for (;;) {
  const snapshot: Snapshot = {
    reviews: items(
      api(`repos/${repo}/pulls/${String(pr)}/reviews?per_page=100`),
      "submitted_at",
    ),
    comments: items(api(`${issue}?per_page=100`), "updated_at"),
  };
  const outcome = judge(snapshot, start, Date.now());
  if (outcome !== "pending" || Date.now() >= end) {
    console.log(outcome);
    const next = {
      reviewed:
        "CodeRabbit のレビューが付きました。指摘を読んで対応してください。",
      no_findings: "CodeRabbit は指摘 0 件でした。",
      rate_limited:
        "CodeRabbit は上限で断りました。PR の本文に「CodeRabbit 未レビュー」と書いて進んでください。頼み直さない。",
      timeout:
        "起動から 20 分、結果がありません。PR の本文に「CodeRabbit 未レビュー」と書いて進んでください。頼み直さない。",
      pending: "まだ結果がありません。同じコマンドをもう一度実行してください。",
    }[outcome];
    console.log(next);
    process.exit(0);
  }
  await sleep(intervalMs);
}
