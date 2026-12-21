// 実行の上限を数える hook（N-07）。UserPromptSubmit、PreToolUse、AskUserQuestion の PostToolUse で呼ぶ。クラウドでは実行の始まりから通算する
import { readFileSync } from "node:fs";
import {
  append,
  budgetFile,
  readEntries,
  summarize,
  verdict,
} from "./budget.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as {
  session_id?: string;
  hook_event_name?: string;
  tool_name?: string;
};
const file = budgetFile(input.session_id);
const t = Date.now();

// クラウドの無人の実行にはメッセージを送る人がいない。そこで動くメッセージ送信の hook は、
// Claude Code が自分で始めたターン（裏の作業の完了通知、/loop など）なので数え直さない
const remote = process.env["CLAUDE_CODE_REMOTE"] === "true";

// 質問の PostToolUse は人が答えたときに動く。待ちの始まりと終わりが 1 回の呼び出しで対になるので、
// 待った時間を差し引かずに、答えた時点から数え直す
const answered =
  input.hook_event_name === "PostToolUse" &&
  input.tool_name === "AskUserQuestion";

if ((input.hook_event_name === "UserPromptSubmit" || answered) && !remote) {
  append(file, { t, k: "reset" });
} else if (input.hook_event_name === "PreToolUse") {
  append(file, { t, k: "call" });
  const v = verdict(summarize(readEntries(file), t));
  if (v.kind !== "allow") {
    const output =
      v.kind === "deny"
        ? { permissionDecision: "deny", permissionDecisionReason: v.message }
        : { additionalContext: v.message };
    console.log(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PreToolUse", ...output },
      }),
    );
  }
}
