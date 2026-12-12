import type { MindNode } from "../model/tree";

export interface Size {
  width: number;
  height: number;
}

export interface Box extends Size {
  x: number;
  y: number;
  depth: number;
}

export const GAP_X = 48;
export const GAP_Y = 14;
const GAP_TREE = 32;

/**
 * Left-to-right tree layout. Nodes of one depth start at the same x, past the
 * widest node of the depth before, and every parent is centred on its subtree.
 */
export function layout(
  root: MindNode,
  size: (node: MindNode) => Size,
  childrenOf = (node: MindNode) => node.children,
): Map<number, Box> {
  const boxes = new Map<number, Box>();
  const heights = new Map<number, number>();

  const stack = (nodes: MindNode[]) =>
    nodes.reduce((sum, node) => sum + heights.get(node.id)!, GAP_Y * Math.max(0, nodes.length - 1));

  const widths: number[] = [];

  const measure = (node: MindNode, depth: number) => {
    widths[depth] = Math.max(widths[depth] ?? 0, size(node).width);
    childrenOf(node).forEach((child) => measure(child, depth + 1));
    heights.set(node.id, Math.max(size(node).height, stack(childrenOf(node))));
  };

  const place = (node: MindNode, top: number, depth: number) => {
    const { width, height } = size(node);
    const total = heights.get(node.id)!;
    boxes.set(node.id, { x: columns[depth], y: top + (total - height) / 2, width, height, depth });
    let childTop = top + (total - stack(childrenOf(node))) / 2;
    for (const child of childrenOf(node)) {
      place(child, childTop, depth + 1);
      childTop += heights.get(child.id)! + GAP_Y;
    }
  };

  root.children.forEach((node) => measure(node, 0));
  const columns = [0];
  for (const width of widths) columns.push(columns.at(-1)! + width + GAP_X);

  let top = 0;
  for (const node of root.children) {
    place(node, top, 0);
    top += heights.get(node.id)! + GAP_TREE;
  }
  return boxes;
}
