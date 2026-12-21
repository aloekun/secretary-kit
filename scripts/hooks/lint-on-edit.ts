// PostToolUse（Edit、Write）の hook。編集したファイルを整形し、lint のエラーを Claude に返して直させる（N-07）
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { block, isInProject, isLintTarget } from "./checks.ts";
import { checks, failureMessage } from "./feedback.ts";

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

// シンボリックリンクを解いた実体のパスで、プロジェクトの中かを確かめる
const real =
  typeof file === "string" && existsSync(file) ? realpathSync(file) : null;
if (real !== null && isInProject(real, realpathSync(projectDir))) {
  const format = run("prettier/bin/prettier.cjs", [
    "--write",
    "--ignore-unknown",
    "--log-level",
    "warn",
    real,
  ]);
  const lint = isLintTarget(real)
    ? run("eslint/bin/eslint.js", ["--no-warn-ignored", real])
    : { ok: true, output: "" };
  const [lintCheck, formatCheck] = checks;
  const failures = [
    ...(format.ok || formatCheck === undefined
      ? []
      : [{ check: formatCheck, output: format.output }]),
    ...(lint.ok || lintCheck === undefined
      ? []
      : [{ check: lintCheck, output: lint.output }]),
  ];
  if (failures.length > 0) {
    console.log(block(failureMessage("edit", failures)));
  }
}
