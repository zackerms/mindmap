import { describe, expect, it } from "vitest";
import { pickLocale } from "./i18n";

describe("pickLocale", () => {
  it("follows the order of preference and falls back to English", () => {
    expect(pickLocale(["fr-FR", "ja-JP", "en-US"])).toBe("ja");
    expect(pickLocale(["en-GB", "ja"])).toBe("en");
    expect(pickLocale(["fr"])).toBe("en");
  });
});
