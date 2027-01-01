import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { join } from "node:path";
import { loadConfig, selectFeatures } from "../config.js";
import { createShoppingListFeature } from "../features/shopping-list/index.js";
import { createMcpServer } from "./server.js";

// 標準出力は MCP の通信に使うので、記録は標準エラーに出す。
// 機能を作るたびに、利用できる機能の一覧（available）へ足す。
// データの置き場所は第 2 引数（既定は local/）。

async function main(): Promise<void> {
  const configPath = process.argv[2];
  if (configPath === undefined) {
    console.error("使い方: node dist/mcp/main.js <設定ファイルのパス>");
    process.exit(2);
  }
  const dataDir = process.argv[3] ?? "local";
  const available = [
    createShoppingListFeature(join(dataDir, "shopping-list.json")),
  ];
  const config = await loadConfig(configPath);
  const server = createMcpServer(selectFeatures(config, available));
  await server.connect(new StdioServerTransport());
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
