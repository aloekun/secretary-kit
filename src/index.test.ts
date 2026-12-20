import { describe, expect, it } from "vitest";
import { name } from "./index.js";

describe("index", () => {
  it("パッケージ名を公開する", () => {
    expect(name).toBe("secretary-kit");
  });
});
