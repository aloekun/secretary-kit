// 使い方: node scripts/check-pr-size.ts <base ref>
import { execFileSync } from "node:child_process";
import { defaultLimits, evaluate, parseNumstat } from "./pr-size.ts";

const base = process.argv[2];
if (base === undefined) {
  console.error("使い方: node scripts/check-pr-size.ts <base ref>");
  process.exit(2);
}

const numstat = execFileSync(
  "git",
  ["diff", "--numstat", "--no-renames", `${base}...HEAD`],
  { encoding: "utf8" },
);
const result = evaluate(parseNumstat(numstat));

for (const change of result.counted) {
  console.log(
    `  +${String(change.added)} -${String(change.deleted)}\t${change.path}`,
  );
}
if (result.excluded.length > 0) {
  console.log(
    `数えないファイル: ${result.excluded.map((c) => c.path).join(", ")}`,
  );
}
console.log(
  `変更 ${String(result.lines)} 行 / 上限 ${String(defaultLimits.maxLines)} 行、` +
    `${String(result.files)} ファイル / 上限 ${String(defaultLimits.maxFiles)} ファイル`,
);

if (!result.ok) {
  console.error(
    "PR が大きすぎます。作業を分け、残りは次の PR に回してください（F-05）",
  );
  process.exit(1);
}
