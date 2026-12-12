import { describe, expect, it } from "vitest";
import { MindDocument } from "./document";
import { parse } from "./markdown";
import { createDoc } from "./tree";

function open(markdown: string) {
  return new MindDocument(createDoc(parse(markdown).nodes));
}

describe("MindDocument", () => {
  it("discards a node left blank, together with its undo step", () => {
    const doc = open("- a\n");
    const a = doc.selected;
    doc.addChild();
    doc.finishEdit();
    expect(doc.toMarkdown()).toBe("- a\n");
    expect(doc.selected).toBe(a);
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n");
  });

  it("undoes and redoes a new node with its text as one step", () => {
    const doc = open("- a\n");
    doc.addChild();
    doc.setText("b");
    doc.finishEdit();
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n");
    doc.redo();
    expect(doc.toMarkdown()).toBe("- a\n  - b\n");
  });

  it("moves up and down a column, crossing into cousins", () => {
    const doc = open("- a\n  - b\n    - c\n  - d\n    - e\n");
    const [b, d] = doc.root.children[0].children;
    doc.select(b.children[0].id);
    doc.navigate("down");
    expect(doc.selected).toBe(d.children[0].id);
    doc.navigate("left");
    expect(doc.selected).toBe(d.id);
    doc.navigate("up");
    expect(doc.selected).toBe(b.id);
  });

  it("fills a blank document with a pasted list", () => {
    const doc = new MindDocument();
    doc.paste(parse("- x\n- y\n").nodes);
    expect(doc.toMarkdown()).toBe("- x\n- y\n");
  });
});
