// 実行の上限を数える hook（N-07）。UserPromptSubmit、PreToolUse、PermissionRequest、PostToolUse で呼ぶ。
// クラウドでは実行の始まりから通算する
import { readFileSync } from "node:fs";
import {
  append,
  budgetFile,
  type Entry,
  readEntries,
  summarize,
  verdict,
} from "./budget.ts";

const input = JSON.parse(readFileSync(0, "utf8")) as {
  session_id?: string;
  hook_event_name?: string;
  tool_name?: string;
  tool_use_id?: string;
  agent_id?: string;
};
const file = budgetFile(input.session_id);
const { tool_name: tool, tool_use_id: id } = input;
const base = {
  t: Date.now(),
  a: input.agent_id ?? "main",
  ...(id === undefined ? {} : { id }),
  ...(tool === undefined ? {} : { tool }),
};

// クラウドの無人の実行には答える人がいない。そこで動くメッセージ送信の hook は、
// Claude Code が自分で始めたターン（裏の作業の完了通知、/loop など）なので、何があっても数え直さない
const remote = process.env["CLAUDE_CODE_REMOTE"] === "true";

/** 許可の確認には tool_use_id が無いので、同じエージェントの同じツールの、まだ動いていない直前の呼び出しを探す */
function pendingCall(entries: Entry[]): string | undefined {
  const posted = new Set(
    entries.filter((e) => e.k === "post").map((e) => e.id),
  );
  return entries
    .filter(
      (e) => e.k === "call" && (e.a ?? "main") === base.a && e.tool === tool,
    )
    .filter((e) => !posted.has(e.id))
    .at(-1)?.id;
}

const event = input.hook_event_name;
if (event === "UserPromptSubmit" && !remote) {
  append(file, { ...base, k: "reset" });
} else if (event === "PermissionRequest" && !remote) {
  const call = pendingCall(readEntries(file));
  if (call !== undefined) append(file, { ...base, k: "wait", id: call });
} else if (event === "PostToolUse" && !remote) {
  append(file, { ...base, k: "post" });
} else if (event === "PreToolUse") {
  append(file, { ...base, k: "call" });
  if (tool === "AskUserQuestion" && !remote)
    append(file, { ...base, k: "wait" });
  // 猶予を使い切った後は、AskUserQuestion も含めてすべて拒否する
  const v = verdict(summarize(readEntries(file), base.t));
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
