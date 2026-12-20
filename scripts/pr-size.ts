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

// `git diff --numstat -z -M` の出力を読む。-z ではパスが引用符で囲まれず、
// リネームは「追加\t削除\t\0元のパス\0新しいパス\0」になる。
// リネームは新しいパスで、内容が変わった行だけを数える。バイナリは行数を 0 とする
export function parseNumstat(text: string): FileChange[] {
  const fields = text.split("\0");
  const changes: FileChange[] = [];
  let i = 0;
  while (i < fields.length) {
    const record = fields[i++] ?? "";
    if (record === "") continue;
    // パスにタブが含まれることがあるので、先頭の 2 つのタブだけで区切る
    const [added, deleted, ...rest] = record.split("\t");
    const path = rest.length > 0 ? rest.join("\t") : undefined;
    if (added === undefined || deleted === undefined || path === undefined) {
      throw new Error(`numstat のレコードを読めない: ${record}`);
    }
    let target = path;
    if (path === "") {
      i++; // 元のパス
      target = fields[i++] ?? "";
      if (target === "") {
        throw new Error(`リネーム先のパスを読めない: ${record}`);
      }
    }
    changes.push({
      path: target,
      added: toCount(added),
      deleted: toCount(deleted),
    });
  }
  return changes;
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
