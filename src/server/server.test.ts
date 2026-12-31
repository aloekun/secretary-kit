import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createConversationStore } from "../conversation/store.js";
import { startChatServer } from "./server.js";

// 偽の claude。mode が slow なら少し待ち、crash なら異常終了する
const FAKE = `
const mode = process.argv[2];
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  const delta = (t) => JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: t } } });
  if (mode === "crash") process.exit(3);
  const done = () => { console.log(delta("返答:" + input)); console.log(JSON.stringify({ type: "result", is_error: false, result: "x" })); };
  if (mode === "slow") setTimeout(done, 300); else done();
});
`;

let dir: string;
let port = 0;
let close: () => void = () => {};
let mode = "ok";

type Res = { status: number; body: string };
function call(
  method: string,
  path: string,
  o: { host?: string; origin?: string; body?: string } = {},
): Promise<Res> {
  return new Promise((ok, ng) => {
    const headers: Record<string, string> = {
      host: o.host ?? `127.0.0.1:${String(port)}`,
    };
    if (o.origin !== undefined) headers["origin"] = o.origin;
    const req = request(
      { port, host: "127.0.0.1", method, path, headers },
      (res) => {
        let body = "";
        res.on("data", (d: Buffer) => (body += d.toString()));
        res.on("end", () => {
          ok({ status: res.statusCode ?? 0, body });
        });
      },
    );
    req.on("error", ng);
    req.end(o.body);
  });
}
const same = () => `http://127.0.0.1:${String(port)}`;
const say = (message: string, extra = {}) =>
  call("POST", "/api/chat", {
    origin: same(),
    body: JSON.stringify({ message }),
    ...extra,
  });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "chat-server-"));
  await mkdir(join(dir, "public"));
  await writeFile(join(dir, "public", "index.html"), "<p>画面</p>");
  await writeFile(join(dir, "secret.txt"), "秘密");
  await writeFile(join(dir, "fake.mjs"), FAKE);
  const started = await startChatServer(
    {
      features: [
        {
          name: "f",
          instructions: "指示",
          tools: [
            {
              name: "t",
              description: "d",
              inputSchema: z.object({}),
              handler: () => Promise.resolve(""),
            },
          ],
        },
      ],
      store: createConversationStore({ dir: join(dir, "conv") }),
      publicDir: join(dir, "public"),
      model: "m",
      mcpServer: { command: "node", args: ["x"] },
      claudeCwd: join(dir, "work"),
      claude: {
        command: process.execPath,
        get commandArgs() {
          return [join(dir, "fake.mjs"), mode];
        },
      },
    },
    0,
  );
  port = started.port;
  close = () => started.server.close();
});
afterAll(() => {
  close();
});

describe("チャット用のサーバー", () => {
  it("発言から返答までが API を通して届き、記録に残る", async () => {
    const r = await say("やあ");
    expect(r.status).toBe(200);
    expect(r.body).toContain('{"type":"text","text":"返答:やあ"}');
    expect(r.body).toContain('{"type":"done"}');
    const h = JSON.parse((await call("GET", "/api/history")).body) as {
      role: string;
      text: string;
    }[];
    expect(h.map((x) => [x.role, x.text])).toEqual([
      ["user", "やあ"],
      ["assistant", "返答:やあ"],
    ]);
  });

  it("画面のファイルを返し、公開するフォルダの外は返さない", async () => {
    expect((await call("GET", "/")).body).toContain("画面");
    for (const p of [
      "/../secret.txt",
      "/%2e%2e/secret.txt",
      "/..%2fsecret.txt",
    ]) {
      expect((await call("GET", p)).status).toBe(404);
    }
    expect((await call("GET", "/%zz")).status).toBe(400);
  });

  it("ほかの Origin と知らない Host を断る", async () => {
    expect((await say("a", { origin: "http://evil.example" })).status).toBe(
      403,
    );
    expect(
      (
        await say("a", {
          origin: `http://localhost:${String(port)}.evil.example`,
        })
      ).status,
    ).toBe(403);
    expect(
      (await call("POST", "/api/chat", { body: '{"message":"a"}' })).status,
    ).toBe(403);
    expect((await say("a", { host: "evil.example" })).status).toBe(403);
    expect((await call("GET", "/", { host: "evil.example" })).status).toBe(403);
    expect(
      (await call("GET", "/api/history", { origin: "http://evil.example" }))
        .status,
    ).toBe(403);
  });

  it("返答中の発言を断り、失敗した後は送れる", async () => {
    mode = "slow";
    const first = say("ひとつめ");
    await new Promise((r) => setTimeout(r, 100));
    expect((await say("ふたつめ")).status).toBe(409);
    expect((await first).body).toContain('"type":"done"');
    mode = "crash";
    expect((await say("失敗")).body).toContain('"type":"error"');
    mode = "ok";
    const after = await say("次");
    expect(after.status).toBe(200);
    expect(after.body).toContain('"type":"done"');
  });

  it("形の違う発言は 400", async () => {
    expect(
      (await call("POST", "/api/chat", { origin: same(), body: "{" })).status,
    ).toBe(400);
  });
});
