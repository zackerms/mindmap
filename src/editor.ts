import { serialize, tidy } from "./model/markdown";
import { addChild, addSibling, indent, locate, move, outdent, remove, type MindNode } from "./model/tree";
import type { View } from "./view/view";

interface Snapshot {
  root: MindNode;
  selected: number;
}

const HISTORY_LIMIT = 200;

/**
 * Holds the document and the selection, and turns input into tree operations.
 * A node is either being edited (keys type text) or merely selected.
 */
export class Editor {
  selected = 0;
  editing: number | null = null;
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private textAtEditStart = "";
  /** True while the selection is driven by mouse or touch, which shows the add buttons. */
  private pointing = false;

  constructor(
    public root: MindNode,
    private view: View,
    private onChange: () => void,
  ) {
    this.selected = root.children[0].id;
    this.listen();
  }

  load(root: MindNode) {
    this.editing = null;
    this.root = root;
    this.selected = root.children[0].id;
    this.past = [];
    this.future = [];
    this.render();
    this.view.center();
    // A blank document is ready to type into.
    if (serialize(root.children) === "-\n") this.startEdit(this.selected);
  }

  /** Swaps in new content as an undoable step, keeping the selection in place. */
  replace(root: MindNode) {
    this.finishEdit();
    this.checkpoint();
    let node = root;
    for (const index of this.path(this.selected)) {
      node = node.children[Math.min(index, node.children.length - 1)] ?? node;
    }
    this.root = root;
    this.selected = node === root ? root.children[0].id : node.id;
    this.render();
  }

  private path(id: number): number[] {
    const at = locate(this.root, id)!;
    return at.parent === this.root ? [at.index] : [...this.path(at.parent.id), at.index];
  }

  /** The selected node and its descendants as a Markdown list. */
  copy(): string {
    return serialize([this.node(this.selected)]);
  }

  cut(): string {
    const text = this.copy();
    this.delete();
    return text;
  }

  /** Adds the list under the selected node, or fills a blank document with it. */
  paste(nodes: MindNode[]) {
    if (nodes.length === 0) return;
    this.finishEdit();
    this.checkpoint();
    if (serialize(this.root.children) === "-\n") {
      this.root.children = nodes;
    } else {
      this.node(this.selected).children.push(...nodes);
    }
    this.selected = nodes[0].id;
    this.render();
  }

  private node(id: number): MindNode {
    return locate(this.root, id)!.node;
  }

  private render() {
    this.view.render(this.root, this.selected, this.editing);
    this.view.reveal(this.selected);
    // A blank node is discarded when left, so there is nothing to add to yet.
    if (this.pointing && this.node(this.selected).text.trim()) this.view.showActions(this.selected);
    else this.view.hideActions();
    this.onChange();
  }

  private snapshot(): Snapshot {
    return { root: structuredClone(this.root), selected: this.selected };
  }

  /** Records the current state as an undo step. Call before mutating. */
  private checkpoint() {
    this.past.push(this.snapshot());
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
  }

  private edit(id: number) {
    this.selected = this.editing = id;
    this.textAtEditStart = this.node(id).text;
    this.render();
    const el = this.view.element(id)!;
    el.focus({ preventScroll: true });
    const selection = window.getSelection()!;
    selection.selectAllChildren(el);
    selection.collapseToEnd();
  }

  private startEdit(id: number) {
    this.checkpoint();
    this.edit(id);
  }

  /** Leaves edit mode, discarding a node that was left blank. */
  finishEdit() {
    if (this.editing === null) return;
    const node = this.node(this.editing);
    this.view.element(node.id)?.blur();
    this.editing = null;
    node.text = tidy(node.text);
    const onlyNode = this.root.children.length === 1 && this.root.children[0] === node;
    if (!node.text && node.children.length === 0 && !onlyNode) {
      this.selected = remove(this.root, node.id)!;
    }
    const previous = this.past.at(-1);
    if (previous && serialize(previous.root.children) === serialize(this.root.children)) {
      this.past.pop();
      this.selected = previous.selected;
    }
    this.render();
  }

  private insert(add: typeof addSibling) {
    this.finishEdit();
    this.checkpoint();
    const node = add(this.root, this.selected);
    if (node) this.edit(node.id);
  }

  private restructure(change: () => boolean) {
    const wasEditing = this.editing;
    // While editing, the step belongs to the edit session already recorded.
    if (wasEditing === null) this.checkpoint();
    const changed = change();
    if (!changed && wasEditing === null) this.past.pop();
    if (!changed) return;
    this.render();
    if (wasEditing !== null) this.view.element(wasEditing)!.focus({ preventScroll: true });
  }

  private delete() {
    this.checkpoint();
    this.selected = remove(this.root, this.selected)!;
    this.render();
  }

  undo() {
    this.travel(this.past, this.future);
  }

  redo() {
    this.travel(this.future, this.past);
  }

  private travel(from: Snapshot[], to: Snapshot[]) {
    this.finishEdit();
    const target = from.pop();
    if (!target) return;
    to.push(this.snapshot());
    this.root = target.root;
    this.selected = target.selected;
    this.render();
  }

