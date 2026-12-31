import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, selectFeatures } from "../config.js";
import { createConversationStore } from "../conversation/store.js";
import { startChatServer } from "./server.js";

// 機能の部品はまだ無いので、利用できる機能の一覧は空。機能を作るたびにここへ足す。
const available: Parameters<typeof selectFeatures>[1] = [];

async function main(): Promise<void> {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const configPath = process.argv[2] ?? join(repo, "local", "secretary.json");
  const config = await loadConfig(configPath);
  const { port } = await startChatServer(
    {
      features: selectFeatures(config, available),
      store: createConversationStore({
        dir: join(repo, "local", "conversations"),
      }),
      publicDir: join(repo, "public"),
      model: config.model,
      mcpServer: {
        command: process.execPath,
        args: [join(repo, "dist", "mcp", "main.js"), configPath],
      },
      claudeCwd: join(repo, "local", "claude-work"),
    },
    Number(process.env["PORT"] ?? 3000),
  );
  console.error(`http://127.0.0.1:${String(port)}/ で待ち受けています`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
