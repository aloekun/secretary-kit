// Stop の hook。応答を終える前に pnpm check を走らせ、失敗したら終了を止めて直させる（N-07）
// 前回に通ったときから作業ツリーが変わっていなければ、検査を飛ばす
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { block, tail } from "./checks.ts";

const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
const key = createHash("sha256").update(projectDir).digest("hex").slice(0, 16);
const passedFile = path.join(tmpdir(), `secretary-kit-check-${key}.txt`);

/** 作業ツリーの指紋。一時的な index に作業ツリーを載せ、その tree のハッシュを使う */
function workingTree(): string {
  const index = path.join(tmpdir(), `secretary-kit-index-${key}`);
  const options = {
    cwd: projectDir,
    env: { ...process.env, GIT_INDEX_FILE: index },
  };
  try {
    execFileSync("git", ["read-tree", "HEAD"], options);
    execFileSync("git", ["add", "-A"], options);
    return execFileSync("git", ["write-tree"], {
      ...options,
      encoding: "utf8",
    }).trim();
  } finally {
    rmSync(index, { force: true });
  }
}

const tree = workingTree();
const passed = existsSync(passedFile) ? readFileSync(passedFile, "utf8") : "";
if (tree !== passed) {
  // Windows の pnpm は .cmd なので shell 経由で呼ぶ
  const result = spawnSync("pnpm check", {
    cwd: projectDir,
    encoding: "utf8",
    shell: true,
  });
  if (result.status === 0) {
    writeFileSync(passedFile, tree);
  } else {
    console.log(
      block(
        `pnpm check が失敗しました。直してから終えてください。\n${tail(result.stdout + result.stderr)}`,
      ),
    );
  }
}
