// Stop の hook。応答を終える前に pnpm check と同じ検査を個別に走らせ、失敗したら終了を止めて直させる（N-07）
// 前回に通ったときから作業ツリーが変わっていなければ、検査を飛ばす。実行の上限に達した後も止めない
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { budgetFile, limits, readEntries, summarize } from "./budget.ts";
import { block, tail } from "./checks.ts";
import { checks, failureMessage } from "./feedback.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as {
  cwd?: string;
  session_id?: string;
};

// 指紋に入れないディレクトリ。依存の入れ替えは node_modules/.modules.yaml（pnpm が書く）で見る
const skipped = new Set([".git", "node_modules", "dist", "coverage"]);

/** 検査 1 つの時間の上限。4 つの合計（520 秒）を hook の期限（600 秒）より短くする */
const checkTimeoutMs = 130_000;

/** 作業ツリーの指紋。git を通さず、ファイルのパスと中身をそのままハッシュする。シンボリックリンクはたどらない */
function fingerprint(root: string): string {
  const hash = createHash("sha256");
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && !skipped.has(entry.name)) walk(full);
      if (entry.isFile()) {
        hash
          .update(path.relative(root, full))
          .update("\0")
          .update(readFileSync(full));
      }
    }
  };
  walk(root);
  const modules = path.join(root, "node_modules", ".modules.yaml");
  if (existsSync(modules)) hash.update(readFileSync(modules));
  return hash.digest("hex");
}

/** 実行の上限に達した後か。達していたら、片付けて終えられるよう止めない */
function overBudget(): boolean {
  const entries = readEntries(budgetFile(input.session_id));
  if (entries.length === 0) return false;
  // 最後のツール呼び出しの後に時間の上限を過ぎた場合も、上限に達したとみなす
  const s = summarize(entries, Date.now());
  return s.overAt !== null || s.minutes >= limits.minutes;
}

function check(): string | null {
  if (overBudget()) return null;
  // 作業中のディレクトリ（worktree を含む）のリポジトリを検査する
  const cwd = input.cwd ?? process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
  }).trim();
  const key = createHash("sha256").update(root).digest("hex").slice(0, 16);
  const passedFile = path.join(tmpdir(), `secretary-kit-check-${key}.txt`);
  const tree = fingerprint(root);
  if (existsSync(passedFile) && readFileSync(passedFile, "utf8") === tree) {
    return null;
  }
  // 最初の失敗で止めず、どの検査が落ちたかをすべて返す。
  // 検査ごとに時間を区切り、合計が hook の期限（600 秒）を超えて判明済みの失敗が捨てられないようにする
  const failures = checks.flatMap((c) => {
    // Windows の pnpm は .cmd なので shell 経由で呼ぶ
    const result = spawnSync(`pnpm -s run ${c.script}`, {
      cwd: root,
      encoding: "utf8",
      shell: true,
      timeout: checkTimeoutMs,
    });
    const output = result.stdout + result.stderr;
    if (result.error) {
      // 理由は出力の後ろに付ける。前に付けると、長い出力を末尾で切ったときに消える
      const timedOut =
        "code" in result.error && result.error.code === "ETIMEDOUT";
      const why = timedOut
        ? `${String(checkTimeoutMs / 1000)} 秒で終わらなかったため打ち切りました（終わらないテストやループが無いか確かめてください）`
        : `検査を起動できませんでした: ${String(result.error)}`;
      return [{ check: c, output: `${output}\n${why}` }];
    }
    return result.status === 0 ? [] : [{ check: c, output }];
  });
  if (failures.length > 0) {
    return failureMessage("stop", failures);
  }
  // 検査の最中に作業ツリーが変わっていたら、通ったとは記録しない
  if (fingerprint(root) === tree) writeFileSync(passedFile, tree);
  return null;
}

// Stop の hook が落ちると Claude Code は終了を通すので、落ちたときも止める
let reason: string | null;
try {
  reason = check();
} catch (error) {
  reason = `検査の hook そのものが動きませんでした（git が無い、リポジトリの外にいる、など）。検査が通らないと作業を終えられない決まり（N-07）のため止めました。原因を直してから終えてください。直せないときは、自動ループなら loop/RUN.md の「5. 止める」の手順で止め、対話中ならユーザーに伝えてください。\n${tail(String(error))}`;
}
if (reason !== null) console.log(block(reason));
