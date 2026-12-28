import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { loadConfig, selectFeatures } from "../config.js";
import { createMcpServer } from "./server.js";

// 標準出力は MCP の通信に使うので、記録は標準エラーに出す。
// 機能の部品はまだ無いので、利用できる機能の一覧は空。機能を作るたびにここへ足す。
const available: Parameters<typeof selectFeatures>[1] = [];

async function main(): Promise<void> {
  const configPath = process.argv[2];
  if (configPath === undefined) {
    console.error("使い方: node dist/mcp/main.js <設定ファイルのパス>");
    process.exit(2);
  }
  const config = await loadConfig(configPath);
  const server = createMcpServer(selectFeatures(config, available));
  await server.connect(new StdioServerTransport());
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
