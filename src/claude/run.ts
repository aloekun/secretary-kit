import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";

export type ClaudeRunOptions = {
  /** 利用者の発言。標準入力で渡す */
  message: string;
  /** 会話の ID（UUID） */
  sessionId: string;
  /** 新規なら --session-id、続きなら --resume */
  mode: "new" | "resume";
  /** 秘書への指示文 */
  systemPrompt: string;
  model: string;
  /** --mcp-config に渡す設定 */
  mcpConfig: object;
  /** 許可するツール名（載せた機能のツールだけ） */
  allowedTools: readonly string[];
  /** 起動フォルダ。local/ の下の専用の空フォルダを呼び出し側が決める */
  cwd: string;
  /** 時間切れまでのミリ秒 */
  timeoutMs: number;
  /** 起動するコマンド。既定は claude。試験では偽の claude に差し替える */
  command?: string;
  /** コマンドの引数の前に足す引数（試験用） */
  commandArgs?: readonly string[];
};

export class ClaudeRunError extends Error {
  override name = "ClaudeRunError";
}

const REMOVED_ENV = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"];

export function buildArgs(o: ClaudeRunOptions): string[] {
  return [
    "-p",
    "--tools",
    "",
    "--strict-mcp-config",
    "--mcp-config",
    JSON.stringify(o.mcpConfig),
    "--allowedTools",
    o.allowedTools.join(","),
    "--permission-mode",
    "dontAsk",
    "--setting-sources",
    "",
    "--disable-slash-commands",
    "--system-prompt",
    o.systemPrompt,
    "--system-prompt-snapshot",
    "off",
    "--model",
    o.model,
    "--output-format",
    "stream-json",
    "--verbose",
    "--include-partial-messages",
    o.mode === "new" ? "--session-id" : "--resume",
    o.sessionId,
  ];
}

export function buildEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(base).filter(([key]) => !REMOVED_ENV.includes(key)),
  );
}

function textDelta(event: unknown): string | undefined {
  if (typeof event !== "object" || event === null) return undefined;
  const e = event as Record<string, unknown>;
  if (e["type"] !== "stream_event") return undefined;
  const inner = e["event"] as Record<string, unknown> | undefined;
  const delta = inner?.["delta"] as Record<string, unknown> | undefined;
  if (
    inner?.["type"] === "content_block_delta" &&
    delta?.["type"] === "text_delta"
  ) {
    return typeof delta["text"] === "string" ? delta["text"] : undefined;
  }
  return undefined;
}

/**
 * claude -p を起動し、返答の文字を届いた順に返す。
 * 失敗（見つからない、異常終了、時間切れ、結果がエラー）は ClaudeRunError を投げる。
 * 終わるときは必ず子プロセスを止める。
 */
export async function* streamClaude(
  o: ClaudeRunOptions,
): AsyncGenerator<string> {
  await mkdir(o.cwd, { recursive: true });
  const child = spawn(
    o.command ?? "claude",
    [...(o.commandArgs ?? []), ...buildArgs(o)],
    {
      cwd: o.cwd,
      env: buildEnv(process.env),
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );

  const state: { spawnError?: Error; timedOut: boolean } = { timedOut: false };
  child.on("error", (e) => {
    state.spawnError = e;
  });
  const timer = setTimeout(() => {
    state.timedOut = true;
    child.kill("SIGKILL");
  }, o.timeoutMs);
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-2000);
  });
  const closed = new Promise<number | null>((resolve) => {
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  child.stdin.on("error", () => {});
  child.stdin.end(o.message);

  try {
    let result: { isError: boolean; text: string } | undefined;
    for await (const line of createInterface({ input: child.stdout })) {
      let event: unknown;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      const text = textDelta(event);
      if (text !== undefined) {
        yield text;
        continue;
      }
      const e = event as Record<string, unknown> | null;
      if (e?.["type"] === "result") {
        result = {
          isError: e["is_error"] === true,
          text: typeof e["result"] === "string" ? e["result"] : "",
        };
      }
    }
    const code = await closed;
    if (state.spawnError) {
      throw new ClaudeRunError(
        `claude を起動できませんでした（${state.spawnError.message}）。claude がインストールされ、PATH にあるか確かめてください`,
      );
    }
    if (state.timedOut) {
      throw new ClaudeRunError(
        `claude が ${String(o.timeoutMs)} ミリ秒以内に終わらなかったので止めました`,
      );
    }
    if (code !== 0) {
      throw new ClaudeRunError(
        `claude が異常終了しました（終了コード ${String(code)}）: ${stderr.trim()}`,
      );
    }
    if (result === undefined) {
      throw new ClaudeRunError("claude が結果を返さずに終わりました");
    }
    if (result.isError) {
      throw new ClaudeRunError(`claude がエラーを返しました: ${result.text}`);
    }
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await closed;
    }
  }
}
