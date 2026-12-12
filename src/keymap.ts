import { commands, type Command } from "./commands";
import type { MindDocument } from "./model/document";

type Key =
  | "Enter"
  | "Tab"
  | "Escape"
  | "Space"
  | "Backspace"
  | "Delete"
  | "F2"
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "Z"
  | ".";

/** A key with its modifiers. `Mod` is ⌘ on Apple devices and Ctrl elsewhere. */
export type Shortcut = Key | `${"Mod" | "Alt" | "Shift" | "Mod+Shift"}+${Key}`;

export interface Context {
  doc: MindDocument;
  /** Whether the caret is on the first or last line of the text being edited. */
  caretOnEdge(direction: "up" | "down"): boolean;
}

type Condition = (context: Context) => boolean;

export interface Binding {
  key: Shortcut;
  command: Command;
  when?: Condition;
  /** Lets the browser also act on the key. */
  keepDefault?: boolean;
}

const editing: Condition = ({ doc }) => doc.editing !== null;
const selecting: Condition = ({ doc }) => doc.editing === null;
const hasRange: Condition = ({ doc }) => doc.range.size > 0;
const onBlankNode: Condition = ({ doc }) => doc.editingNode?.text.trim() === "";
const onEmptyLeaf: Condition = ({ doc }) =>
  doc.editingNode?.text === "" && doc.editingNode.children.length === 0;
// Otherwise the browser undoes the typing itself.
const nothingTyped: Condition = ({ doc }) => !doc.hasTyped;
// Inside multi-line text the arrows move the caret until it reaches the edge.
const leavingUp: Condition = (context) => selecting(context) || context.caretOnEdge("up");
const leavingDown: Condition = (context) => selecting(context) || context.caretOnEdge("down");

/**
 * What each key does. The first binding whose condition holds wins, and a key
 * without one is left to the browser, which is how text gets typed.
 */
export const keymap: readonly Binding[] = [
  { key: "Enter", command: commands.finishEditing, when: onBlankNode },
  { key: "Enter", command: commands.addSibling },
  // While editing, the browser inserts a line break. From a mere selection, start
  // editing first so that the break lands in the node.
  { key: "Shift+Enter", command: commands.startEditing, when: selecting, keepDefault: true },

  { key: "Tab", command: commands.indent, when: onBlankNode },
  { key: "Tab", command: commands.descend },
  { key: "Shift+Tab", command: commands.outdent },

  { key: "ArrowUp", command: commands.selectUp, when: leavingUp },
  { key: "ArrowDown", command: commands.selectDown, when: leavingDown },
  { key: "ArrowLeft", command: commands.selectParent, when: selecting },
  { key: "ArrowRight", command: commands.selectChild, when: selecting },
  { key: "Alt+ArrowUp", command: commands.moveUp },
  { key: "Alt+ArrowDown", command: commands.moveDown },

  { key: "Space", command: commands.startEditing, when: selecting },
  { key: "F2", command: commands.startEditing, when: selecting },
  { key: "Escape", command: commands.finishEditing, when: editing },
  { key: "Escape", command: commands.clearRange, when: hasRange },
  { key: "Backspace", command: commands.finishEditing, when: onEmptyLeaf },
  { key: "Backspace", command: commands.deleteNode, when: selecting },
  { key: "Delete", command: commands.deleteNode, when: selecting },

  { key: "Mod+.", command: commands.toggleFold },

  { key: "Mod+Z", command: commands.undo, when: nothingTyped },
  { key: "Mod+Shift+Z", command: commands.redo, when: nothingTyped },
];

/** Names a key event the way the keymap writes it. */
export function shortcutOf(event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">) {
  let key = event.key === " " ? "Space" : event.key;
  if (key.length === 1) key = key.toUpperCase();
  const modifiers = [
    (event.metaKey || event.ctrlKey) && "Mod",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
  ];
  return [...modifiers.filter(Boolean), key].join("+");
}

export function findBinding(shortcut: string, context: Context): Binding | undefined {
  return keymap.find((binding) => binding.key === shortcut && (binding.when?.(context) ?? true));
}
