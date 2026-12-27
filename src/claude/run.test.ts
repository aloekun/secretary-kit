import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ClaudeRunError, streamClaude, type ClaudeRunOptions } from "./run.js";

let dir: string;
let fake: string;

// 偽の claude。引数と環境変数を dump に書き、FAKE_MODE で振る舞いを変える
const FAKE = `
import { writeFileSync } from "node:fs";
const mode = process.argv[2];
writeFileSync(process.argv[3], JSON.stringify({ args: process.argv.slice(4), env: Object.fromEntries(["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"].filter((k) => k in process.env).map((k) => [k, "set"])), cwd: process.cwd(), pid: process.pid }));
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const delta = (t) => JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: t } } });
  if (mode === "crash") { process.stderr.write("boom"); process.exit(3); }
  if (mode === "hang") { setInterval(() => {}, 1000); return; }
  console.log(delta("こん"));
  if (mode === "partial") { setInterval(() => {}, 1000); return; }
  console.log("not json");
  console.log(delta("にちは " + input));
  const isError = mode === "error";
  console.log(JSON.stringify({ type: "result", is_error: isError, result: isError ? "失敗" : "こんにちは" }));
});
`;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "claude-run-"));
  fake = join(dir, "fake.mjs");
  await writeFile(fake, FAKE);
});

function opts(
  mode: string,
  extra: Partial<ClaudeRunOptions> = {},
): ClaudeRunOptions & { dump: string } {
  const dump = join(dir, `dump-${mode}-${String(Math.random())}.json`);
  return {
    message: "やあ",
    sessionId: "11111111-1111-4111-8111-111111111111",
    mode: "new",
    systemPrompt: "あなたは秘書です",
    model: "m",
    mcpConfig: { mcpServers: {} },
    allowedTools: ["mcp__a__t1", "mcp__a__t2"],
    cwd: join(dir, "work"),
    timeoutMs: 10_000,
    command: process.execPath,
    commandArgs: [fake, mode, dump],
    dump,
    ...extra,
  };
}

type Dump = {
  args: string[];
  env: Record<string, string | undefined>;
  cwd: string;
  pid: number;
};

async function collect(o: ClaudeRunOptions): Promise<string[]> {
  const out: string[] = [];
  for await (const t of streamClaude(o)) out.push(t);
  return out;
}

describe("streamClaude", () => {
  it("返答の文字を届いた順に受け取れる", async () => {
    expect(await collect(opts("ok"))).toEqual(["こん", "にちは やあ"]);
  });

  it("組み込みツールを外し、続きでも指示文を渡し、API キーを渡さない", async () => {
    process.env["ANTHROPIC_API_KEY"] = "k";
    process.env["ANTHROPIC_AUTH_TOKEN"] = "t";
    try {
      for (const mode of ["new", "resume"] as const) {
        const o = opts("ok", { mode });
        await collect(o);
        const d = JSON.parse(await readFile(o.dump, "utf8")) as Dump;
        const a = d.args;
        const at = (flag: string) => a[a.indexOf(flag) + 1];
        expect(at("--tools")).toBe("");
        expect(a).toContain("--strict-mcp-config");
        expect(at("--allowedTools")).toBe("mcp__a__t1,mcp__a__t2");
        expect(at("--permission-mode")).toBe("dontAsk");
        expect(at("--setting-sources")).toBe("");
        expect(a).toContain("--disable-slash-commands");
        expect(at("--system-prompt")).toBe("あなたは秘書です");
        expect(at("--system-prompt-snapshot")).toBe("off");
        expect(at("--output-format")).toBe("stream-json");
        expect(a).toContain("--include-partial-messages");
        expect(a).not.toContain("--bare");
        expect(at(mode === "new" ? "--session-id" : "--resume")).toBe(
          o.sessionId,
        );
        expect(a).not.toContain(mode === "new" ? "--resume" : "--session-id");
        expect(d.env["ANTHROPIC_API_KEY"]).toBeUndefined();
        expect(d.env["ANTHROPIC_AUTH_TOKEN"]).toBeUndefined();
        expect(d.cwd).toContain("work");
      }
    } finally {
      delete process.env["ANTHROPIC_API_KEY"];
      delete process.env["ANTHROPIC_AUTH_TOKEN"];
    }
  });

  it("異常終了でエラーになる", async () => {
    await expect(collect(opts("crash"))).rejects.toThrow(/異常終了.*3.*boom/);
  });

  it("結果がエラーならエラーになる", async () => {
    await expect(collect(opts("error"))).rejects.toThrow(ClaudeRunError);
  });

  it("claude が見つからないとエラーになる", async () => {
    await expect(
      collect(
        opts("ok", { command: join(dir, "no-such-claude"), commandArgs: [] }),
      ),
    ).rejects.toThrow(/起動できませんでした/);
  });

  it("時間切れで子プロセスを止めてエラーになる", async () => {
    const start = Date.now();
    await expect(collect(opts("hang", { timeoutMs: 300 }))).rejects.toThrow(
      /止めました/,
    );
    expect(Date.now() - start).toBeLessThan(5000);
  });

  it("正常に終わった後、受け取る側が期限より遅れて読んでもエラーにしない", async () => {
    const out: string[] = [];
    for await (const t of streamClaude(opts("ok", { timeoutMs: 300 }))) {
      out.push(t);
      if (out.length === 1) await new Promise((r) => setTimeout(r, 700));
    }
    expect(out).toEqual(["こん", "にちは やあ"]);
  });

  it("受け取る側が途中でやめても子プロセスを残さない", async () => {
    const o = opts("partial");
    for await (const t of streamClaude(o)) {
      expect(t).toBe("こん");
      break;
    }
    const d = JSON.parse(await readFile(o.dump, "utf8")) as Dump;
    expect(() => process.kill(d.pid, 0)).toThrow();
  });
});
