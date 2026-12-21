// 実行の上限を数える hook（N-07）。UserPromptSubmit と PreToolUse で呼ぶ。クラウドでは実行の始まりから通算する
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
};
const file = budgetFile(input.session_id);
const t = Date.now();

// クラウドの無人の実行にはメッセージを送る人がいない。そこで動くメッセージ送信の hook は、
// Claude Code が自分で始めたターン（裏の作業の完了通知、/loop など）なので数え直さない
const remote = process.env["CLAUDE_CODE_REMOTE"] === "true";

if (input.hook_event_name === "UserPromptSubmit" && !remote) {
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
