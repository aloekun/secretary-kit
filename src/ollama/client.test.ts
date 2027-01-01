import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { generate, OllamaError } from "./client.js";

let servers: Server[] = [];
afterEach(async () => {
  const all = servers;
  servers = [];
  for (const s of all) {
    s.closeAllConnections();
    if (s.listening) await new Promise((r) => s.close(r));
  }
});

async function start(
  handler: Parameters<typeof createServer>[1],
): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

const base = { model: "m1", system: "指示", prompt: "入力", timeoutMs: 2000 };

describe("generate", () => {
  it("指示文と入力を渡して返答を受け取る", async () => {
    let body = "";
    const baseUrl = await start((req, res) => {
      req.on("data", (c) => (body += String(c)));
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ response: "こんにちは" }));
      });
    });
    expect(await generate({ ...base, baseUrl })).toBe("こんにちは");
    expect(JSON.parse(body)).toEqual({
      model: "m1",
      system: "指示",
      prompt: "入力",
      stream: false,
    });
  });

  it("つながらないときは、起動と設定の確認を促すエラーになる", async () => {
    const baseUrl = await start(() => {});
    await new Promise((r) => servers.at(-1)?.close(r));
    await expect(generate({ ...base, baseUrl })).rejects.toThrow(
      /つながりません.*ollama\.baseUrl/,
    );
  });

  it("時間切れのときは、時間切れだと分かるエラーになる", async () => {
    const baseUrl = await start(() => {});
    await expect(generate({ ...base, baseUrl, timeoutMs: 50 })).rejects.toThrow(
      /50 ミリ秒以内/,
    );
  });

  it("本文の受信中に時間切れになっても、時間切れだと分かる", async () => {
    const baseUrl = await start((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write('{"response":');
    });
    await expect(
      generate({ ...base, baseUrl, timeoutMs: 100 }),
    ).rejects.toThrow(/100 ミリ秒以内/);
  });

  it("モデルが無いときは、入れ方が分かるエラーになる", async () => {
    const baseUrl = await start((_req, res) => {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "model not found" }));
    });
    await expect(generate({ ...base, baseUrl })).rejects.toThrow(
      /モデル m1 がありません.*ollama pull m1/,
    );
  });

  it("そのほかのエラーと、形の違う返事も OllamaError になる", async () => {
    const a = await start((_req, res) => {
      res.statusCode = 500;
      res.end("x");
    });
    await expect(generate({ ...base, baseUrl: a })).rejects.toThrow(
      OllamaError,
    );
    const b = await start((_req, res) => res.end("{}"));
    await expect(generate({ ...base, baseUrl: b })).rejects.toThrow(
      /形が想定と違います/,
    );
  });
});
