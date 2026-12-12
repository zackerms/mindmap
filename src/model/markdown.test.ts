import { describe, expect, it } from "vitest";
import { compose, parse, parseFile, serialize } from "./markdown";

const roundTrip = (text: string) => {
  const { nodes, frame, lossless } = parseFile(text);
  expect(lossless, text).toBe(true);
  return compose(nodes, frame);
};

describe("lists", () => {
  it("round-trips a nested bullet list", () => {
    const text = "- 中心\n  - A\n    - A1\n  - B\n  -\n- another\n";
    expect(roundTrip(text)).toBe(text);
  });

  it("normalises other bullets and tabs", () => {
    expect(serialize(parse("* a\n\n\t+ b\n\t\t- c\n- d\n"))).toBe("- a\n  - b\n    - c\n- d\n");
  });

  it("round-trips multi-line nodes, escaping lines that look like bullets", () => {
    const text = "- a\n  second\n  \\- not a child\n  - child\n    more\n";
    expect(parse(text)[0].text).toBe("a\nsecond\n- not a child");
    expect(roundTrip(text)).toBe(text);
  });

  it("reads every pasted line as a node", () => {
    expect(serialize(parse("# Title\n\ntext\n- a\n"))).toBe("- # Title\n- text\n- a\n");
  });
});

describe("files", () => {
  it("reads several lists and leaves the rest untouched", () => {
    const text = "# Plan\n\n- a\n  - b\n\nSome notes.\n\n## Later\n- c\n\n- d\n\nThe end.\n";
    const { nodes } = parseFile(text);
    expect(nodes.map((node) => [node.text, node.list])).toEqual([["a", 0], ["c", 1], ["d", 2]]);
    expect(roundTrip(text)).toBe(text);
  });

  it("does not take code, front matter or rules for lists", () => {
    const text = "---\ntags:\n- x\n---\n\n```sh\n- not a list\n```\n\n* * *\n\n    - code\n\n- a\n";
    expect(parseFile(text).nodes.map((node) => node.text)).toEqual(["a"]);
    expect(roundTrip(text)).toBe(text);
  });

  it("keeps CRLF line endings", () => {
    const text = "# T\r\n\r\n- a\r\n  - b\r\n";
    expect(roundTrip(text)).toBe(text);
  });

  it("puts a first list after the text of a file that has none", () => {
    const { nodes, frame } = parseFile("# Empty\n");
    expect(compose([...nodes, ...parse("- a")], frame)).toBe("# Empty\n\n- a\n");
  });

  it("reports layouts that saving would break", () => {
    for (const text of ["- a\n\n  paragraph\n", "- a\n      code\n", "1. one\n   - nested\n"]) {
      expect(parseFile(text).lossless, text).toBe(false);
    }
  });
});
