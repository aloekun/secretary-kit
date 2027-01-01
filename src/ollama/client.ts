import { z } from "zod";

export type OllamaOptions = {
  /** Ollama の接続先。例: http://127.0.0.1:11434 */
  baseUrl: string;
  model: string;
  /** 指示文 */
  system: string;
  /** 入力 */
  prompt: string;
  /** 時間切れまでのミリ秒 */
  timeoutMs: number;
};

export class OllamaError extends Error {
  override name = "OllamaError";
}

function isTimeout(e: unknown): boolean {
  return e instanceof Error && e.name === "TimeoutError";
}

function timeoutError(o: OllamaOptions): OllamaError {
  return new OllamaError(
    `Ollama の返事が ${String(o.timeoutMs)} ミリ秒以内に来ませんでした: ${o.baseUrl}。モデルの読み込みに時間がかかっているか、PC の負荷が高い可能性があります。しばらく待って、もう一度試してください`,
  );
}

const responseSchema = z.object({ response: z.string() });

/** Ollama の /api/generate に 1 回問い合わせ、返答の文を返す。 */
export async function generate(o: OllamaOptions): Promise<string> {
  const url = new URL("/api/generate", o.baseUrl);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        system: o.system,
        prompt: o.prompt,
        stream: false,
      }),
      signal: AbortSignal.timeout(o.timeoutMs),
    });
  } catch (e) {
    if (isTimeout(e)) throw timeoutError(o);
    throw new OllamaError(
      `Ollama につながりません: ${o.baseUrl}。Ollama が起動しているか、設定の ollama.baseUrl が正しいかを確かめてください`,
    );
  }
  if (res.status === 404) {
    throw new OllamaError(
      `Ollama にモデル ${o.model} がありません。\`ollama pull ${o.model}\` で入れるか、設定の ollama.model を、入れてあるモデルの名前に直してください`,
    );
  }
  if (!res.ok) {
    throw new OllamaError(
      `Ollama がエラーを返しました（HTTP ${String(res.status)}）: ${o.baseUrl}。Ollama の記録を確かめてください`,
    );
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    if (isTimeout(e)) throw timeoutError(o);
    throw new OllamaError(
      `Ollama の返事を読めませんでした: ${o.baseUrl}。接続先が Ollama か確かめてください`,
    );
  }
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    throw new OllamaError(
      `Ollama の返事の形が想定と違います: ${o.baseUrl}。接続先が Ollama か、Ollama のバージョンが古くないかを確かめてください`,
    );
  }
  return parsed.data.response;
}
