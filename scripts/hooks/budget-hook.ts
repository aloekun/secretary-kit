// 実行の上限を数える hook（N-07）。UserPromptSubmit、PermissionRequest、PreToolUse で呼ぶ
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { type Budget, budgetFile, fresh, onToolCall } from "./budget.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as {
  session_id?: string;
  hook_event_name?: string;
  tool_name?: string;
};
const now = Date.now();
const file = budgetFile(input.session_id);
// クラウドの実行には答える人がいないので、許可の確認を待ちとみなさない
const remote = process.env["CLAUDE_CODE_REMOTE"] === "true";

// 状態が無いか読めない（並列の書き込みで壊れたなど）ときは、その時点から数え始める
function load(): Budget {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Budget;
  } catch {
    return fresh(now);
  }
}

function next(before: Budget): Budget {
  const event = input.hook_event_name;
  if (event === "UserPromptSubmit") return fresh(now);
  const asking =
    event === "PreToolUse" && input.tool_name === "AskUserQuestion";
  if ((event === "PermissionRequest" && !remote) || asking) {
    return { ...before, waiting: true };
  }
  if (event !== "PreToolUse") return before;
  const { budget, verdict } = onToolCall(before, now);
  if (verdict.kind !== "allow") {
    const output =
      verdict.kind === "deny"
        ? {
            permissionDecision: "deny",
            permissionDecisionReason: verdict.message,
          }
        : { additionalContext: verdict.message };
    console.log(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PreToolUse", ...output },
      }),
    );
  }
  return budget;
}

// 一時ファイルに書いてから置き換え、読み途中のファイルを壊さない
const temp = `${file}.${String(process.pid)}`;
writeFileSync(
  temp,
  JSON.stringify(next(existsSync(file) ? load() : fresh(now))),
);
renameSync(temp, file);
