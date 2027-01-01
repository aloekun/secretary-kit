import { z } from "zod";
import type { Feature } from "../feature.js";
import { ShoppingListStore } from "./store.js";

const idsSchema = z.object({
  ids: z.array(z.string()).min(1).describe("一覧で返した品の ID"),
});

const INSTRUCTIONS = `買うものの話が出たら、買い物リストのツールを使う。
- 足す前に shopping_list_show で一覧を見る。同じ種類の品が残っていれば、一覧にある名前を使って足す（言い方が違っても同じ種類なら 1 つにまとめる）。A 社と B 社の牛乳のように別の商品だと分かる言い方のときだけ、別の名前で足す。
- 足すとき、同じ品がもう入っていれば、入っていると伝える。「もう 1 本」のように増やすと分かる言い方のときだけ increase を true にする。
- 「買った」「やっぱり買ってない」「やっぱり要らない」と言われたら、一覧の ID を指定して、買ったことにする、取り消す、消すのどれかを使う。どの品か決められない、または一覧に無いときは、何も変えずに聞き返す。`;

/** 買い物リストの部品（S-01）。データは dataFile の JSON に置く */
export function createShoppingListFeature(
  dataFile: string,
  now?: () => Date,
): Feature {
  const store = new ShoppingListStore(dataFile, now);
  const json = (v: unknown): string => JSON.stringify(v);
  const byIds =
    (run: (ids: string[]) => ReturnType<ShoppingListStore["buy"]>) =>
    async (input: unknown): Promise<string> =>
      json(await run(idsSchema.parse(input).ids));
  const addSchema = z.object({
    items: z
      .array(
        z.object({
          name: z.string().min(1),
          quantity: z.number().int().positive().optional(),
          note: z.string().optional(),
          increase: z.boolean().optional(),
        }),
      )
      .min(1),
  });
  return {
    name: "shopping-list",
    instructions: INSTRUCTIONS,
    tools: [
      {
        name: "shopping_list_add",
        description:
          "買うものを足す（複数可）。数は言われなければ 1。同じ品が残っていれば数は変えない。増やすと分かる言い方のときだけ increase を true にする",
        inputSchema: addSchema,
        handler: async (input) =>
          json(await store.add(addSchema.parse(input).items)),
      },
      {
        name: "shopping_list_show",
        description:
          "残っている品の一覧と、最近買った品（新しい順に 20 件まで）を ID 付きで返す",
        inputSchema: z.object({}),
        handler: async () => json(await store.list()),
      },
      {
        name: "shopping_list_buy",
        description: "買ったことにする。一覧から消え、買った日と一緒に残る",
        inputSchema: idsSchema,
        handler: byIds((ids) => store.buy(ids)),
      },
      {
        name: "shopping_list_unbuy",
        description:
          "買ったことを取り消して一覧に戻す。最近買った品の ID を指定する",
        inputSchema: idsSchema,
        handler: byIds((ids) => store.unbuy(ids)),
      },
      {
        name: "shopping_list_remove",
        description: "要らなくなった品を、買った記録を残さずに消す",
        inputSchema: idsSchema,
        handler: byIds((ids) => store.remove(ids)),
      },
    ],
  };
}
