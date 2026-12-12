import type { MindDocument } from "./model/document";

export type Command = (doc: MindDocument) => void;

/** Every operation a key or a button can ask for, by name. */
export const commands = {
  addSibling: (doc) => doc.addSibling(),
  addChild: (doc) => doc.addChild(),
  addMap: (doc) => doc.addMap(),
  /** Goes to the first child, or creates one for a leaf. */
  descend: (doc) => doc.descend(),
  indent: (doc) => doc.indent(),
  outdent: (doc) => doc.outdent(),
  moveUp: (doc) => doc.move(-1),
  moveDown: (doc) => doc.move(1),

  selectUp: (doc) => doc.navigate("up"),
  selectDown: (doc) => doc.navigate("down"),
  selectParent: (doc) => doc.navigate("left"),
  selectChild: (doc) => doc.navigate("right"),

  startEditing: (doc) => doc.startEdit(doc.selected),
  finishEditing: (doc) => doc.finishEdit(),
  deleteNode: (doc) => doc.delete(),
  clearRange: (doc) => doc.clearRange(),
  toggleFold: (doc) => doc.toggleFold(),
  undo: (doc) => doc.undo(),
  redo: (doc) => doc.redo(),
} satisfies Record<string, Command>;
