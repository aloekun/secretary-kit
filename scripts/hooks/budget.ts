// 1 回の実行の上限（N-07）。人の操作（メッセージの送信と、質問への回答）から後に無人で作業した時間とツール呼び出しの回数を数える。
// 並列の hook でも数え漏れないよう、出来事を 1 行ずつ追記して読むときに数える
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const limits = { minutes: 60, calls: 200, graceCalls: 20 };

/** reset: 数え直す / call: ツール呼び出し */
export interface Entry {
  t: number;
  k: "reset" | "call";
}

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
  const { t, k } = e as Record<string, unknown>;
  return (
    typeof t === "number" &&
    Number.isFinite(t) &&
    (k === "reset" || k === "call")
  );
}

/** 形の合う行だけを読む。書き途中の行や壊れた行は飛ばす */
export function readEntries(file: string): Entry[] {
  let text: string;
  try {
    text = existsSync(file) ? readFileSync(file, "utf8") : "";
  } catch {
    // 読めないときは記録が無いものとする（終える前の hook を例外で止めない）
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

export function summarize(entries: Entry[], now: number, l = limits): Summary {
  let start = entries[0]?.t ?? now;
  let calls = 0;
  let overAt: number | null = null;
  for (const e of entries) {
    if (e.k === "reset") {
      start = e.t;
      calls = 0;
      overAt = null;
    } else {
      calls += 1;
      const minutes = (e.t - start) / 60_000;
      if (overAt === null && (calls > l.calls || minutes >= l.minutes)) {
        overAt = calls;
      }
    }
  }
  return { calls, minutes: (now - start) / 60_000, overAt };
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
