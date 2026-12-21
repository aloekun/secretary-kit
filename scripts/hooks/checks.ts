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

/**
 * 長い出力の末尾だけを、Claude に返す理由に使う。
 * keepHeading のときは、途中で切ったら切った位置の直前にある字下げの無い行を先頭に残す。
 * ESLint の出力でファイル名が切れないようにするため。vitest などは見出しが字下げされていて当てはまらない
 */
export function tail(text: string, lines = 40, keepHeading = false): string {
  const all = text.trimEnd().split(/\r?\n/);
  const kept = all.slice(-lines);
  if (!keepHeading || all.length <= lines || !/^\s/.test(kept[0] ?? ""))
    return kept.join("\n");
  const heading = all
    .slice(0, -lines)
    .findLast((line) => line !== "" && !/^\s/.test(line));
  return heading === undefined
    ? kept.join("\n")
    : [heading, "（途中を省略）", ...kept].join("\n");
}

/** 終了を止めて、理由を Claude に返す（Stop と PostToolUse で共通の形） */
export function block(reason: string): string {
  return JSON.stringify({ decision: "block", reason });
}
