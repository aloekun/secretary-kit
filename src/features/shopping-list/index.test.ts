import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createShoppingListFeature } from "./index.js";

type Item = { id: string; name: string; quantity: number; note?: string };
type Shown = { items: Item[]; recentlyBought: (Item & { boughtOn: string })[] };

let dir: string;
let file: string;
let today = new Date(2027, 0, 2);
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "shopping-"));
  file = join(dir, "sub", "list.json");
  today = new Date(2027, 0, 2);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** 呼び出しごとに部品を作り直す（サーバーの再起動に当たる） */
async function call(name: string, input: unknown): Promise<unknown> {
  const f = createShoppingListFeature(file, () => today);
  const tool = f.tools.find((t) => t.name === name);
  if (tool === undefined) throw new Error(name);
  return JSON.parse(await tool.handler(input));
}
const show = async (): Promise<Shown> =>
  (await call("shopping_list_show", {})) as Shown;
const add = (items: unknown[]) => call("shopping_list_add", { items });
const idOf = async (name: string): Promise<string> => {
  const found = (await show()).items.find((i) => i.name === name);
  if (found === undefined) throw new Error(`品が無い: ${name}`);
  return found.id;
};

describe("買い物リスト", () => {
  it("足した品が名前、数、メモ付きで出て、読み込み直しても残る", async () => {
    await add([{ name: "牛乳", quantity: 2, note: "A 店" }, { name: "電池" }]);
    const { items } = await show();
    expect(
      items.map(({ name, quantity, note }) => ({ name, quantity, note })),
    ).toEqual([
      { name: "牛乳", quantity: 2, note: "A 店" },
      { name: "電池", quantity: 1, note: undefined },
    ]);
  });

  it("買ったことにすると一覧から消え、買った日と残り、取り消すと戻る", async () => {
    await add([{ name: "牛乳" }, { name: "電池" }]);
    const milk = await idOf("牛乳");
    expect(await call("shopping_list_buy", { ids: [milk] })).toEqual({
      ok: true,
      changed: ["牛乳"],
    });
    const after = await show();
    expect(after.items.map((i) => i.name)).toEqual(["電池"]);
    expect(after.recentlyBought).toMatchObject([
      { id: milk, name: "牛乳", boughtOn: "2027-01-02" },
    ]);
    expect(await readFile(file, "utf8")).toContain("2027-01-02");
    await call("shopping_list_unbuy", { ids: [milk] });
    const back = await show();
    expect(back.items.map((i) => i.name).sort()).toEqual(["牛乳", "電池"]);
    expect(back.recentlyBought).toEqual([]);
  });

  it("要らなくなった品は一覧にも買った記録にも残らない", async () => {
    await add([{ name: "牛乳" }]);
    await call("shopping_list_remove", { ids: [await idOf("牛乳")] });
    expect(await show()).toEqual({ items: [], recentlyBought: [] });
    expect(await readFile(file, "utf8")).not.toContain("牛乳");
  });

  it("同じ名前が残っていれば数を変えず、増やす指定なら足す。買った後は新しく足せる", async () => {
    await add([{ name: "牛乳", quantity: 2 }]);
    expect(await add([{ name: "牛乳", quantity: 5 }])).toEqual([
      { name: "牛乳", result: "already_in_list", quantity: 2 },
    ]);
    expect(await add([{ name: "牛乳", quantity: 1, increase: true }])).toEqual([
      { name: "牛乳", result: "increased", quantity: 3 },
    ]);
    await call("shopping_list_buy", { ids: [await idOf("牛乳")] });
    expect(await add([{ name: "牛乳" }])).toEqual([
      { name: "牛乳", result: "added", quantity: 1 },
    ]);
  });

  it("取り消すとき同じ名前が残っていれば 1 つのまま数を足し、メモは両方残す", async () => {
    await add([{ name: "牛乳", note: "A 店" }]);
    const first = await idOf("牛乳");
    await call("shopping_list_buy", { ids: [first] });
    await add([{ name: "牛乳", note: "B 店" }]);
    await call("shopping_list_unbuy", { ids: [first] });
    const { items } = await show();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: "牛乳",
      quantity: 2,
      note: "B 店 / A 店",
    });
  });

  it("名前が違う品は別の品として並ぶ", async () => {
    await add([{ name: "A 社の牛乳" }, { name: "B 社の牛乳" }]);
    expect((await show()).items).toHaveLength(2);
  });

  it("最近買った品を ID 付きで新しい順に 20 件まで返す", async () => {
    await add(
      Array.from({ length: 22 }, (_, i) => ({ name: `品${String(i)}` })),
    );
    for (let i = 0; i < 22; i++) {
      today = new Date(2027, 0, 1 + i);
      await call("shopping_list_buy", { ids: [await idOf(`品${String(i)}`)] });
    }
    const { recentlyBought } = await show();
    expect(recentlyBought).toHaveLength(20);
    expect(recentlyBought[0]).toMatchObject({
      name: "品21",
      boughtOn: "2027-01-22",
    });
    expect(recentlyBought[1]?.name).toBe("品20");
  });

  it("知らない ID は何も変えず、見つからないと返す", async () => {
    await add([{ name: "牛乳" }]);
    const milk = await idOf("牛乳");
    for (const tool of [
      "shopping_list_buy",
      "shopping_list_remove",
      "shopping_list_unbuy",
    ]) {
      expect(await call(tool, { ids: [milk, "nope"] })).toEqual({
        ok: false,
        notFound: tool === "shopping_list_unbuy" ? [milk, "nope"] : ["nope"],
      });
    }
    expect((await show()).items.map((i) => i.name)).toEqual(["牛乳"]);
  });

  it("ファイルが無ければ空で始まり、壊れていれば上書きせずエラーにする", async () => {
    expect(await show()).toEqual({ items: [], recentlyBought: [] });
    await mkdir(join(dir, "sub"), { recursive: true });
    await writeFile(file, "{broken", "utf8");
    await expect(add([{ name: "牛乳" }])).rejects.toThrow("壊れています");
    expect(await readFile(file, "utf8")).toBe("{broken");
  });
});
