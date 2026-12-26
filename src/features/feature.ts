import type { ZodType } from "zod";

/** 秘書が使うツール 1 つ。引数の形は zod で書く。 */
export interface FeatureTool {
  name: string;
  description: string;
  inputSchema: ZodType;
  handler: (input: unknown) => Promise<string>;
}

/** 機能の部品。土台に載せ外しできる単位（P-08）。 */
export interface Feature {
  name: string;
  /** 秘書への指示文 */
  instructions: string;
  tools: FeatureTool[];
}
