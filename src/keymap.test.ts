import { describe, expect, it } from "vitest";
import { commands } from "./commands";
import { findBinding, shortcutOf } from "./keymap";
import { MindDocument } from "./model/document";

const on = (doc: MindDocument) => ({ doc, caretOnEdge: () => false });
const press = { key: "", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };

describe("keymap", () => {
  it("names key events", () => {
    expect(shortcutOf({ ...press, key: " " })).toBe("Space");
    expect(shortcutOf({ ...press, key: "z", ctrlKey: true, shiftKey: true })).toBe("Mod+Shift+Z");
  });

  it("chooses by the state of the node", () => {
    const doc = new MindDocument();
    doc.startEdit(doc.selected);
    expect(findBinding("Tab", on(doc))?.command).toBe(commands.indent);
    doc.setText("a");
    expect(findBinding("Tab", on(doc))?.command).toBe(commands.descend);
  });

  it("leaves typing keys and caret movement to the browser while editing", () => {
    const doc = new MindDocument();
    doc.startEdit(doc.selected);
    doc.setText("a");
    for (const key of ["Space", "Shift+Enter", "ArrowLeft", "ArrowUp", "Backspace", "Mod+Z"]) {
      expect(findBinding(key, on(doc)), key).toBeUndefined();
    }
  });
});
