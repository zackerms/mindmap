import { layout, type Box } from "./layout";
import type { MindNode } from "./tree";

const SVG = "http://www.w3.org/2000/svg";
const MARGIN = 64;

/** Draws the tree on a pannable canvas, reusing one element per node. */
export class View {
  boxes = new Map<number, Box>();
  private world = document.createElement("div");
  private edges = document.createElementNS(SVG, "svg");
  private elements = new Map<number, HTMLElement>();
  private x = 0;
  private y = 0;

  constructor(
    readonly canvas: HTMLElement,
    private placeholder: string,
  ) {
    this.world.className = "world";
    this.edges.classList.add("edges");
    this.world.append(this.edges);
    canvas.append(this.world);
  }

  element(id: number): HTMLElement | undefined {
    return this.elements.get(id);
  }

  render(root: MindNode, selected: number, editing: number | null) {
    const seen = new Set<number>();
    const sync = (node: MindNode) => {
      seen.add(node.id);
      let el = this.elements.get(node.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "node";
        el.dataset.id = String(node.id);
        el.dataset.placeholder = this.placeholder;
        this.world.append(el);
        this.elements.set(node.id, el);
      }
      // Rewriting the text being typed would move the caret.
      if (node.id !== editing && el.textContent !== node.text) el.textContent = node.text;
      el.contentEditable = node.id === editing ? "plaintext-only" : "false";
      el.classList.toggle("empty", node.text === "");
      el.classList.toggle("selected", node.id === selected);
      el.classList.toggle("editing", node.id === editing);
      node.children.forEach(sync);
    };
    root.children.forEach(sync);

    for (const [id, el] of this.elements) {
      if (seen.has(id)) continue;
      el.remove();
      this.elements.delete(id);
    }

    this.boxes = layout(root, (node) => {
      const el = this.elements.get(node.id)!;
      return { width: el.offsetWidth, height: el.offsetHeight };
    });
    for (const [id, box] of this.boxes) {
      this.elements.get(id)!.style.transform = `translate(${box.x}px, ${box.y}px)`;
    }
    this.drawEdges(root);
  }

  private drawEdges(root: MindNode) {
    const paths: SVGPathElement[] = [];
    const draw = (node: MindNode) => {
      const from = this.boxes.get(node.id)!;
      for (const child of node.children) {
        const to = this.boxes.get(child.id)!;
        const x1 = from.x + from.width;
        const y1 = from.y + from.height / 2;
        const y2 = to.y + to.height / 2;
        const mid = (x1 + to.x) / 2;
        const path = document.createElementNS(SVG, "path");
        path.setAttribute("d", `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${to.x} ${y2}`);
        paths.push(path);
        draw(child);
      }
    };
    root.children.forEach(draw);
    this.edges.replaceChildren(...paths);
  }

  pan(dx: number, dy: number) {
    this.x += dx;
    this.y += dy;
    const [x, y] = [Math.round(this.x), Math.round(this.y)];
    this.world.style.transform = `translate(${x}px, ${y}px)`;
    // The dot grid moves with the map, giving a sense of distance.
    this.canvas.style.backgroundPosition = `${x}px ${y}px`;
  }

  /** Puts the start of the document at the left, vertically centred. */
  center() {
    const boxes = [...this.boxes.values()];
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const x = Math.max(MARGIN, this.canvas.clientWidth * 0.2);
    const y = Math.max(MARGIN, (this.canvas.clientHeight - bottom) / 2);
    this.pan(x - this.x, y - this.y);
  }

  /** Pans just enough to bring the node into the viewport. */
  reveal(id: number) {
    const box = this.boxes.get(id);
    if (!box) return;
    const shift = (start: number, size: number, viewport: number) => {
      if (start < MARGIN) return MARGIN - start;
      const overflow = start + size - (viewport - MARGIN);
      return overflow > 0 ? -Math.min(overflow, start - MARGIN) : 0;
    };
    this.pan(
      shift(box.x + this.x, box.width, this.canvas.clientWidth),
      shift(box.y + this.y, box.height, this.canvas.clientHeight),
    );
  }
}
