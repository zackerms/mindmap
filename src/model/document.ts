import { compose, PLAIN, serialize, tidy, type Frame } from "./markdown";
import {
  addChild,
  addSibling,
  createDoc,
  createNode,
  indent,
  locate,
  move,
  outdent,
  remove,
  type MindNode,
} from "./tree";

interface Snapshot {
  root: MindNode;
  frame: Frame;
  selected: number;
}

/** What a copy covers: the range, the selected branch or every map. */
export type Scope = "range" | "node" | "all";

export type Direction = "up" | "down" | "left" | "right";

/** Where a moved node lands, relative to the node it is moved to. */
export type Place = "before" | "child" | "after";

const HISTORY_LIMIT = 200;

/**
 * The state of one open map: the tree, what is selected, what is being edited
 * and the undo history. A node is either being edited or merely selected.
 */
export class MindDocument {
  root!: MindNode;
  private frame!: Frame;
  selected!: number;
  editing: number | null = null;
  /** Nodes whose children are hidden. A matter of viewing, so never saved. */
  readonly collapsed = new Set<number>();
  /** Several nodes picked together. Empty while only one is selected. */
  readonly range = new Set<number>();
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private textAtEditStart = "";

  constructor(root: MindNode = createDoc(), frame: Frame = PLAIN) {
    this.load(root, frame);
  }