  private navigate(key: string) {
    const at = locate(this.root, this.selected)!;
    let next: number | undefined;
    if (key === "ArrowLeft") {
      next = at.parent === this.root ? undefined : at.parent.id;
    } else if (key === "ArrowRight") {
      next = at.node.children[Math.floor((at.node.children.length - 1) / 2)]?.id;
    } else {
      // Up and down walk the whole column, crossing into cousins.
      const { depth } = this.view.boxes.get(this.selected)!;
      const column = [...this.view.boxes]
        .filter(([, box]) => box.depth === depth)
        .sort(([, a], [, b]) => a.y - b.y)
        .map(([id]) => id);
      next = column[column.indexOf(this.selected) + (key === "ArrowUp" ? -1 : 1)];
    }
    if (next === undefined) return;
    this.selected = next;
    this.render();
  }

  private caretOnEdgeLine(key: "ArrowUp" | "ArrowDown"): boolean {
    const el = this.view.element(this.editing!)!;
    const caret = window.getSelection()!.getRangeAt(0);
    const head = document.createRange();
    head.selectNodeContents(el);
    head.setEnd(caret.startContainer, caret.startOffset);
    const before = head.toString();
    // A trailing newline is the browser's placeholder for the caret.
    const after = el.textContent!.slice(before.length).replace(/\n$/, "");
    return !(key === "ArrowUp" ? before : after).includes("\n");
  }

  private keydown(event: KeyboardEvent) {
    // Keys pressed during IME composition belong to the input method.
    if (event.isComposing || event.keyCode === 229) return;
    // Focused toolbar buttons keep their native keys.
    if ((event.target as HTMLElement).closest("button")) return;

    const { key, shiftKey, altKey } = event;
    // Typing keeps the add buttons; moving around by keyboard puts them away.
    if (this.editing === null || ["Enter", "Tab", "Escape", "ArrowUp", "ArrowDown"].includes(key)) {
      this.pointing = false;
      this.view.hideActions();
    }
    const command = event.metaKey || event.ctrlKey;
    const editing = this.editing === null ? null : this.node(this.editing);
    const handle = (action: () => void) => {
      event.preventDefault();
      action();
    };

    if (command) {
      if (key.toLowerCase() !== "z") return;
      // Let the browser undo typing; fall back to document undo after that.
      if (editing && editing.text !== this.textAtEditStart) return;
      return handle(() => (shiftKey ? this.redo() : this.undo()));
    }

    if (altKey) {
      if (key !== "ArrowUp" && key !== "ArrowDown") return;
      const delta = key === "ArrowUp" ? -1 : 1;
      return handle(() => this.restructure(() => move(this.root, this.selected, delta)));
    }

    if (key === "Enter" && shiftKey) {
      // The browser inserts the line break itself. From a mere selection, start
      // editing first so that its default action lands in the node.
      if (!editing) this.startEdit(this.selected);
      return;
    }

    if (key === "Tab") {
      return handle(() => {
        if (shiftKey) this.restructure(() => outdent(this.root, this.selected));
        else if (editing && !editing.text.trim()) this.restructure(() => indent(this.root, this.selected));
        else this.insert(addChild);
      });
    }

    if (key === "Enter") {
      return handle(() => {
        if (editing && !editing.text.trim()) this.finishEdit();
        else this.insert(addSibling);
      });
    }

    if (key === "ArrowUp" || key === "ArrowDown") {
      // Inside multi-line text the arrows move the caret until it reaches the edge.
      if (editing && !this.caretOnEdgeLine(key)) return;
      return handle(() => {
        this.finishEdit();
        this.navigate(key);
      });
    }

    if (editing) {
      if (key === "Escape") return handle(() => this.finishEdit());
      if (key === "Backspace" && !editing.text && editing.children.length === 0) {
        return handle(() => this.finishEdit());
      }
      return;
    }

    if (key === " " || key === "F2") return handle(() => this.startEdit(this.selected));
    if (key === "Backspace" || key === "Delete") return handle(() => this.delete());
    if (key === "ArrowLeft" || key === "ArrowRight") return handle(() => this.navigate(key));
  }

  private listen() {
    const { canvas } = this.view;
    const nodeId = (target: EventTarget | null) => {
      const el = (target as HTMLElement).closest<HTMLElement>(".node");
      return el ? Number(el.dataset.id) : undefined;
    };

    window.addEventListener("keydown", (event) => this.keydown(event));

    canvas.addEventListener("input", (event) => {
      const id = nodeId(event.target);
      if (id === undefined || id !== this.editing) return;
      const el = this.view.element(id)!;
      // Browsers leave a <br> behind when all text is erased, which adds a blank line.
      if (!el.textContent) el.replaceChildren();
      this.node(id).text = el.textContent!;
      this.render();
    });

    const addButton = (target: EventTarget | null) =>
      (target as HTMLElement).closest<HTMLElement>("[data-add]")?.dataset.add;

    canvas.addEventListener("pointerdown", (event) => {
      // Keeps focus on the node; the click that follows does the adding.
      if (addButton(event.target)) return event.preventDefault();
      const id = nodeId(event.target);
      this.pointing = id !== undefined;
      if (id !== undefined && id === this.editing) return this.render();
      if (id === undefined) this.view.hideActions();
      event.preventDefault();
      this.finishEdit();
      if (id !== undefined && locate(this.root, id)) {
        this.selected = id;
        this.render();
      }
    });

    canvas.addEventListener("click", (event) => {
      const kind = addButton(event.target);
      if (kind) this.insert(kind === "child" ? addChild : addSibling);
    });

    canvas.addEventListener("dblclick", (event) => {
      const id = nodeId(event.target);
      if (id !== undefined && id !== this.editing) this.startEdit(id);
    });
  }
}
