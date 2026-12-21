// 1 回の実行の上限（N-07）。人の操作から後に無人で作業した時間とツール呼び出しの回数を数える。
// 人の操作は、メッセージの送信と、質問への回答や許可の確認に人が答えてツールが動いたこと。待っている間は数えない。
// 並列の hook でも数え漏れないよう、出来事を 1 行ずつ追記して読むときに数える
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const limits = { minutes: 60, calls: 200, graceCalls: 20 };

/** reset: 数え直す / call: ツール呼び出し / wait: 人の回答を待ち始めた / post: ツールが動いた */
export interface Entry {
  t: number;
  k: "reset" | "call" | "wait" | "post";
  /** エージェント（本体は main） */
  a?: string;
  id?: string;
  tool?: string;
}

const kinds = new Set(["reset", "call", "wait", "post"]);

export interface Summary {
  calls: number;
  minutes: number;
  /** 上限に達した時点の calls。達していなければ null */
  overAt: number | null;
}

export type Verdict =
  { kind: "allow" } | { kind: "notice" | "deny"; message: string };

/** セッションごとの記録ファイル */
export function budgetFile(sessionId: string | undefined): string {
  const id = (sessionId ?? "unknown").replace(/[^\w-]/g, "_");
  return path.join(tmpdir(), `secretary-kit-budget-${id}.jsonl`);
}

function isEntry(e: unknown): e is Entry {
  if (typeof e !== "object" || e === null) return false;
  const { t, k, a, id, tool } = e as Record<string, unknown>;
  const text = (v: unknown) => v === undefined || typeof v === "string";
  return (
    typeof t === "number" &&
    Number.isFinite(t) &&
    typeof k === "string" &&
    kinds.has(k) &&
    text(a) &&
    text(id) &&
    text(tool)
  );
}

/** 形の合う行だけを読む。書き途中の行や壊れた行は飛ばし、読めないときは記録が無いものとする */
export function readEntries(file: string): Entry[] {
  let text: string;
  try {
    text = existsSync(file) ? readFileSync(file, "utf8") : "";
  } catch {
    return [];
  }
  return text.split("\n").flatMap((line) => {
    try {
      const e: unknown = JSON.parse(line);
      return isEntry(e) ? [e] : [];
    } catch {
      return [];
    }
  });
}

export function append(file: string, entry: Entry): void {
  appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

/** 待っていた時間（重なりは 1 回だけ数える） */
function waitedMs(waits: { start: number; end: number }[]): number {
  let total = 0;
  let until = -Infinity;
  for (const w of [...waits].sort((x, y) => x.start - y.start)) {
    const from = Math.max(w.start, until);
    if (w.end > from) total += w.end - from;
    until = Math.max(until, w.end);
  }
  return total;
}

export function summarize(entries: Entry[], now: number, l = limits): Summary {
  let start = entries[0]?.t ?? now;
  let calls = 0;
  let overAt: number | null = null;
  let waits = new Map<string, { a: string; start: number; end?: number }>();
  const minutesAt = (t: number) => {
    const spans = [...waits.values()].map((w) => ({
      start: w.start,
      end: w.end ?? t,
    }));
    return (t - start - waitedMs(spans)) / 60_000;
  };
  for (const e of entries) {
    const a = e.a ?? "main";
    // 待っていた呼び出しのツールが動いたのは、人が答えたから
    const answered = e.k === "post" && e.id !== undefined && waits.has(e.id);
    if (e.k === "reset" || answered) {
      start = e.t;
      calls = 0;
      overAt = null;
      waits = new Map();
    } else if (e.k === "wait" && e.id !== undefined) {
      waits.set(e.id, { a, start: e.t });
    } else if (e.k === "call") {
      // 同じエージェントが次の呼び出しに進んだら、そのエージェントの待ちは終わっている
      for (const w of waits.values()) if (w.a === a) w.end ??= e.t;
      calls += 1;
      if (overAt === null && (calls > l.calls || minutesAt(e.t) >= l.minutes)) {
        overAt = calls;
      }
    }
  }
  return { calls, minutes: minutesAt(now), overAt };
}

/** 上限を超えたら片付けを促し、さらに graceCalls 回を許した後は拒否する */
export function verdict(s: Summary, l = limits): Verdict {
  if (s.overAt === null) return { kind: "allow" };
  const used = s.calls - s.overAt + 1;
  const limit = `実行の上限（${String(l.minutes)} 分・${String(l.calls)} 回）`;
  if (used > l.graceCalls) {
    return {
      kind: "deny",
      message: `${limit}と片付けの猶予を使い切りました。ツールは使えません。作業を終えてください。`,
    };
  }
  return {
    kind: "notice",
    message: `${limit}に達しました。新しい作業は始めず、自動ループなら loop/RUN.md の「止める」の手順で片付けて終えてください。対話中ならユーザーに状況を伝えて終えてください。片付けに使えるツール呼び出しは、これを含めて残り ${String(l.graceCalls - used + 1)} 回です。`,
  };
}
