// 検査に落ちたときに Claude へ返す文面（N-07）。何が・どこ、なぜ、どう直す、直せないときを書く
import { tail } from "./checks.ts";

export interface Check {
  name: string;
  /** package.json の scripts の名前 */
  script: string;
  fix: string;
}

export const checks: Check[] = [
  {
    name: "lint",
    script: "lint",
    fix: "指摘に合わせてコードを直す。eslint-disable のコメントや、eslint.config.js でルールを外して通さない",
  },
  {
    name: "整形",
    script: "format:check",
    fix: "`pnpm format` を実行して整形する",
  },
  {
    name: "型チェック",
    script: "typecheck",
    fix: "型が合うようにコードを直す。`any`、型の合わない `as`、`@ts-ignore`、`@ts-expect-error` で通さない",
  },
  {
    name: "テスト",
    script: "test",
    fix: "コードを直してテストを通す。テストを消す、skip する、期待値を今の出力に合わせるだけの書き換えで通さない",
  },
];

const why =
  "このリポジトリでは、lint・整形・型チェック・テストが通らないと作業を終えられない決まりです（N-07）。";

const cannotFix =
  "直せないとき: 自動ループなら loop/RUN.md の「5. 止める」の手順で止める（最後に main に戻ると、この検査は通る）。対話中なら、AskUserQuestion で直せない理由を伝えて判断を仰ぐ（文章で伝えて応答を終えようとしても、この検査に止められる）。どちらの場合も、検査の設定や hook を書き換えて通さない。";

/** 編集直後に Prettier が落ちるのは、自動で整形できないとき（構文エラーなど） */
export const editFormat: Check = {
  name: "整形",
  script: "format:check",
  fix: "Prettier がファイルを読めませんでした。出力の行にある構文エラーを直す",
};

/** 名前で検査を引く */
export function checkNamed(name: string): Check {
  const found = checks.find((c) => c.name === name);
  if (found === undefined) throw new Error(`検査 ${name} がありません`);
  return found;
}

/** 落ちた検査ごとに、ツールの出力と直し方を並べる */
export function failureMessage(
  when: "stop" | "edit",
  failures: { check: Check; output: string }[],
): string {
  const names = failures.map((f) => f.check.name).join("、");
  const lead =
    when === "stop"
      ? `作業を終える前の検査で ${names} が通らないため、終了を止めました。`
      : `編集したファイルで ${names} が通りません。今のうちに直してください。`;
  const sections = failures.map(
    (f) =>
      `## ${f.check.name}（pnpm ${f.check.script}）\n直し方: ${f.check.fix}\n${tail(f.output, 40, f.check.name === "lint")}`,
  );
  return [`${lead}${why}`, ...sections, cannotFix].join("\n\n");
}
