import type { Transport } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Feature } from "../features/feature.js";
import { createMcpServer } from "./server.js";

type Msg = Record<string, unknown>;

/** 試験用の通信路。送った要求への応答を順に受け取る。 */
class FakeTransport implements Transport {
  onmessage?: Transport["onmessage"];
  onclose?: () => void;
  onerror?: (error: Error) => void;
  readonly received: Msg[] = [];
  start(): Promise<void> {
    return Promise.resolve();
  }
  send(message: unknown): Promise<void> {
    this.received.push(message as Msg);
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
  async request(id: number, method: string, params: Msg): Promise<Msg> {
    this.onmessage?.({ jsonrpc: "2.0", id, method, params });
    for (let i = 0; i < 100; i++) {
      const r = this.received.find((m) => m["id"] === id);
      if (r) return r;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`応答が来ません: ${method}`);
  }
}

const testFeature: Feature = {
  name: "test",
  instructions: "試験用",
  tools: [
    {
      name: "echo",
      description: "入力をそのまま返す",
      inputSchema: z.object({ text: z.string() }),
      handler: (input) =>
        Promise.resolve(`echo: ${(input as { text: string }).text}`),
    },
    {
      name: "boom",
      description: "いつも例外を投げる",
      inputSchema: z.object({}),
      handler: () => Promise.reject(new Error("爆発した")),
    },
  ],
};

async function connect(): Promise<FakeTransport> {
  const transport = new FakeTransport();
  await createMcpServer([testFeature]).connect(transport);
  await transport.request(1, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  return transport;
}

describe("createMcpServer", () => {
  it("載せた機能のツールを一覧に出し、呼び出せる", async () => {
    const t = await connect();
    const list = await t.request(2, "tools/list", {});
    const names = (list["result"] as { tools: { name: string }[] }).tools.map(
      (x) => x.name,
    );
    expect(names).toEqual(["echo", "boom"]);
    const call = await t.request(3, "tools/call", {
      name: "echo",
      arguments: { text: "やあ" },
    });
    expect(call["result"]).toMatchObject({
      content: [{ type: "text", text: "echo: やあ" }],
    });
  });

  it("引数の形が違うと、落ちずにエラーを返し、その後も使える", async () => {
    const t = await connect();
    const bad = await t.request(2, "tools/call", {
      name: "echo",
      arguments: { text: 1 },
    });
    const failed =
      bad["error"] !== undefined || (bad["result"] as Msg)["isError"] === true;
    expect(failed).toBe(true);
    const ok = await t.request(3, "tools/call", {
      name: "echo",
      arguments: { text: "a" },
    });
    expect(ok["result"]).toMatchObject({ content: [{ text: "echo: a" }] });
  });

  it("ツールの処理が例外を投げても、落ちずにエラーを返し、その後も使える", async () => {
    const t = await connect();
    const r = await t.request(2, "tools/call", { name: "boom", arguments: {} });
    expect(r["result"]).toMatchObject({ isError: true });
    expect(JSON.stringify(r["result"])).toContain("爆発した");
    const ok = await t.request(3, "tools/call", {
      name: "echo",
      arguments: { text: "b" },
    });
    expect(ok["result"]).toMatchObject({ content: [{ text: "echo: b" }] });
  });
});
