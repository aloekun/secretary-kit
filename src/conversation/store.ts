import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const recordSchema = z.object({
  at: z.string(),
  sessionId: z.string(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
});

export type ConversationRecord = z.infer<typeof recordSchema>;

export type ConversationStoreOptions = {
  /** 記録の置き場所。local/conversations/ を呼び出し側が決める */
  dir: string;
  /** 現在の時刻。試験では外から渡す */
  now?: () => Date;
  /** 新しい会話の ID を作る。既定は UUID */
  newId?: () => string;
};

export type ConversationTurn = { sessionId: string; mode: "new" | "resume" };

/** PC の時刻での日付（YYYY-MM-DD） */
export function localDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${String(d.getFullYear())}-${mm}-${dd}`;
}

/**
 * 会話を 1 日ごとに区切って記録する。状態はファイルから読むので、作り直しても続けられる。
 * Claude Code が自分で残す記録ファイルは読まない。
 */
export function createConversationStore(o: ConversationStoreOptions) {
  const now = o.now ?? (() => new Date());
  const newId = o.newId ?? randomUUID;
  const file = () => join(o.dir, `${localDate(now())}.jsonl`);

  async function readToday(): Promise<ConversationRecord[]> {
    let text: string;
    try {
      text = await readFile(file(), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line, i) => {
        try {
          return recordSchema.parse(JSON.parse(line));
        } catch {
          throw new Error(
            `会話の記録 ${file()} の ${String(i + 1)} 行目が壊れています。その行を直すか、ファイルを退けてください（記録は消さずに残します）`,
          );
        }
      });
  }

  /** 次の発言に使う会話の ID を返す。返答が 1 度も成功していない会話は続きにしない */
  async function nextTurn(): Promise<ConversationTurn> {
    const records = await readToday();
    const answered = records.findLast((r) => r.role === "assistant");
    if (answered) return { sessionId: answered.sessionId, mode: "resume" };
    return { sessionId: newId(), mode: "new" };
  }

  async function append(
    sessionId: string,
    role: "user" | "assistant",
    text: string,
  ): Promise<void> {
    await mkdir(o.dir, { recursive: true });
    const rec: ConversationRecord = {
      at: now().toISOString(),
      sessionId,
      role,
      text,
    };
    await appendFile(file(), `${JSON.stringify(rec)}\n`, "utf8");
  }

  return { nextTurn, append, readToday };
}
