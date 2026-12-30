import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ConfigError, loadConfig, selectFeatures } from "./config.js";
import type { Feature } from "./features/feature.js";

const feature = (name: string): Feature => ({
  name,
  instructions: `${name}の指示`,
  tools: [
    {
      name: `${name}_tool`,
      description: "試験用",
      inputSchema: z.object({}),
      handler: () => Promise.resolve("ok"),
    },
  ],
});

const base = {
  character: { name: "A", tone: "丁寧" },
  model: "sonnet",
};

async function writeTmp(content: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "sk-"));
  const p = join(dir, "secretary.json");
  await writeFile(p, content);
  return p;
}

describe("selectFeatures", () => {
  it("設定に書いた機能だけを返す", () => {
    const got = selectFeatures({ ...base, features: { a: {} } }, [
      feature("a"),
      feature("b"),
    ]);
    expect(got.map((f) => f.name)).toEqual(["a"]);
  });

  it("知らない機能名はエラーで、使える機能を示す", () => {
    expect(() =>
      selectFeatures({ ...base, features: { zzz: {} } }, [feature("a")]),
    ).toThrow(/zzz.*使える機能: a/);
  });
});

describe("loadConfig", () => {
  it("ファイルが無いと、見本をコピーするよう案内する", async () => {
    await expect(loadConfig("/nonexistent/secretary.json")).rejects.toThrow(
      /見つかりません.*examples\/secretary\.json/,
    );
  });

  it("JSON が壊れていると、直し方を示す", async () => {
    const p = await writeTmp("{ broken");
    await expect(loadConfig(p)).rejects.toThrow(/JSON が壊れて/);
    await expect(loadConfig(p)).rejects.toBeInstanceOf(ConfigError);
  });

  it("形が違うと、場所を示す", async () => {
    const p = await writeTmp(
      JSON.stringify({ ...base, model: "", features: {} }),
    );
    await expect(loadConfig(p)).rejects.toThrow(/model/);
  });

  it("予約キー __proto__ の機能名は断る", async () => {
    const p = await writeTmp(
      `{"features":{"__proto__":{}},"character":{"name":"A","tone":"丁寧"},"model":"sonnet"}`,
    );
    await expect(loadConfig(p)).rejects.toThrow(/__proto__/);
  });

  it("JSON のエラーに設定の中身を含めない", async () => {
    // Node の例外文に全体が載る短さにする。長いと途中で切られ、漏れても気づけない
    const p = await writeTmp(`{"k": himitsu}`);
    const error: unknown = await loadConfig(p).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfigError);
    expect(String(error)).not.toContain("himitsu");
  });

  it("ollama は省略でき、接続先を省くと既定になり、モデル名が無いとエラーになる", async () => {
    const mk = (ollama: unknown) =>
      writeTmp(JSON.stringify({ ...base, features: {}, ollama }));
    const ok = await loadConfig(await mk({ model: "m" }));
    expect(ok.ollama?.baseUrl).toBe("http://127.0.0.1:11434");
    const none = await writeTmp(JSON.stringify({ ...base, features: {} }));
    expect((await loadConfig(none)).ollama).toBeUndefined();
    await expect(loadConfig(await mk({ baseUrl: "x" }))).rejects.toThrow(
      /ollama\.model/,
    );
  });

  it("見本が検査を通る", async () => {
    const config = await loadConfig("examples/secretary.json");
    expect(config.character.name).not.toBe("");
    expect(config.ollama).toBeDefined();
    expect(config.ollama?.model).not.toBe("");
  });
});
