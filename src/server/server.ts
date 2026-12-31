import { readFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { z } from "zod";
import { streamClaude, type ClaudeRunOptions } from "../claude/run.js";
import type { createConversationStore } from "../conversation/store.js";
import type { Feature } from "../features/feature.js";

const MAX_BODY = 1_000_000;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const chatBody = z.object({ message: z.string().min(1) });

export type ChatServerOptions = {
  features: readonly Feature[];
  store: ReturnType<typeof createConversationStore>;
  /** 画面のファイルを置いたフォルダ。この外のファイルは返さない */
  publicDir: string;
  model: string;
  /** MCP サーバーの起動方法（--mcp-config に渡す） */
  mcpServer: { command: string; args: string[] };
  /** claude -p の起動フォルダ（local/ の下の専用の空フォルダ） */
  claudeCwd: string;
  timeoutMs?: number;
  /** 試験では偽の claude に差し替える */
  claude?: Pick<ClaudeRunOptions, "command" | "commandArgs">;
};

function send(
  res: ServerResponse,
  status: number,
  body: string,
  type = "text/plain; charset=utf-8",
): void {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_BODY) return undefined;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** 127.0.0.1 だけで待ち受けるチャット用のサーバー（P-05、P-12）。port 0 なら空いている番号を使う */
export async function startChatServer(
  o: ChatServerOptions,
  port: number,
): Promise<{ server: Server; port: number }> {
  let busy = false;
  const root = resolve(o.publicDir);
  let allowed: string[] = [];

  async function chat(req: IncomingMessage, res: ServerResponse) {
    const raw = await readBody(req);
    const parsed = chatBody.safeParse(
      (() => {
        try {
          return JSON.parse(raw ?? "") as unknown;
        } catch {
          return undefined;
        }
      })(),
    );
    if (!parsed.success) {
      send(
        res,
        400,
        '発言は { "message": "..." } の形で、1 MB 以内で送ってください',
      );
      return;
    }
    if (busy) {
      send(res, 409, "返答中です。終わってから送ってください");
      return;
    }
    busy = true;
    try {
      const turn = await o.store.nextTurn();
      await o.store.append(turn, "user", parsed.data.message);
      res.writeHead(200, {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
      });
      const line = (v: object) => res.write(`${JSON.stringify(v)}\n`);
      let answer = "";
      try {
        const names = o.features.flatMap((f) =>
          f.tools.map((t) => `mcp__secretary-kit__${t.name}`),
        );
        for await (const text of streamClaude({
          message: parsed.data.message,
          sessionId: turn.sessionId,
          mode: turn.mode,
          systemPrompt: o.features.map((f) => f.instructions).join("\n\n"),
          model: o.model,
          mcpConfig: {
            mcpServers: { "secretary-kit": { type: "stdio", ...o.mcpServer } },
          },
          allowedTools: names,
          cwd: o.claudeCwd,
          timeoutMs: o.timeoutMs ?? 600_000,
          ...o.claude,
        })) {
          answer += text;
          line({ type: "text", text });
        }
        await o.store.append(turn, "assistant", answer);
        line({ type: "done" });
      } catch (e) {
        line({
          type: "error",
          message: e instanceof Error ? e.message : String(e),
        });
      }
      res.end();
    } catch (e) {
      console.error("会話の処理に失敗しました:", e);
      if (res.headersSent) res.end();
      else send(res, 500, e instanceof Error ? e.message : String(e));
    } finally {
      busy = false;
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const host = req.headers.host ?? "";
    if (!allowed.includes(host)) {
      send(res, 403, "このホスト名では使えません");
      return;
    }
    const origin = req.headers.origin;
    if (
      origin !== undefined
        ? !allowed.includes(origin.replace(/^http:\/\//, "")) ||
          !origin.startsWith("http://")
        : req.method === "POST"
    ) {
      send(res, 403, "この画面以外からの要求は受け付けません");
      return;
    }
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (path === "/api/chat") {
      if (req.method === "POST") await chat(req, res);
      else send(res, 405, "POST で送ってください");
      return;
    }
    if (path === "/api/history") {
      send(
        res,
        200,
        JSON.stringify(await o.store.readToday()),
        "application/json; charset=utf-8",
      );
      return;
    }
    if (req.method !== "GET") {
      send(res, 405, "GET で取得してください");
      return;
    }
    let rel: string;
    try {
      rel = decodeURIComponent(path === "/" ? "/index.html" : path);
    } catch {
      send(res, 400, "パスが正しくありません");
      return;
    }
    const file = resolve(join(root, rel));
    if (file !== root && !file.startsWith(root + sep)) {
      send(res, 404, "見つかりません");
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      send(res, 404, "見つかりません");
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      console.error("要求の処理に失敗しました:", e);
      if (!res.headersSent) send(res, 500, "サーバーの内部エラーです");
      else res.end();
    });
  });
  await new Promise<void>((ok, ng) => {
    server.once("error", ng);
    server.listen(port, "127.0.0.1", ok);
  });
  const actual = (server.address() as { port: number }).port;
  allowed = [`127.0.0.1:${String(actual)}`, `localhost:${String(actual)}`];
  return { server, port: actual };
}
