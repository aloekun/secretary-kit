import { describe, expect, it } from "vitest";
import { checks, failureMessage } from "./feedback.ts";

const [lint, , typecheck] = checks;

describe("failureMessage", () => {
  it("落ちた検査をすべて、理由と直し方と直せないときの行き先を付けて並べる", () => {
    if (lint === undefined || typecheck === undefined)
      throw new Error("checks");
    const text = failureMessage("stop", [
      { check: lint, output: "a.ts\n  1:7  error  'x' is unused" },
      { check: typecheck, output: "a.ts(1,14): error TS2322" },
    ]);
    expect(text).toContain("lint、型チェック が通らないため、終了を止めました");
    expect(text).toContain("N-07");
    expect(text).toContain("## lint（pnpm lint）");
    expect(text).toContain("eslint-disable");
    expect(text).toContain("1:7  error");
    expect(text).toContain("## 型チェック（pnpm typecheck）");
    expect(text).toContain("TS2322");
    expect(text).toContain("loop/RUN.md の「5. 止める」");
  });
});
