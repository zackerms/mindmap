import { serialize, tidy } from "./markdown";
import {
  addChild,
  addSibling,
  createDoc,
  indent,
  locate,
  move,
  outdent,
  remove,
  type MindNode,
} from "./tree";

interface Snapshot {
  root: MindNode;
  selected: number;
}

export type Direction = "up" | "down" | "left" | "right";

const HISTORY_LIMIT = 200;

/**
 * The state of one open map: the tree, what is selected, what is being edited
 * and the undo history. A node is either being edited or merely selected.
 */
export class MindDocument {
  root!: MindNode;
  selected!: number;
  editing: number | null = null;
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private textAtEditStart = "";

  constructor(root: MindNode = createDoc()) {
    this.load(root);
  }

  /** Starts over with another tree and an empty history. */
  load(root: MindNode) {
    this.root = root;
    this.selected = root.children[0].id;
    this.editing = null;
    this.past = [];
    this.future = [];
  }

  node(id: number): MindNode {
    return locate(this.root, id)!.node;
  }

  has(id: number): boolean {
    return locate(this.root, id) !== undefined;
  }

  get editingNode(): MindNode | null {
    return this.editing === null ? null : this.node(this.editing);
  }

  get isBlank(): boolean {
    return this.toMarkdown() === "-\n";
  }

  /** True once the text differs from when editing began. */
  get hasTyped(): boolean {
    return this.editing !== null && this.node(this.editing).text !== this.textAtEditStart;
  }

  toMarkdown(): string {
    return serialize(this.root.children);
  }

  select(id: number) {
    this.finishEdit();
    if (this.has(id)) this.selected = id;
  }

  startEdit(id: number) {
    this.finishEdit();
    this.checkpoint();
    this.edit(id);
  }

  setText(text: string) {
    if (this.editing !== null) this.node(this.editing).text = text;
  }

  /** Leaves edit mode, discarding a node that was left blank. */
  finishEdit() {
    if (this.editing === null) return;
    const node = this.node(this.editing);
    this.editing = null;
    node.text = tidy(node.text);
    const onlyNode = this.root.children.length === 1 && this.root.children[0] === node;
    if (!node.text && node.children.length === 0 && !onlyNode) {
      this.selected = remove(this.root, node.id)!;
    }
    // An edit that changed nothing must not leave an undo step behind.
    const previous = this.past.at(-1);
    if (previous && serialize(previous.root.children) === this.toMarkdown()) {
      this.past.pop();
      this.selected = previous.selected;
    }
  }

  addSibling() {
    this.insert(addSibling);
  }

  addChild() {
    this.insert(addChild);
  }

  /** Selects the first child, creating one only when there is none. */
  descend() {
    const child = this.node(this.selected).children[0];
    if (child) this.select(child.id);
    else this.addChild();
  }

  indent() {
    this.restructure(() => indent(this.root, this.selected));
  }

  outdent() {
    this.restructure(() => outdent(this.root, this.selected));
  }

  move(delta: -1 | 1) {
    this.restructure(() => move(this.root, this.selected, delta));
  }

  delete() {
    this.finishEdit();
    this.checkpoint();
    this.selected = remove(this.root, this.selected)!;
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
    if (this.isBlank) this.root.children = nodes;
    else this.node(this.selected).children.push(...nodes);
    this.selected = nodes[0].id;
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
  }

  undo() {
    this.travel(this.past, this.future);
  }

  redo() {
    this.travel(this.future, this.past);
  }

  navigate(direction: Direction) {
    this.finishEdit();
    const at = locate(this.root, this.selected)!;
    let next: number | undefined;
    if (direction === "left") {
      next = at.parent === this.root ? undefined : at.parent.id;
    } else if (direction === "right") {
      next = at.node.children[Math.floor((at.node.children.length - 1) / 2)]?.id;
    } else {
      // Up and down walk the whole column, crossing into cousins.
      const column = this.column(this.path(this.selected).length - 1);
      next = column[column.indexOf(this.selected) + (direction === "up" ? -1 : 1)];
    }
    if (next !== undefined) this.selected = next;
  }

  /** Ids of all nodes at a depth, in the order they appear from top to bottom. */
  private column(depth: number, nodes = this.root.children): number[] {
    if (depth === 0) return nodes.map((node) => node.id);
    return nodes.flatMap((node) => this.column(depth - 1, node.children));
  }

  private path(id: number): number[] {
    const at = locate(this.root, id)!;
    return at.parent === this.root ? [at.index] : [...this.path(at.parent.id), at.index];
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
  }

  private insert(add: typeof addSibling) {
    this.finishEdit();
    this.checkpoint();
    const node = add(this.root, this.selected);
    if (node) this.edit(node.id);
  }

  private restructure(change: () => boolean) {
    // While editing, the step belongs to the edit session already recorded.
    if (this.editing !== null) {
      change();
      return;
    }
    this.checkpoint();
    if (!change()) this.past.pop();
  }

  private travel(from: Snapshot[], to: Snapshot[]) {
    this.finishEdit();
    const target = from.pop();
    if (!target) return;
    to.push(this.snapshot());
    this.root = target.root;
    this.selected = target.selected;
  }
}
