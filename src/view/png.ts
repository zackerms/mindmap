import type { MindNode } from "../model/tree";
import { edgePath, type View } from "./view";

const PADDING = 24;
const SCALE = 2;
// Browsers refuse to draw canvases much larger than this.
const MAX_PIXELS = 16000;

/** Draws the given part of the map, as it is laid out on screen, into a PNG. */
export function renderPng(view: View, forest: MindNode[]): Promise<Blob> {
  const edges: [number, number][] = [];
  const ids: number[] = [];
  const walk = (node: MindNode, parent?: number) => {
    // Folded nodes are not on screen, so they are not in the picture either.
    if (!view.boxes.has(node.id)) return;
    ids.push(node.id);
    if (parent !== undefined) edges.push([parent, node.id]);
    node.children.forEach((child) => walk(child, node.id));
  };
  forest.forEach((node) => walk(node));

  const boxes = ids.map((id) => view.boxes.get(id)!);
  const left = Math.min(...boxes.map((box) => box.x)) - PADDING;
  const top = Math.min(...boxes.map((box) => box.y)) - PADDING;
  const width = Math.max(...boxes.map((box) => box.x + box.width)) + PADDING - left;
  const height = Math.max(...boxes.map((box) => box.y + box.height)) + PADDING - top;

  const canvas = document.createElement("canvas");
  const scale = Math.min(SCALE, MAX_PIXELS / width, MAX_PIXELS / height);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);

  const theme = getComputedStyle(document.documentElement);
  const context = canvas.getContext("2d")!;
  context.fillStyle = theme.backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.scale(scale, scale);
  context.translate(-left, -top);

  context.strokeStyle = view.edgeColor;
  context.lineWidth = 1.5;
  for (const [from, to] of edges) {
    context.stroke(new Path2D(edgePath(view.boxes.get(from)!, view.boxes.get(to)!)));
  }

  context.fillStyle = theme.color;
  context.textBaseline = "middle";
  for (const id of ids) {
    const element = view.element(id)!;
    const style = getComputedStyle(element);
    const lineHeight = parseFloat(style.lineHeight);
    const box = view.boxes.get(id)!;
    context.font = `${style.fontSize} ${style.fontFamily}`;
    element.textContent!.split("\n").forEach((line, index) => {
      const y = box.y + parseFloat(style.paddingTop) + lineHeight * (index + 0.5);
      context.fillText(line, box.x + parseFloat(style.paddingLeft), y);
    });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG failed"))), "image/png");
  });
}
