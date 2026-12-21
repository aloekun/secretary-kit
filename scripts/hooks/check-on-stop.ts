// Stop の hook。応答を終える前に pnpm check を走らせ、失敗したら終了を止めて直させる（N-07）
// 前回に通ったときから作業ツリーが変わっていなければ、検査を飛ばす
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { block, tail } from "./checks.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as { cwd?: string };

function git(cwd: string, args: string[], env = process.env): string {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" });
}

/** 作業ツリーの指紋。一時的な index に作業ツリーを載せた tree のハッシュと、検査の対象なのに .gitignore に当たるファイルの中身 */
function fingerprint(root: string): string {
  const index = path.join(
    tmpdir(),
    `secretary-kit-index-${String(process.pid)}`,
  );
  const env = { ...process.env, GIT_INDEX_FILE: index };
  try {
    const hasHead =
      spawnSync("git", ["rev-parse", "--verify", "-q", "HEAD"], { cwd: root })
        .status === 0;
    git(root, ["read-tree", hasHead ? "HEAD" : "--empty"], env);
    git(root, ["add", "-A"], env);
    const hash = createHash("sha256").update(git(root, ["write-tree"], env));
    const ignored = git(root, [
      "ls-files",
      "-z",
      "-o",
      "-i",
      "--exclude-standard",
      "--",
      "src",
      "scripts",
      "*.config.ts",
    ]);
    for (const file of ignored.split("\0").filter(Boolean)) {
      hash.update(file).update(readFileSync(path.join(root, file)));
    }
    return hash.digest("hex");
  } finally {
    rmSync(index, { force: true });
  }
}

function check(): string | null {
  // 作業中のディレクトリ（worktree を含む）のリポジトリを検査する
  const cwd = input.cwd ?? process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
  const root = git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  const key = createHash("sha256").update(root).digest("hex").slice(0, 16);
  const passedFile = path.join(tmpdir(), `secretary-kit-check-${key}.txt`);
  const tree = fingerprint(root);
  if (existsSync(passedFile) && readFileSync(passedFile, "utf8") === tree) {
    return null;
  }
  // Windows の pnpm は .cmd なので shell 経由で呼ぶ
  const result = spawnSync("pnpm check", {
    cwd: root,
    encoding: "utf8",
    shell: true,
  });
  if (result.error) throw result.error;
  if (result.status === 0) {
    writeFileSync(passedFile, tree);
    return null;
  }
  return `pnpm check が失敗しました。直してから終えてください。\n${tail(result.stdout + result.stderr)}`;
}

// Stop の hook が落ちると Claude Code は終了を通すので、落ちたときも止める
let reason: string | null;
try {
  reason = check();
} catch (error) {
  reason = `検査の hook が失敗しました。原因を直してから終えてください。\n${tail(String(error))}`;
}
if (reason !== null) console.log(block(reason));
