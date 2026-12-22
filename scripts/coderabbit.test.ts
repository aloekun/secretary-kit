import { describe, expect, it } from "vitest";
import {
  judge,
  parseRepo,
  toItems,
  waitMs,
  type Snapshot,
} from "./coderabbit.ts";

const since = Date.parse("2026-12-22T10:00:00Z");
const later = "2026-12-22T10:05:00Z";
const earlier = "2026-12-22T09:00:00Z";
const bot = "coderabbitai[bot]";
const empty: Snapshot = { reviews: [], comments: [] };

describe("judge", () => {
  it("起動の後に CodeRabbit のレビューが付いたら reviewed", () => {
    const s = { ...empty, reviews: [{ user: bot, at: later }] };
    expect(judge(s, since, since)).toBe("reviewed");
  });

  it("指摘 0 件は状態コメントの文言で分かる", () => {
    const body = "No actionable comments were generated in the recent review.";
    const s = { ...empty, comments: [{ user: bot, body, at: later }] };
    expect(judge(s, since, since)).toBe("no_findings");
  });

  it("上限のコメントが付いたら rate_limited。状態コメントの古い文言より優先する", () => {
    const s = {
      ...empty,
      comments: [
        { user: bot, body: "No actionable comments were generated", at: later },
        { user: bot, body: "Review limit reached", at: later },
      ],
    };
    expect(judge(s, since, since)).toBe("rate_limited");
  });

  it.each([
    "Review limit reached",
    "Rate limit exceeded",
    "Review rate limited",
  ])("上限の文言「%s」で rate_limited", (body) => {
    const s = { ...empty, comments: [{ user: bot, body, at: later }] };
    expect(judge(s, since, since)).toBe("rate_limited");
  });

  it("起動より前の印や、CodeRabbit 以外の書き込みは見ない", () => {
    const s: Snapshot = {
      reviews: [
        { user: bot, at: earlier },
        { user: "aloekun", at: later },
        { user: "coderabbitai-fake", at: later },
      ],
      comments: [{ user: "aloekun", body: "Review limit reached", at: later }],
    };
    expect(judge(s, since, since + 60_000)).toBe("pending");
  });

  it("印が無いまま 20 分たったら timeout", () => {
    expect(judge(empty, since, since + waitMs - 1)).toBe("pending");
    expect(judge(empty, since, since + waitMs)).toBe("timeout");
  });
});

describe("toItems", () => {
  it("書いた人、本文、指定した時刻の欄を取り出す", () => {
    const value = [
      { user: { login: bot }, body: "x", submitted_at: later },
      { user: null, body: null },
    ];
    expect(toItems(value, "submitted_at")).toEqual([
      { user: bot, body: "x", at: later },
      { user: "", body: "", at: "" },
    ]);
  });

  it("配列でなければ null（API がエラーの本文を返したときなど）", () => {
    expect(toItems({ message: "Not Found" }, "updated_at")).toBeNull();
  });
});

describe("parseRepo", () => {
  it.each([
    ["https://github.com/aloekun/secretary-kit.git", "aloekun/secretary-kit"],
    ["git@github.com:aloekun/secretary-kit.git", "aloekun/secretary-kit"],
    [
      "http://local_proxy@127.0.0.1:8080/git/aloekun/secretary-kit\n",
      "aloekun/secretary-kit",
    ],
  ])("%s", (url, repo) => {
    expect(parseRepo(url)).toBe(repo);
  });

  it("読めなければ null", () => {
    expect(parseRepo("")).toBeNull();
  });
});
