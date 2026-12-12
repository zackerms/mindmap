import { describe, expect, it } from "vitest";
import { parse, serialize } from "./markdown";
import { createDoc, indent, move, outdent, remove } from "./tree";

function doc(text: string) {
  return createDoc(parse(text).nodes);
}

describe("tree", () => {
  it("indents under the previous sibling and outdents back", () => {
    const root = doc("- a\n- b\n");
    const b = root.children[1];
    expect(indent(root, b.id)).toBe(true);
    expect(serialize(root.children)).toBe("- a\n  - b\n");
    expect(outdent(root, b.id)).toBe(true);
    expect(serialize(root.children)).toBe("- a\n- b\n");
    expect(outdent(root, b.id)).toBe(false);
  });

  it("reorders siblings", () => {
    const root = doc("- a\n- b\n");
    expect(move(root, root.children[1].id, -1)).toBe(true);
    expect(serialize(root.children)).toBe("- b\n- a\n");
  });

  it("never leaves the document without a node", () => {
    const root = doc("- a\n  - a1\n");
    const next = remove(root, root.children[0].id);
    expect(serialize(root.children)).toBe("-\n");
    expect(next).toBe(root.children[0].id);
  });
});
