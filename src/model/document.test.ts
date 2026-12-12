import { describe, expect, it } from "vitest";
import { MindDocument } from "./document";
import { parse, parseFile } from "./markdown";
import { createDoc } from "./tree";

function open(markdown: string) {
  return new MindDocument(createDoc(parse(markdown)));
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

  it("descends to the first child, creating one only for a leaf", () => {
    const doc = open("- a\n  - b\n  - c\n");
    doc.descend();
    expect(doc.toMarkdown()).toBe("- a\n  - b\n  - c\n");
    expect(doc.node(doc.selected).text).toBe("b");
    expect(doc.editing).toBeNull();
    doc.descend();
    expect(doc.editing).toBe(doc.selected);
    expect(doc.node(doc.selected).text).toBe("");
  });

  it("folds children away without touching the Markdown", () => {
    const text = "- a\n  - b\n    - c\n  - d\n";
    const doc = open(text);
    const [b, d] = doc.root.children[0].children;
    doc.select(b.children[0].id);
    doc.toggleFold(b.id);
    expect(doc.selected).toBe(b.id);
    expect(doc.visibleChildren(b)).toEqual([]);
    expect(doc.toMarkdown()).toBe(text);

    doc.navigate("down");
    expect(doc.selected).toBe(d.id);
    doc.navigate("up");
    doc.descend();
    expect(doc.selected).toBe(b.children[0].id);
    expect(doc.visibleChildren(b)).toHaveLength(1);
  });

  it("keeps folds when the content is replaced from outside", () => {
    const doc = open("- a\n  - b\n    - c\n");
    doc.toggleFold(doc.root.children[0].children[0].id);
    doc.replace(createDoc(parse("- a\n  - b\n    - c2\n")));
    expect(doc.visibleChildren(doc.root.children[0].children[0])).toEqual([]);
  });

  it("writes each top-level node into the list it belongs to", () => {
    const { nodes, frame } = parseFile("# A\n- a\n\n# B\n- b\n");
    const doc = new MindDocument(createDoc(nodes), frame);
    doc.addSibling();
    doc.setText("a2");
    doc.finishEdit();
    expect(doc.toMarkdown()).toBe("# A\n- a\n- a2\n\n# B\n- b\n");
    doc.move(1);
    expect(doc.toMarkdown()).toBe("# A\n- a\n- b\n\n# B\n- a2\n");
    doc.delete();
    expect(doc.toMarkdown()).toBe("# A\n- a\n- b\n\n# B\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("# A\n- a\n- b\n\n# B\n- a2\n");
  });

  it("starts another map as a separate list", () => {
    const doc = open("- a\n");
    doc.addMap();
    doc.finishEdit();
    expect(doc.toMarkdown()).toBe("- a\n");

    doc.addMap();
    doc.setText("b");
    doc.finishEdit();
    expect(doc.toMarkdown()).toBe("- a\n\n- b\n");
    doc.delete();
    expect(doc.toMarkdown()).toBe("- a\n");
  });

  it("fills a blank document with a pasted list", () => {
    const doc = new MindDocument();
    doc.paste(parse("- x\n- y\n"));
    expect(doc.toMarkdown()).toBe("- x\n- y\n");
  });
});
