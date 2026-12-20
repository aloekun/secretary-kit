// 作業リスト（loop/worklist.json）の形式と検査（F-16）。ループは 1 回に 1 項目だけを扱う

export const statuses = [
  "todo",
  "in_progress",
  "in_review",
  "done",
  "blocked",
] as const;

export type Status = (typeof statuses)[number];

export interface WorkItem {
  id: string; // W-001 の形
  title: string;
  basis: string[]; // 根拠。docs/spec.md の要件 ID など
  description: string;
  verify: string[]; // 確かめ方。レビュー役はこれを基準に判定する
  outOfScope: string[];
  status: Status;
  pr: number | null; // in_review と done では必須
  blockedReason: string | null; // blocked では必須
}

export interface Worklist {
  items: WorkItem[];
}

type Fields = Record<string, unknown>;

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

const isTextList = (value: unknown, allowEmpty: boolean): boolean =>
  Array.isArray(value) &&
  (allowEmpty || value.length > 0) &&
  value.every(isText);

// 問題を日本語の文の配列で返す。空なら正しい形式
export function validateWorklist(data: unknown): string[] {
  if (typeof data !== "object" || data === null || !("items" in data)) {
    return ["items の配列が無い"];
  }
  const { items } = data as Fields;
  if (!Array.isArray(items)) return ["items が配列ではない"];

  const errors: string[] = [];
  const seen = new Set<string>();
  items.forEach((raw: unknown, index) => {
    const at = `items[${String(index)}]`;
    if (typeof raw !== "object" || raw === null) {
      errors.push(`${at} がオブジェクトではない`);
      return;
    }
    const item = raw as Fields;
    const id = item.id;
    if (typeof id !== "string" || !/^W-\d{3}$/.test(id)) {
      errors.push(`${at}.id は W-001 の形にする`);
    } else if (seen.has(id)) {
      errors.push(`${at}.id ${id} が重複している`);
    } else {
      seen.add(id);
    }
    for (const key of ["title", "description"]) {
      if (!isText(item[key])) errors.push(`${at}.${key} が空`);
    }
    for (const key of ["basis", "verify"]) {
      if (!isTextList(item[key], false))
        errors.push(`${at}.${key} は 1 つ以上の文字列にする`);
    }
    if (!isTextList(item.outOfScope, true)) {
      errors.push(`${at}.outOfScope は文字列の配列にする`);
    }
    const status = item.status;
    if (!statuses.includes(status as Status)) {
      errors.push(`${at}.status は ${statuses.join(" / ")} のどれかにする`);
    }
    const pr = item.pr;
    if (pr !== null && !(Number.isInteger(pr) && (pr as number) > 0)) {
      errors.push(`${at}.pr は PR 番号か null にする`);
    }
    if ((status === "in_review" || status === "done") && pr === null) {
      errors.push(`${at} は ${status} なので pr が要る`);
    }
    const reason = item.blockedReason;
    if (reason !== null && !isText(reason)) {
      errors.push(`${at}.blockedReason は理由の文か null にする`);
    }
    if (status === "blocked" && reason === null) {
      errors.push(`${at} は blocked なので blockedReason が要る`);
    }
  });
  return errors;
}
