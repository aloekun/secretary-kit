import path from "node:path";
import { describe, expect, it } from "vitest";
import { block, isInProject, isLintTarget, tail } from "./checks.ts";

const root = path.resolve("project");

describe("isInProject", () => {
  it("プロジェクトの中のファイルは対象にする", () => {
    expect(isInProject(path.join(root, "src", "a.ts"), root)).toBe(true);
  });

  it("プロジェクトの外、プロジェクトそのもの、node_modules の中は対象にしない", () => {
    expect(isInProject(path.resolve("other", "a.ts"), root)).toBe(false);
    expect(isInProject(root, root)).toBe(false);
    expect(isInProject(path.join(root, "..cache", "a.ts"), root)).toBe(true);
    expect(
      isInProject(path.join(root, "node_modules", "x", "a.ts"), root),
    ).toBe(false);
  });
});

describe("isLintTarget", () => {
  it("TypeScript と JavaScript だけを lint する", () => {
    expect(isLintTarget("a.ts")).toBe(true);
    expect(isLintTarget("a.mjs")).toBe(true);
    expect(isLintTarget("a.tsx")).toBe(true);
    expect(isLintTarget("a.cts")).toBe(true);
    expect(isLintTarget("a.md")).toBe(false);
    expect(isLintTarget("a.json")).toBe(false);
  });
});

describe("tail", () => {
  it("末尾の行だけを残す", () => {
    expect(tail("1\n2\n3\n", 2)).toBe("2\n3");
    expect(tail("1\r\n2", 5)).toBe("1\n2");
  });

  it("見出しの下の途中で切ったときは、見出しを先頭に残す", () => {
    const errors = Array.from(
      { length: 50 },
      (_, i) => `  ${String(i)}:1  error`,
    );
    const output = [
      "a.ts",
      "  0:1  error",
      "",
      "b.ts",
      ...errors,
      "",
      "✖ 51 problems",
    ];
    expect(tail(output.join("\n"), 3, true)).toBe(
      ["b.ts", "（途中を省略）", "  49:1  error", "", "✖ 51 problems"].join(
        "\n",
      ),
    );
    // 見出しを残すと言わなければ足さない
    expect(tail(output.join("\n"), 3)).toBe("  49:1  error\n\n✖ 51 problems");
    // 残した先頭が見出しのときは足さない
    expect(tail("a.ts\n  1:1  error\nb.ts\n  2:1  error", 2, true)).toBe(
      "b.ts\n  2:1  error",
    );
  });
});

describe("block", () => {
  it("終了を止める JSON を返す", () => {
    expect(JSON.parse(block("直す"))).toEqual({
      decision: "block",
      reason: "直す",
    });
  });
});
