import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Feature } from "./features/feature.js";

export const secretaryConfigSchema = z.strictObject({
  /** 使う機能の名前と、機能ごとの設定 */
  features: z.record(z.string(), z.record(z.string(), z.unknown())),
  character: z.strictObject({
    name: z.string().min(1),
    tone: z.string().min(1),
  }),
  model: z.string().min(1),
  /** 決まった時刻に動く機能が使うローカル LLM（Ollama）。省略すると既定の接続先を使う */
  ollama: z
    .strictObject({
      baseUrl: z.url().default("http://127.0.0.1:11434"),
      model: z.string().min(1),
    })
    .optional(),
});

export type SecretaryConfig = z.infer<typeof secretaryConfigSchema>;

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** 設定ファイルを読んで検査する。 */
export async function loadConfig(path: string): Promise<SecretaryConfig> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ConfigError(
        `設定ファイルが見つかりません: ${path}。examples/secretary.json を local/secretary.json にコピーして、自分用に書き換えてください`,
      );
    }
    throw new ConfigError(`設定ファイルを読めません: ${path}（${String(e)}）`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ConfigError(
      `設定ファイルの JSON が壊れています: ${path}。カンマや引用符を確かめて直してください`,
    );
  }
  if (
    typeof json === "object" &&
    json !== null &&
    "features" in json &&
    typeof json.features === "object" &&
    json.features !== null &&
    Object.hasOwn(json.features, "__proto__")
  ) {
    throw new ConfigError(
      `設定の内容が正しくありません: ${path}。features.__proto__: この名前は機能名に使えません。設定から消してください`,
    );
  }
  const parsed = secretaryConfigSchema.safeParse(json);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(最上位)"}: ${i.message}`)
      .join("; ");
    throw new ConfigError(
      `設定の内容が正しくありません: ${path}。${detail}。examples/secretary.json の形に合わせて直してください`,
    );
  }
  return parsed.data;
}

/** 設定に名前を書いた機能だけを返す。知らない名前があればエラーにする。 */
export function selectFeatures(
  config: SecretaryConfig,
  available: readonly Feature[],
): Feature[] {
  const byName = new Map(available.map((f) => [f.name, f]));
  const unknown = Object.keys(config.features).filter((n) => !byName.has(n));
  if (unknown.length > 0) {
    throw new ConfigError(
      `知らない機能名が設定にあります: ${unknown.join(", ")}。使える機能: ${[...byName.keys()].join(", ") || "(なし)"}。名前の綴りを直すか、設定から消してください`,
    );
  }
  return Object.keys(config.features).flatMap((n) => byName.get(n) ?? []);
}
