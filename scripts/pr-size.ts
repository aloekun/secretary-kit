// PR の大きさを検査する（F-05）。テストと自動生成ファイルは数えない

export interface FileChange {
  path: string;
  added: number;
  deleted: number;
}

export interface SizeLimits {
  maxLines: number;
  maxFiles: number;
}

export interface SizeResult {
  lines: number;
  files: number;
  counted: FileChange[];
  excluded: FileChange[];
  ok: boolean;
}

export const defaultLimits: SizeLimits = { maxLines: 200, maxFiles: 10 };

const excludedPatterns: RegExp[] = [
  /(^|\/)pnpm-lock\.yaml$/,
  /\.test\.ts$/,
  /(^|\/)__snapshots__\//,
];

export function isExcluded(path: string): boolean {
  return excludedPatterns.some((pattern) => pattern.test(path));
}

// `git diff --numstat --no-renames` の出力を読む。バイナリは行数を 0 とする
export function parseNumstat(text: string): FileChange[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [added, deleted, ...rest] = line.split("\t");
      const path = rest.join("\t");
      if (added === undefined || deleted === undefined || path === "") {
        throw new Error(`numstat の行を読めない: ${line}`);
      }
      return { path, added: toCount(added), deleted: toCount(deleted) };
    });
}

function toCount(value: string): number {
  return value === "-" ? 0 : Number.parseInt(value, 10);
}

export function evaluate(
  changes: FileChange[],
  limits: SizeLimits = defaultLimits,
): SizeResult {
  const counted = changes.filter((change) => !isExcluded(change.path));
  const excluded = changes.filter((change) => isExcluded(change.path));
  const lines = counted.reduce(
    (sum, change) => sum + change.added + change.deleted,
    0,
  );
  const files = counted.length;
  return {
    lines,
    files,
    counted,
    excluded,
    ok: lines <= limits.maxLines && files <= limits.maxFiles,
  };
}
