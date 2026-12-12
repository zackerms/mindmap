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

  it("copies a range, keeping its shape, and deletes it in one step", () => {
    const doc = open("- a\n  - b\n    - c\n  - d\n");
    const a = doc.root.children[0];
    const [b, d] = a.children;
    doc.setRange([a.id, b.children[0].id, d.id]);
    expect(doc.copy()).toBe("- a\n  - c\n  - d\n");
    expect(doc.copy("all")).toBe("- a\n  - b\n    - c\n  - d\n");

    doc.setRange([b.id, d.id]);
    expect(doc.cut()).toBe("- b\n  - c\n- d\n");
    expect(doc.toMarkdown()).toBe("- a\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n  - b\n    - c\n  - d\n");
    expect(doc.range.size).toBe(0);
  });

  it("pastes a list as its own map, or in place of a blank node", () => {
    const doc = open("- a\n");
    doc.paste(parse(doc.copy()));
    expect(doc.toMarkdown()).toBe("- a\n\n- a\n");

    doc.addChild();
    doc.paste(parse("- x\n- y\n"));
    expect(doc.toMarkdown()).toBe("- a\n\n- a\n  - x\n  - y\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n\n- a\n");
  });

  it("moves a node under another, but never into its own branch", () => {
    const doc = open("- a\n  - b\n- c\n");
    const [a, c] = doc.root.children;
    expect(doc.canMove(a.id, a.children[0].id)).toBe(false);
    doc.moveTo(a.id, c.id, "child");
    expect(doc.toMarkdown()).toBe("- c\n  - a\n    - b\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n  - b\n- c\n");
  });

  it("reorders siblings, leaving no undo step when nothing moves", () => {
    const doc = open("- a\n  - b\n  - c\n  - d\n");
    const [b, c, d] = doc.root.children[0].children;
    doc.moveTo(d.id, b.id, "before");
    expect(doc.toMarkdown()).toBe("- a\n  - d\n  - b\n  - c\n");
    doc.moveTo(d.id, b.id, "before");
    doc.moveTo(d.id, c.id, "after");
    expect(doc.toMarkdown()).toBe("- a\n  - b\n  - c\n  - d\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n  - d\n  - b\n  - c\n");
    doc.undo();
    expect(doc.toMarkdown()).toBe("- a\n  - b\n  - c\n  - d\n");
  });

  it("keeps the lists of a file in place when maps are reordered", () => {
    const file = "# One\n\n- a\n\n# Two\n\n- b\n  - c\n";
    const { nodes, frame } = parseFile(file);
    const doc = new MindDocument(createDoc(nodes), frame);
    const [a, b] = doc.root.children;
    doc.moveTo(b.id, a.id, "before");
    expect(doc.toMarkdown()).toBe("# One\n\n- b\n  - c\n\n# Two\n\n- a\n");
    // A branch pulled out to the top level joins the list it is dropped into.
    doc.moveTo(b.children[0].id, a.id, "after");
    expect(doc.toMarkdown()).toBe("# One\n\n- b\n\n# Two\n\n- a\n- c\n");
  });

  it("fills a blank document with a pasted list", () => {
    const doc = new MindDocument();
    doc.paste(parse("- x\n- y\n"));
    expect(doc.toMarkdown()).toBe("- x\n- y\n");
  });
});
