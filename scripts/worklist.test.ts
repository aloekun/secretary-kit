import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateWorklist } from "./worklist.ts";

const item = {
  id: "W-001",
  title: "買い物リストに品目を足す",
  basis: ["S-01"],
  description: "秘書に伝えた品目を買い物リストに保存する",
  verify: ["品目を足すと一覧に出るテストが通る"],
  outOfScope: ["買ったものを消す操作"],
  status: "todo",
  pr: null,
  blockedReason: null,
};

describe("loop/worklist.json", () => {
  it("正しい形式になっている", () => {
    const data: unknown = JSON.parse(
      readFileSync("loop/worklist.json", "utf8"),
    );
    expect(validateWorklist(data)).toEqual([]);
  });
});

describe("validateWorklist", () => {
  it("正しい項目は通す", () => {
    expect(validateWorklist({ items: [item] })).toEqual([]);
  });

  it("items が無いと失敗する", () => {
    expect(validateWorklist({})).toHaveLength(1);
  });

  it("必須の欄が無いと失敗する", () => {
    const rest: Record<string, unknown> = { ...item };
    delete rest.title;
    delete rest.verify;
    expect(validateWorklist({ items: [rest] })).toEqual([
      "items[0].title が空",
      "items[0].verify は 1 つ以上の文字列にする",
    ]);
  });

  it("状態の値が不正だと失敗する", () => {
    expect(
      validateWorklist({ items: [{ ...item, status: "doing" }] }),
    ).toHaveLength(1);
  });

  it("ID が重複すると失敗する", () => {
    expect(validateWorklist({ items: [item, item] })).toEqual([
      "items[1].id W-001 が重複している",
    ]);
  });

  it("ID の形が違うと失敗する", () => {
    expect(validateWorklist({ items: [{ ...item, id: "1" }] })).toHaveLength(1);
  });

  it("完了には PR 番号が要り、マージ待ちの状態は無い", () => {
    expect(
      validateWorklist({ items: [{ ...item, status: "done" }] }),
    ).toHaveLength(1);
    expect(
      validateWorklist({ items: [{ ...item, status: "in_review", pr: 12 }] }),
    ).toHaveLength(1);
    expect(
      validateWorklist({ items: [{ ...item, status: "done", pr: 12 }] }),
    ).toEqual([]);
  });

  it("止まっている項目には理由が要る", () => {
    expect(
      validateWorklist({ items: [{ ...item, status: "blocked" }] }),
    ).toHaveLength(1);
    expect(
      validateWorklist({
        items: [
          { ...item, status: "blocked", blockedReason: "S-01 の消し方が未決" },
        ],
      }),
    ).toEqual([]);
  });

  it("根拠と確かめ方は空にできない", () => {
    expect(
      validateWorklist({ items: [{ ...item, basis: [], verify: [] }] }),
    ).toHaveLength(2);
  });
});
