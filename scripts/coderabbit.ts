// CodeRabbit のレビューの結果を判定する（F-13）。PR ごとに 1 回だけ起動し、起動から 20 分で打ち切る
// 印: 指摘があると CodeRabbit のレビューが付く。指摘 0 件ではレビューは付かず、状態コメントに
// 「No actionable comments were generated」と出る。上限で断られると上限のコメントが付く。
// CodeRabbit のチェックは、レビューした回も上限の回も成功や skipped になるので見ない

export const waitMs = 20 * 60_000;

export interface Snapshot {
  /** PR のレビュー（書いた人、出した時刻） */
  reviews: { user: string; at: string }[];
  /** PR の会話のコメント（書いた人、本文、最後に書き換えた時刻） */
  comments: { user: string; body: string; at: string }[];
}

export type Outcome =
  "reviewed" | "no_findings" | "rate_limited" | "pending" | "timeout";

const isCodeRabbit = (user: string) => user === "coderabbitai[bot]";

/** since は起動のコメントを GitHub が受け付けた時刻（ミリ秒）。それより前の印は見ない */
export function judge(
  s: Snapshot,
  since: number,
  now: number,
  limit = waitMs,
): Outcome {
  const fresh = (at: string) => Date.parse(at) >= since;
  if (s.reviews.some((r) => isCodeRabbit(r.user) && fresh(r.at))) {
    return "reviewed";
  }
  const comments = s.comments.filter(
    (c) => isCodeRabbit(c.user) && fresh(c.at),
  );
  if (
    comments.some((c) =>
      /review limit reached|rate limit exceeded|review rate limited/i.test(
        c.body,
      ),
    )
  ) {
    return "rate_limited";
  }
  if (
    comments.some((c) =>
      c.body.includes("No actionable comments were generated"),
    )
  ) {
    return "no_findings";
  }
  return now - since >= limit ? "timeout" : "pending";
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;

/** GitHub の API が返した配列から、書いた人・本文・時刻（at の欄）だけを取り出す。配列でなければ null */
export function toItems(
  value: unknown,
  at: string,
): Snapshot["comments"] | null {
  if (!Array.isArray(value)) return null;
  return value.map((v: unknown) => ({
    user: text(field(field(v, "user"), "login")),
    body: text(field(v, "body")),
    at: text(field(v, at)),
  }));
}

/** origin の URL から owner/repo を取り出す（https、ssh、クラウドの代理の URL のどれでも末尾の 2 つ） */
export function parseRepo(url: string): string | null {
  const m = /([^/:]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m?.[1] !== undefined && m[2] !== undefined ? `${m[1]}/${m[2]}` : null;
}
