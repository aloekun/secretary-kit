import { describe, expect, it } from "vitest";
import { type Budget, fresh, onToolCall } from "./budget.ts";

const min = 60_000;
const l = { minutes: 60, calls: 3, graceCalls: 2 };

function calls(n: number, start: Budget = fresh(0)) {
  let b = start;
  const kinds: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = onToolCall(b, 0, l);
    b = r.budget;
    kinds.push(r.verdict.kind);
  }
  return { b, kinds };
}

describe("onToolCall", () => {
  it("回数の上限までは許し、超えたら片付けを促し、猶予を使い切ったら拒否する", () => {
    expect(calls(7).kinds).toEqual([
      "allow",
      "allow",
      "allow",
      "notice",
      "notice",
      "notice",
      "deny",
    ]);
  });

  it("作業時間が上限に達したら片付けを促す", () => {
    expect(onToolCall(fresh(0), 59 * min, l).verdict.kind).toBe("allow");
    expect(onToolCall(fresh(0), 60 * min, l).verdict.kind).toBe("notice");
  });

  it("待ちが明けたら数え直すので、待っていた時間も回数も数えない", () => {
    const { b } = calls(6);
    const r = onToolCall({ ...b, waiting: true }, 120 * min, l);
    expect(r.verdict.kind).toBe("allow");
    expect(r.budget).toEqual({
      startedAt: 120 * min,
      calls: 1,
      waiting: false,
      overAt: null,
    });
  });
});
