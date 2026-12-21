// hook が共通で使う判定（N-07）
import path from "node:path";

/** プロジェクトの中のファイルか。node_modules の中は含めない */
export function isInProject(file: string, projectDir: string): boolean {
  const rel = path.relative(projectDir, file);
  return (
    rel !== "" &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel) &&
    !rel.split(path.sep).includes("node_modules")
  );
}

/** ESLint で検査するファイルか */
export function isLintTarget(file: string): boolean {
  return /\.[cm]?[jt]sx?$/.test(file);
}

/** 長い出力の末尾だけを、Claude に返す理由に使う */
export function tail(text: string, lines = 40): string {
  return text.trimEnd().split(/\r?\n/).slice(-lines).join("\n");
}

/** 終了を止めて、理由を Claude に返す（Stop と PostToolUse で共通の形） */
export function block(reason: string): string {
  return JSON.stringify({ decision: "block", reason });
}
