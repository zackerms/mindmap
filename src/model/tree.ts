export interface MindNode {
  id: number;
  text: string;
  children: MindNode[];
  /** On a top-level node, which of the file's lists it is written to. */
  list?: number;
}

let lastId = 0;

export function createNode(text = "", children: MindNode[] = []): MindNode {
  return { id: ++lastId, text, children };
}

/**
 * The document is an invisible root whose children are the top-level bullets,
 * so any bullet list maps onto it without loss.
 */
export function createDoc(nodes: MindNode[] = []): MindNode {
  return createNode("", nodes.length > 0 ? nodes : [createNode()]);
}

export interface Location {
  node: MindNode;
  parent: MindNode;
  index: number;
}

export function locate(root: MindNode, id: number): Location | undefined {
  for (const [index, node] of root.children.entries()) {
    if (node.id === id) return { node, parent: root, index };
    const found = locate(node, id);
    if (found) return found;
  }
}

export function addSibling(root: MindNode, id: number): MindNode | undefined {
  const at = locate(root, id);
  if (!at) return;
  const node = createNode();
  node.list = at.node.list;
  at.parent.children.splice(at.index + 1, 0, node);
  return node;
}

export function addChild(root: MindNode, id: number): MindNode | undefined {
  const at = locate(root, id);
  if (!at) return;
  const node = createNode();
  at.node.children.push(node);
  return node;
}

/** Makes the node the last child of its previous sibling. */
export function indent(root: MindNode, id: number): boolean {
  const at = locate(root, id);
  if (!at || at.index === 0) return false;
  at.parent.children.splice(at.index, 1);
  at.parent.children[at.index - 1].children.push(at.node);
  return true;
}

/** Moves the node up one level, right after its parent. */
export function outdent(root: MindNode, id: number): boolean {
  const at = locate(root, id);
  if (!at || at.parent === root) return false;
  const up = locate(root, at.parent.id)!;
  at.parent.children.splice(at.index, 1);
  at.node.list = up.node.list;
  up.parent.children.splice(up.index + 1, 0, at.node);
  return true;
}

/** Swaps the node with a neighbouring sibling. */
export function move(root: MindNode, id: number, delta: -1 | 1): boolean {
  const at = locate(root, id);
  if (!at) return false;
  const to = at.index + delta;
  const siblings = at.parent.children;
  if (to < 0 || to >= siblings.length) return false;
  const other = siblings[to];
  // Trading places also trades lists, which keeps the file in canvas order.
  [at.node.list, other.list] = [other.list, at.node.list];
  [siblings[at.index], siblings[to]] = [other, at.node];
  return true;
}

/** Removes the node with its subtree and returns the id to select next. */
export function remove(root: MindNode, id: number): number | undefined {
  const at = locate(root, id);
  if (!at) return;
  const siblings = at.parent.children;
  siblings.splice(at.index, 1);
  const next = siblings[at.index - 1] ?? siblings[at.index];
  if (next) return next.id;
  if (at.parent !== root) return at.parent.id;
  const empty = createNode();
  root.children.push(empty);
  return empty.id;
}
