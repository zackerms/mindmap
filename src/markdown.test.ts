import { describe, expect, it } from "vitest";
import { parse, serialize } from "./markdown";

describe("markdown", () => {
  it("round-trips a nested bullet list", () => {
    const text = "- 中心\n  - A\n    - A1\n  - B\n  -\n- another\n";
    const { nodes, lossless } = parse(text);
    expect(lossless).toBe(true);
    expect(serialize(nodes)).toBe(text);
  });

  it("normalises other bullets, tabs, CRLF and blank lines", () => {
    const { nodes, lossless } = parse("* a\r\n\r\n\t+ b\r\n\t\t- c\r\n- d\r\n");
    expect(lossless).toBe(true);
    expect(serialize(nodes)).toBe("- a\n  - b\n    - c\n- d\n");
  });

  it("round-trips multi-line nodes, escaping lines that look like bullets", () => {
    const text = "- a\n  second\n  \\- not a child\n  - child\n    more\n";
    const { nodes, lossless } = parse(text);
    expect(lossless).toBe(true);
    expect(nodes[0].text).toBe("a\nsecond\n- not a child");
    expect(serialize(nodes)).toBe(text);
  });

  it("reports loss for lines that cannot be written back as they were", () => {
    expect(parse("- a\n\n  paragraph\n").lossless).toBe(false);
    expect(parse("- a\n      code\n").lossless).toBe(false);
  });

  it("keeps non-bullet lines as nodes and reports the loss", () => {
    const { nodes, lossless } = parse("# Title\n\n- a\n");
    expect(lossless).toBe(false);
    expect(serialize(nodes)).toBe("- # Title\n- a\n");
  });
});
