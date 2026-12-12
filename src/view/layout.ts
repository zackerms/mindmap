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

const GAP_X = 48;
const GAP_Y = 14;
const GAP_TREE = 32;

/** Left-to-right tree layout with every parent centred on its subtree. */
export function layout(root: MindNode, size: (node: MindNode) => Size): Map<number, Box> {
  const boxes = new Map<number, Box>();
  const heights = new Map<number, number>();

  const stack = (nodes: MindNode[]) =>
    nodes.reduce((sum, node) => sum + heights.get(node.id)!, GAP_Y * Math.max(0, nodes.length - 1));

  const measure = (node: MindNode) => {
    node.children.forEach(measure);
    heights.set(node.id, Math.max(size(node).height, stack(node.children)));
  };

  const place = (node: MindNode, x: number, top: number, depth: number) => {
    const { width, height } = size(node);
    const total = heights.get(node.id)!;
    boxes.set(node.id, { x, y: top + (total - height) / 2, width, height, depth });
    let childTop = top + (total - stack(node.children)) / 2;
    for (const child of node.children) {
      place(child, x + width + GAP_X, childTop, depth + 1);
      childTop += heights.get(child.id)! + GAP_Y;
    }
  };

  let top = 0;
  for (const node of root.children) {
    measure(node);
    place(node, 0, top, 0);
    top += heights.get(node.id)! + GAP_TREE;
  }
  return boxes;
}
