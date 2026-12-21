// 1 回の実行の上限（N-07）。人の操作から後に無人で作業した時間とツール呼び出しの回数を数える。
// 人の操作は、メッセージの送信と、待ち（質問への回答や許可の確認）が明けたこと。待っている間は数えない
import { tmpdir } from "node:os";
import path from "node:path";

export const limits = { minutes: 60, calls: 200, graceCalls: 20 };

export interface Budget {
  startedAt: number;
  calls: number;
  /** 人の回答を待っている */
  waiting: boolean;
  /** 上限に達した時点の calls。達していなければ null */
  overAt: number | null;
}

export type Verdict =
  { kind: "allow" } | { kind: "notice" | "deny"; message: string };

/** セッションごとの状態ファイル */
export function budgetFile(sessionId: string | undefined): string {
  const id = (sessionId ?? "unknown").replace(/[^\w-]/g, "_");
  return path.join(tmpdir(), `secretary-kit-budget-${id}.json`);
}

export function fresh(now: number): Budget {
  return { startedAt: now, calls: 0, waiting: false, overAt: null };
}

/** ツールを呼ぶ直前に数える。上限を超えたら片付けを促し、猶予も使い切ったら拒否する */
export function onToolCall(
  before: Budget,
  now: number,
  l = limits,
): { budget: Budget; verdict: Verdict } {
  // 待ちが明けたのは人が答えたからなので、数え直す
  const base = before.waiting ? fresh(now) : before;
  let b = { ...base, calls: base.calls + 1 };
  const minutes = (now - b.startedAt) / 60_000;
  if (b.overAt === null && (b.calls > l.calls || minutes >= l.minutes)) {
    b = { ...b, overAt: b.calls };
  }
  if (b.overAt === null) return { budget: b, verdict: { kind: "allow" } };
  const limit = `実行の上限（${String(l.minutes)} 分・${String(l.calls)} 回）`;
  const left = l.graceCalls - (b.calls - b.overAt);
  const message =
    left < 0
      ? `${limit}と片付けの猶予を使い切りました。ツールは使えません。作業を終えてください。`
      : `${limit}に達しました。新しい作業は始めず、自動ループなら loop/RUN.md の「止める」の手順で片付けて終えてください。対話中ならユーザーに状況を伝えて終えてください。片付けに使えるツール呼び出しは残り ${String(left)} 回です。`;
  return {
    budget: b,
    verdict: { kind: left < 0 ? "deny" : "notice", message },
  };
}
