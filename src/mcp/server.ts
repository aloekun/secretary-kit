import { McpServer } from "@modelcontextprotocol/server";
import type { Feature } from "../features/feature.js";

/** 載せた機能のツールを公開する MCP サーバーを作る（P-08、P-10）。 */
export function createMcpServer(features: readonly Feature[]): McpServer {
  const server = new McpServer(
    { name: "secretary-kit", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  for (const feature of features) {
    for (const tool of feature.tools) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema },
        async (input) => {
          try {
            const text = await tool.handler(input);
            return { content: [{ type: "text" as const, text }] };
          } catch (e) {
            // 例外はサーバーを落とさず、エラーの結果として返す
            console.error(`ツール ${tool.name} の処理が失敗しました:`, e);
            return {
              isError: true,
              content: [
                {
                  type: "text" as const,
                  text: `ツール ${tool.name} の処理が失敗しました: ${e instanceof Error ? e.message : String(e)}`,
                },
              ],
            };
          }
        },
      );
    }
  }
  return server;
}
