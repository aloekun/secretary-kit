import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createConversationStore, localDate } from "./store.js";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "conv-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function make(clock: { t: Date }) {
  let n = 0;
  return createConversationStore({
    dir,
    now: () => clock.t,
    newId: () => `id-${String(++n)}`,
  });
}

describe("会話の区切り", () => {
  it("同じ日は同じ ID、日付が変わると新しい ID になる", async () => {
    const clock = { t: new Date(2026, 11, 29, 9, 0) };
    const s = make(clock);
    const first = await s.nextTurn();
    expect(first).toEqual({
      sessionId: "id-1",
      mode: "new",
      day: "2026-12-29",
    });
    await s.append(first, "user", "こんにちは");
    await s.append(first, "assistant", "はい");

    clock.t = new Date(2026, 11, 29, 23, 59);
    expect(await s.nextTurn()).toMatchObject({
      sessionId: "id-1",
      mode: "resume",
    });

    clock.t = new Date(2026, 11, 30, 0, 1);
    expect(await s.nextTurn()).toMatchObject({
      sessionId: "id-2",
      mode: "new",
    });
    expect(await s.readToday()).toEqual([]);
  });

  it("作り直しても今日の会話を続けられ、記録を読み出せる", async () => {
    const clock = { t: new Date(2026, 11, 29, 9, 0) };
    const a = make(clock);
    const turn = await a.nextTurn();
    await a.append(turn, "user", "牛乳を買う");
    await a.append(turn, "assistant", "足しました");

    const b = make(clock);
    expect(await b.nextTurn()).toMatchObject({
      sessionId: "id-1",
      mode: "resume",
    });
    const records = await b.readToday();
    expect(records.map((r) => [r.role, r.text])).toEqual([
      ["user", "牛乳を買う"],
      ["assistant", "足しました"],
    ]);
    const raw = await readFile(
      join(dir, `${localDate(clock.t)}.jsonl`),
      "utf8",
    );
    expect(raw.trim().split("\n")).toHaveLength(2);
  });

  it("最初の返答が失敗した後の発言は、新しい会話として始まる", async () => {
    const clock = { t: new Date(2026, 11, 29, 9, 0) };
    const s = make(clock);
    const first = await s.nextTurn();
    await s.append(first, "user", "失敗する発言");

    const second = await s.nextTurn();
    expect(second).toMatchObject({ sessionId: "id-2", mode: "new" });
    await s.append(second, "user", "もう一度");
    await s.append(second, "assistant", "返答");
    expect(await s.nextTurn()).toMatchObject({
      sessionId: "id-2",
      mode: "resume",
    });
  });

  it("成功した会話の後の返答の失敗では、その会話を続ける", async () => {
    const clock = { t: new Date(2026, 11, 29, 9, 0) };
    const s = make(clock);
    const t = await s.nextTurn();
    await s.append(t, "user", "1");
    await s.append(t, "assistant", "a");
    await s.append(t, "user", "2");
    expect(await s.nextTurn()).toMatchObject({
      sessionId: "id-1",
      mode: "resume",
    });
  });

  it("返答が日をまたいで返っても、発言と同じ日に書き、翌日は新しい会話になる", async () => {
    const clock = { t: new Date(2026, 11, 29, 23, 59) };
    const s = make(clock);
    const turn = await s.nextTurn();
    await s.append(turn, "user", "夜の発言");
    clock.t = new Date(2026, 11, 30, 0, 1);
    await s.append(turn, "assistant", "遅い返答");
    expect(await s.readToday()).toEqual([]);
    expect(await s.nextTurn()).toMatchObject({
      sessionId: "id-2",
      mode: "new",
    });
    clock.t = new Date(2026, 11, 29, 23, 59);
    expect((await s.readToday()).map((r) => r.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("記録が壊れているときは、行を示すエラーにする", async () => {
    const clock = { t: new Date(2026, 11, 29, 9, 0) };
    const s = make(clock);
    const { writeFile, mkdir } = await import("node:fs/promises");
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, `${localDate(clock.t)}.jsonl`),
      "{broken\n",
      "utf8",
    );
    await expect(s.nextTurn()).rejects.toThrow("1 行目が壊れています");
    await writeFile(
      join(dir, `${localDate(clock.t)}.jsonl`),
      "\n{broken\n",
      "utf8",
    );
    await expect(s.nextTurn()).rejects.toThrow("2 行目が壊れています");
  });
});