  /** Starts over with another tree and an empty history. */
  load(root: MindNode, frame: Frame = PLAIN) {
    this.root = root;
    this.frame = frame;
    this.selected = root.children[0].id;
    this.editing = null;
    this.collapsed.clear();
    this.range.clear();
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

  /** Whether the map holds nothing but one empty node. */
  get isBlank(): boolean {
    return serialize(this.root.children) === "-\n";
  }

  /** The children currently on screen. */
  visibleChildren(node: MindNode): MindNode[] {
    return this.collapsed.has(node.id) ? [] : node.children;
  }

  /** True once the text differs from when editing began. */
  get hasTyped(): boolean {
    return this.editing !== null && this.node(this.editing).text !== this.textAtEditStart;
  }

  /** The whole file: the map, inside whatever else its file holds. */
  toMarkdown(): string {
    return compose(this.root.children, this.frame);
  }

  select(id: number) {
    this.finishEdit();
    this.range.clear();
    if (!this.has(id)) return;
    this.selected = id;
    this.unfoldAbove(id);
  }

  setRange(ids: number[]) {
    this.finishEdit();
    this.range.clear();
    for (const id of ids) if (this.has(id)) this.range.add(id);
    const [first] = this.pick("range");
    if (first) this.selected = first.id;
  }

  clearRange() {
    this.range.clear();
  }

  /** The nodes in a scope as trees, skipping over those left out of a range. */
  pick(scope: Scope): MindNode[] {
    if (scope === "all") return this.root.children;
    if (scope === "node") return [this.node(this.selected)];
    const walk = (nodes: MindNode[]): MindNode[] =>
      nodes.flatMap((node) => {
        if (!this.range.has(node.id)) return walk(node.children);
        // A folded node stands for everything it hides.
        const children = this.collapsed.has(node.id) ? node.children : walk(node.children);
        return [{ ...node, children }];
      });
    return walk(this.root.children);
  }

  /** Hides or shows the children of a node, the selected one by default. */
  toggleFold(id = this.selected) {
    if (this.editing !== id) this.finishEdit();
    this.range.clear();
    if (!this.has(id) || this.node(id).children.length === 0) return;
    if (!this.collapsed.delete(id)) this.collapsed.add(id);
    this.selected = id;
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
    if (previous && serialize(previous.root.children) === serialize(this.root.children)) {
      this.past.pop();
      this.selected = previous.selected;
      this.frame = previous.frame;
    }
  }

  /** Starts another map, written as a new list at the end of the file. */
  addMap() {
    this.finishEdit();
    if (this.isBlank) return this.startEdit(this.root.children[0].id);
    this.checkpoint();
    const node = createNode();
    this.appendMap([node]);
    this.edit(node.id);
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

  /** Removes the selected node, or every node in the range, with all below them. */
  delete() {
    this.finishEdit();
    const ids = this.range.size > 0 ? this.pick("range").flatMap(flatten) : [this.selected];
    this.checkpoint();
    for (const id of ids) {
      if (this.has(id)) this.selected = remove(this.root, id)!;
    }
  }

  /** A scope as a Markdown list, by default the range or else the selected branch. */
  copy(scope: Scope = this.range.size > 0 ? "range" : "node"): string {
    return serialize(this.pick(scope));
  }

  /** Unlike a copy, takes whole branches, so that nothing deleted gets lost. */
  cut(): string {
    const tops = this.range.size > 0 ? this.pick("range") : this.pick("node");
    const text = serialize(tops.map((node) => this.node(node.id)));
    this.delete();
    return text;
  }

  /** Whether a node, or the range it is part of, may move next to or under another. */
  canMove(id: number, target: number): boolean {
    return this.movedWith(id).every((node) => !flatten(node).includes(target));
  }

  /** Moves a node, or the whole range it is part of, beside or under another. */
  moveTo(id: number, target: number, place: Place) {
    this.finishEdit();
    if (!this.has(id) || !this.has(target) || !this.canMove(id, target)) return;
    const ids = this.movedWith(id).map((node) => node.id);
    const before = this.snapshot();
    const lists = this.root.children.map((node) => node.list);
    const reordersMaps =
      place !== "child" &&
      locate(this.root, target)!.parent === this.root &&
      ids.every((moved) => locate(this.root, moved)!.parent === this.root);

    const moved = ids.map((each) => {
      const at = locate(this.root, each)!;
      return at.parent.children.splice(at.index, 1)[0];
    });
    const to = locate(this.root, target)!;
    if (place === "child") {
      to.node.children.push(...moved);
      this.collapsed.delete(target);
    } else {
      for (const node of moved) node.list = to.node.list;
      to.parent.children.splice(to.index + (place === "after" ? 1 : 0), 0, ...moved);
    }
    // Maps trading places keep the file's lists where they were, as with `move`.
    if (reordersMaps) this.root.children.forEach((node, index) => (node.list = lists[index]));

    // A drop back onto the same spot must not leave an undo step behind.
    if (this.toMarkdown() !== compose(before.root.children, before.frame)) this.checkpoint(before);
    this.selected = ids[0];
    this.unfoldAbove(this.selected);
  }

  /** The nodes that travel when one is dragged. */
  private movedWith(id: number): MindNode[] {
    if (!this.range.has(id)) return [this.node(id)];
    return this.pick("range").map((node) => this.node(node.id));
  }

  /**
   * Puts a list into the map. It becomes a map of its own, except while a node is
   * being edited: then it goes under that node, or takes its place if blank.
   */
  paste(nodes: MindNode[]) {
    if (nodes.length === 0) return;
    const target = this.editingNode;
    if (target && !target.text.trim() && target.children.length === 0) {
      // Part of the edit in progress, so it is undone together with it.
      const { parent, index } = locate(this.root, target.id)!;
      for (const node of nodes) node.list = target.list;
      parent.children.splice(index, 1, ...nodes);
      this.editing = null;
    } else {
      this.finishEdit();
      this.checkpoint();
      if (target) {
        target.children.push(...nodes);
      } else if (this.isBlank) {
        for (const node of nodes) node.list = this.root.children[0].list;
        this.root.children = nodes;
      } else {
        this.appendMap(nodes);
      }
    }
    this.selected = nodes[0].id;
    this.unfoldAbove(this.selected);
  }

  /** Swaps in new content as an undoable step, keeping the selection in place. */
  replace(root: MindNode, frame: Frame = PLAIN) {
    this.finishEdit();
    this.checkpoint();
    // New content means new ids, so folds are matched by position and text.
    const folds = [...this.collapsed]
      .filter((id) => this.has(id))
      .map((id) => ({ path: this.path(id), text: this.node(id).text }));
    let node = root;
    for (const index of this.path(this.selected)) {
      node = node.children[Math.min(index, node.children.length - 1)] ?? node;
    }
    this.root = root;
    this.frame = frame;
    this.selected = node === root ? root.children[0].id : node.id;
    this.collapsed.clear();
    for (const { path, text } of folds) {
      let match: MindNode | undefined = root;
      for (const index of path) match = match?.children[index];
      if (match?.text === text) this.collapsed.add(match.id);
    }
    this.unfoldAbove(this.selected);
  }

  undo() {
    this.travel(this.past, this.future);
  }

  redo() {
    this.travel(this.future, this.past);
  }

  navigate(direction: Direction) {
    this.finishEdit();
    this.range.clear();
    const at = locate(this.root, this.selected)!;
    let next: number | undefined;
    if (direction === "left") {
      next = at.parent === this.root ? undefined : at.parent.id;
    } else if (direction === "right") {
      this.collapsed.delete(at.node.id);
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
    return nodes.flatMap((node) => this.column(depth - 1, this.visibleChildren(node)));
  }

  private path(id: number): number[] {
    const at = locate(this.root, id)!;
    return at.parent === this.root ? [at.index] : [...this.path(at.parent.id), at.index];
  }

  /** Opens whatever hides the node, as the selection must stay on screen. */
  private unfoldAbove(id: number) {
    const { parent } = locate(this.root, id)!;
    if (parent === this.root) return;
    this.collapsed.delete(parent.id);
    this.unfoldAbove(parent.id);
  }

  private snapshot(): Snapshot {
    return { root: structuredClone(this.root), frame: this.frame, selected: this.selected };
  }

  /** Adds top-level nodes as a new list at the end of the file. */
  private appendMap(nodes: MindNode[]) {
    const { texts, eol } = this.frame;
    // A blank line keeps the new list apart from whatever comes before it.
    const before = `${texts.at(-1)!.replace(/\n+$/, "")}\n`;
    const separator = before === "\n" ? before : `${before}\n`;
    this.frame = { texts: [...texts.slice(0, -1), separator, ""], eol };
    for (const node of nodes) node.list = this.frame.texts.length - 2;
    this.root.children.push(...nodes);
  }

  /** Records an undo step: the current state, so call this before mutating. */
  private checkpoint(snapshot = this.snapshot()) {
    this.range.clear();
    this.past.push(snapshot);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
  }

  private edit(id: number) {
    this.range.clear();
    this.selected = this.editing = id;
    this.unfoldAbove(id);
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
    if (this.editing === null) {
      this.checkpoint();
      if (!change()) this.past.pop();
    } else {
      change();
    }
    this.unfoldAbove(this.selected);
  }

  private travel(from: Snapshot[], to: Snapshot[]) {
    this.finishEdit();
    this.range.clear();
    const target = from.pop();
    if (!target) return;
    to.push(this.snapshot());
    this.root = target.root;
    this.frame = target.frame;
    this.selected = target.selected;
    this.unfoldAbove(this.selected);
  }
}

function flatten(node: MindNode): number[] {
  return [node.id, ...node.children.flatMap(flatten)];
}
