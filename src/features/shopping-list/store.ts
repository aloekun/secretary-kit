import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";

const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number(),
  note: z.string().optional(),
});
const boughtSchema = itemSchema.extend({ boughtOn: z.string() });
const dataSchema = z.object({
  items: z.array(itemSchema),
  bought: z.array(boughtSchema),
});

export type Item = z.infer<typeof itemSchema>;
type Bought = z.infer<typeof boughtSchema>;
type Data = z.infer<typeof dataSchema>;

export type AddInput = {
  name: string;
  quantity?: number | undefined;
  note?: string | undefined;
  /** 「もう 1 本」のように増やすと分かる言い方のとき true */
  increase?: boolean | undefined;
};

export type AddResult = {
  name: string;
  result: "added" | "already_in_list" | "increased";
  quantity: number;
};

export type IdsResult =
  { ok: true; changed: string[] } | { ok: false; notFound: string[] };

const normalize = (s: string): string => s.normalize("NFKC").trim();

function mergeNote(a?: string, b?: string): string | undefined {
  if (a === undefined || a === b) return b ?? a;
  return b === undefined ? a : `${a} / ${b}`;
}

/** 買い物リストのデータ。local/ の下の JSON ファイル 1 つに置く（S-01）。 */
export class ShoppingListStore {
  private readonly file: string;
  private readonly now: () => Date;

  constructor(file: string, now: () => Date = () => new Date()) {
    this.file = file;
    this.now = now;
  }

  /** ファイルが無ければ空。壊れていれば上書きせずにエラーにする */
  private async load(): Promise<Data> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT")
        return { items: [], bought: [] };
      throw e;
    }
    try {
      return dataSchema.parse(JSON.parse(text));
    } catch {
      throw new Error(
        `買い物リストのファイルが壊れています: ${this.file}。上書きしていません。直すか、別の場所に移してください`,
      );
    }
  }

  /** 別のファイルに書いてから置き換える。途中で止まっても前の内容が残る */
  private async save(data: Data): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
    await rename(tmp, this.file);
  }

  async add(inputs: readonly AddInput[]): Promise<AddResult[]> {
    const data = await this.load();
    const results = inputs.map((input): AddResult => {
      const name = normalize(input.name);
      const quantity = input.quantity ?? 1;
      const same = data.items.find((i) => normalize(i.name) === name);
      if (same === undefined) {
        const item: Item = { id: randomUUID(), name, quantity };
        if (input.note !== undefined) item.note = input.note;
        data.items.push(item);
        return { name, result: "added", quantity };
      }
      if (input.increase !== true)
        return { name, result: "already_in_list", quantity: same.quantity };
      same.quantity += quantity;
      const note = mergeNote(same.note, input.note);
      if (note !== undefined) same.note = note;
      return { name, result: "increased", quantity: same.quantity };
    });
    await this.save(data);
    return results;
  }

  /** 残っている品と、最近買った品（新しい順に 20 件まで） */
  async list(): Promise<{ items: Item[]; recentlyBought: Bought[] }> {
    const data = await this.load();
    return {
      items: data.items,
      recentlyBought: data.bought.slice(-20).reverse(),
    };
  }

  /** 買ったことにする。知らない ID があれば何も変えない */
  async buy(ids: readonly string[]): Promise<IdsResult> {
    return this.moveOut(ids, "items", (data, item) => {
      data.bought.push({ ...item, boughtOn: this.today() });
    });
  }

  /** 要らなくなった品を、買った記録を残さずに消す */
  async remove(ids: readonly string[]): Promise<IdsResult> {
    return this.moveOut(ids, "items", () => undefined);
  }

  /** 買ったことを取り消す。同じ名前の品が残っていれば数を足す */
  async unbuy(ids: readonly string[]): Promise<IdsResult> {
    return this.moveOut(ids, "bought", (data, record) => {
      const item: Item = {
        id: record.id,
        name: record.name,
        quantity: record.quantity,
      };
      if (record.note !== undefined) item.note = record.note;
      const same = data.items.find(
        (i) => normalize(i.name) === normalize(item.name),
      );
      if (same === undefined) {
        data.items.push(item);
        return;
      }
      same.quantity += item.quantity;
      const note = mergeNote(same.note, item.note);
      if (note !== undefined) same.note = note;
    });
  }

  private today(): string {
    const d = this.now();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${String(d.getFullYear())}-${mm}-${dd}`;
  }

  private async moveOut<K extends "items" | "bought">(
    ids: readonly string[],
    from: K,
    apply: (data: Data, entry: Data[K][number]) => void,
  ): Promise<IdsResult> {
    const data = await this.load();
    const entries = data[from] as Data[K][number][];
    const notFound = ids.filter((id) => !entries.some((e) => e.id === id));
    if (notFound.length > 0) return { ok: false, notFound };
    const picked = entries.filter((e) => ids.includes(e.id));
    (data[from] as Data[K][number][]) = entries.filter(
      (e) => !ids.includes(e.id),
    );
    for (const e of picked) apply(data, e);
    await this.save(data);
    return { ok: true, changed: picked.map((e) => e.name) };
  }
}
