import { describe, expect, it } from "vitest";
import { evaluate, isExcluded, parseNumstat } from "./pr-size.ts";

describe("parseNumstat", () => {
  it("追加行、削除行、パスを読む", () => {
    expect(parseNumstat("3\t1\tsrc/a.ts\x0010\t0\tREADME.md\x00")).toEqual([
      { path: "src/a.ts", added: 3, deleted: 1 },
      { path: "README.md", added: 10, deleted: 0 },
    ]);
  });

  it("日本語やタブを含むパスをそのまま読む", () => {
    expect(parseNumstat("1\t0\tsrc/日本語\tメモ.test.ts\x00")).toEqual([
      { path: "src/日本語\tメモ.test.ts", added: 1, deleted: 0 },
    ]);
  });

  it("リネームは新しいパスで、変わった行だけを読む", () => {
    expect(
      parseNumstat("0\t0\t\x00src/old.ts\x00src/new.ts\x002\t1\tsrc/b.ts\x00"),
    ).toEqual([
      { path: "src/new.ts", added: 0, deleted: 0 },
      { path: "src/b.ts", added: 2, deleted: 1 },
    ]);
  });

  it("バイナリファイルは行数 0 として数える", () => {
    expect(parseNumstat("-\t-\tassets/icon.png\x00")).toEqual([
      { path: "assets/icon.png", added: 0, deleted: 0 },
    ]);
  });

  it("空の出力は空の配列になる", () => {
    expect(parseNumstat("")).toEqual([]);
  });

  it("形式が崩れたレコードはエラーにする", () => {
    expect(() => parseNumstat("3\t1\x00")).toThrow();
  });

  it("リネーム先が欠けたレコードはエラーにする", () => {
    expect(() => parseNumstat("0\t0\t\x00src/old.ts\x00")).toThrow();
  });
});

describe("isExcluded", () => {
  it.each(["pnpm-lock.yaml", "src/a.test.ts", "src/__snapshots__/a.snap"])(
    "%s は数えない",
    (path) => {
      expect(isExcluded(path)).toBe(true);
    },
  );

  it.each(["src/a.ts", "package.json", "src/latest.ts"])(
    "%s は数える",
    (path) => {
      expect(isExcluded(path)).toBe(false);
    },
  );
});

describe("evaluate", () => {
  const limits = { maxLines: 10, maxFiles: 2 };

  it("上限ちょうどは通す", () => {
    const result = evaluate(
      [
        { path: "a.ts", added: 5, deleted: 0 },
        { path: "b.ts", added: 3, deleted: 2 },
      ],
      limits,
    );
    expect(result).toMatchObject({ lines: 10, files: 2, ok: true });
  });

  it("行数が上限を超えたら失敗にする", () => {
    const result = evaluate([{ path: "a.ts", added: 11, deleted: 0 }], limits);
    expect(result.ok).toBe(false);
  });

  it("ファイル数が上限を超えたら失敗にする", () => {
    const result = evaluate(
      [
        { path: "a.ts", added: 1, deleted: 0 },
        { path: "b.ts", added: 1, deleted: 0 },
        { path: "c.ts", added: 1, deleted: 0 },
      ],
      limits,
    );
    expect(result.ok).toBe(false);
  });

  it("テストと自動生成ファイルは数えない", () => {
    const result = evaluate(
      [
        { path: "a.ts", added: 1, deleted: 0 },
        { path: "a.test.ts", added: 500, deleted: 0 },
        { path: "pnpm-lock.yaml", added: 2000, deleted: 0 },
      ],
      limits,
    );
    expect(result).toMatchObject({ lines: 1, files: 1, ok: true });
    expect(result.excluded.map((c) => c.path)).toEqual([
      "a.test.ts",
      "pnpm-lock.yaml",
    ]);
  });
});
