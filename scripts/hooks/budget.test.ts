import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Entry, readEntries, summarize, verdict } from "./budget.ts";

const min = 60_000;
const l = { minutes: 60, calls: 3, graceCalls: 2 };
const call = (t: number): Entry => ({ t, k: "call", id: `c${String(t)}` });

function kinds(entries: Entry[]) {
  return entries.map(
    (_, i) => verdict(summarize(entries.slice(0, i + 1), 0, l), l).kind,
  );
}

describe("summarize と verdict", () => {
  it("上限までは許し、超えたら猶予の回数だけ片付けを促し、その後は拒否する", () => {
    const calls = [1, 2, 3, 4, 5, 6].map(call);
    expect(kinds(calls)).toEqual([
      "allow",
      "allow",
      "allow",
      "notice",
      "notice",
      "deny",
    ]);
  });

  it("作業時間が上限に達したら片付けを促す", () => {
    expect(summarize([call(0), call(59 * min)], 0, l).overAt).toBeNull();
    expect(summarize([call(0), call(60 * min)], 0, l).overAt).toBe(2);
  });

  it("形の合わない記録や壊れた行は飛ばす", () => {
    const file = path.join(
      mkdtempSync(path.join(tmpdir(), "budget-")),
      "b.jsonl",
    );
    writeFileSync(
      file,
      '{}\n{"t":"x","k":"call"}\nnot json\n{"t":1,"k":"call"}\n',
    );
    expect(readEntries(file)).toEqual([{ t: 1, k: "call" }]);
  });

  it("メッセージの送信で数え直す", () => {
    const entries: Entry[] = [
      ...[1, 2, 3, 4].map(call),
      { t: 90 * min, k: "reset" },
    ];
    expect(summarize(entries, 90 * min, l)).toMatchObject({
      calls: 0,
      overAt: null,
    });
    expect(summarize([...entries, call(90 * min + 1)], 0, l).calls).toBe(1);
  });

  it("人が答えてツールが動いたら数え直す", () => {
    const entries: Entry[] = [
      ...[1, 2, 3, 4].map(call),
      { t: 5, k: "wait", id: "c4" },
      { t: 90 * min, k: "post", id: "c4" },
      call(90 * min + 1),
    ];
    expect(summarize(entries, 90 * min + 1, l)).toMatchObject({
      calls: 1,
      overAt: null,
    });
  });

  it("待っている間は作業時間に入れず、ほかのエージェントの呼び出しでは待ちを閉じない", () => {
    const entries: Entry[] = [
      { t: 0, k: "call", a: "A", id: "a1" },
      { t: 1 * min, k: "wait", a: "A", id: "a1" },
      { t: 2 * min, k: "call", a: "B", id: "b1" },
    ];
    expect(summarize(entries, 100 * min, l).minutes).toBe(1);
  });

  it("答えがなく、ツールが動かなかった呼び出しでは数え直さない", () => {
    const entries: Entry[] = [
      ...[1, 2, 3, 4].map(call),
      { t: 5, k: "wait", id: "c4" },
      call(6),
    ];
    expect(summarize(entries, 6, l)).toMatchObject({ calls: 5, overAt: 4 });
  });
});
