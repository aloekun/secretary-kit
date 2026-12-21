// PostToolUse（Edit、Write）の hook。編集したファイルを整形し、lint のエラーを Claude に返して直させる（N-07）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { block, isInProject, isLintTarget, tail } from "./checks.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as {
  tool_input?: { file_path?: unknown };
};
const file = input.tool_input?.file_path;
const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();

function run(bin: string, args: string[]) {
  const result = spawnSync(
    process.execPath,
    [path.join(projectDir, "node_modules", bin), ...args],
    { cwd: projectDir, encoding: "utf8" },
  );
  return { ok: result.status === 0, output: result.stdout + result.stderr };
}

if (
  typeof file === "string" &&
  existsSync(file) &&
  isInProject(file, projectDir)
) {
  const format = run("prettier/bin/prettier.cjs", [
    "--write",
    "--ignore-unknown",
    "--log-level",
    "warn",
    file,
  ]);
  const lint = isLintTarget(file)
    ? run("eslint/bin/eslint.js", ["--no-warn-ignored", file])
    : { ok: true, output: "" };
  if (!format.ok || !lint.ok) {
    console.log(
      block(
        `整形か lint でエラーが出ました。直してください。\n${tail(format.output + lint.output)}`,
      ),
    );
  }
}
