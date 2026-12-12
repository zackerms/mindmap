import { GAP_X, layout, type Box } from "./layout";
import type { MindNode } from "../model/tree";

const SVG = "http://www.w3.org/2000/svg";
const MARGIN = 64;
const GRID = 24;
const MIN_SCALE = 0.1;
const MAX_SCALE = 4;

/** A line from the right of one node to the left of another. */
export function edgePath(from: Box, to: Box): string {
  const x1 = from.x + from.width;
  const y1 = from.y + from.height / 2;
  const y2 = to.y + to.height / 2;
  // Run straight to the column gap so that all curves of a column line up.
  const bend = to.x - GAP_X;
  const mid = to.x - GAP_X / 2;
  return `M${x1} ${y1}H${bend}C${mid} ${y1} ${mid} ${y2} ${to.x} ${y2}`;
}

// The filled box is the selected node; the outlined one shows where the new node goes.
const ICONS = {
  child:
    '<rect class="solid" x="1" y="9" width="6" height="6" rx="1"/><path d="M7 12h4"/>' +
    '<rect x="11" y="6" width="12" height="12" rx="2"/><path d="M17 9v6M14 12h6"/>',
  sibling:
    '<rect class="solid" x="5" y="1" width="14" height="6" rx="1"/>' +
    '<rect x="5" y="11" width="14" height="12" rx="2"/><path d="M12 14v6M9 17h6"/>',
  fold: '<path d="M12 6l-6 6 6 6M19 6l-6 6 6 6"/>',
  unfold: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>',
};

export interface Labels {
  child: string;
  sibling: string;
  fold: string;
  unfold: string;
}

/** Draws the tree on a pannable canvas, reusing one element per node. */
export class View {
  boxes = new Map<number, Box>();
  scale = 1;
  private world = document.createElement("div");
  private edges = document.createElementNS(SVG, "svg");
  private elements = new Map<number, HTMLElement>();
  private addChild: HTMLButtonElement;
  private addSibling: HTMLButtonElement;
  private fold: HTMLButtonElement;
  /** The count shown on each folded node, which opens it again. */
  private badges = new Map<number, HTMLButtonElement>();
  /** The nodes that were folded at the last render. */
  private folded = new Set<number>();
  private x = 0;
  private y = 0;

  constructor(
    readonly canvas: HTMLElement,
    private placeholder: string,
    private labels: Labels,
  ) {
    this.world.className = "world";
    this.edges.classList.add("edges");
    this.world.append(this.edges);
    canvas.append(this.world);
    this.addChild = this.createButton("add", labels.child, ICONS.child);
    this.addChild.dataset.add = "child";
    this.addSibling = this.createButton("add", labels.sibling, ICONS.sibling);
    this.addSibling.dataset.add = "sibling";
    this.fold = this.createButton("add", labels.fold, ICONS.fold);
    this.hideActions();
  }

  private createButton(className: string, label: string, icon = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.title = label;
    button.setAttribute("aria-label", label);
    if (icon) this.setIcon(button, label, icon);
    button.tabIndex = -1;
    this.world.append(button);
    return button;
  }

  private setIcon(button: HTMLButtonElement, label: string, icon: string) {
    button.title = label;
    button.setAttribute("aria-label", label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  }

  /**
   * Places the add buttons to the right of and below a node, and the fold button
   * above it, which opens the node again once folded. Roots get no sibling button.
   */
  showActions(id: number, foldable: boolean) {
    const { x, y, width, height, depth } = this.boxes.get(id)!;
    // Moves past the count of a folded node, which sits in the same place.
    const right = x + width + (this.badges.has(id) ? 42 : 18);
    this.addChild.style.transform = `translate(${right}px, ${y + height / 2}px)`;
    this.addSibling.style.transform = `translate(${x + width / 2}px, ${y + height + 8}px)`;
    this.fold.style.transform = `translate(${x + width / 2}px, ${y - 8}px)`;
    this.fold.dataset.fold = String(id);
    this.addChild.hidden = false;
    this.addSibling.hidden = depth === 0;
    this.fold.hidden = !foldable;
    const state = this.folded.has(id) ? "unfold" : "fold";
    this.setIcon(this.fold, this.labels[state], ICONS[state]);
  }

  hideActions() {
    this.addChild.hidden = this.addSibling.hidden = this.fold.hidden = true;
  }

  get edgeColor(): string {
    return getComputedStyle(this.edges).stroke;
  }

  element(id: number): HTMLElement | undefined {
    return this.elements.get(id);
  }

  render(
    root: MindNode,
    selected: number,
    editing: number | null,
    collapsed: Set<number>,
    range: Set<number>,
  ) {
    const childrenOf = (node: MindNode) => (collapsed.has(node.id) ? [] : node.children);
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
      el.classList.toggle("selected", range.size > 0 ? range.has(node.id) : node.id === selected);
      el.classList.toggle("editing", node.id === editing);
      childrenOf(node).forEach(sync);
    };
    root.children.forEach(sync);

    for (const [id, el] of this.elements) {
      if (seen.has(id)) continue;
      el.remove();
      this.elements.delete(id);
    }

    const size = (node: MindNode) => {
      const el = this.elements.get(node.id)!;
      return { width: el.offsetWidth, height: el.offsetHeight };
    };
    this.relayout(layout(root, size, childrenOf), collapsed);
    for (const [id, box] of this.boxes) {
      this.elements.get(id)!.style.transform = `translate(${box.x}px, ${box.y}px)`;
    }
    this.drawEdges(root, childrenOf);
    this.drawBadges(root, collapsed);
  }

  /**
   * Folding re-flows the map, so this holds the node that was folded or opened
   * where it was, along with the button under the pointer.
   */
  private relayout(boxes: Map<number, Box>, collapsed: Set<number>) {
    const toggled = [...this.folded, ...collapsed].find(
      (id) => this.folded.has(id) !== collapsed.has(id) && this.boxes.has(id) && boxes.has(id),
    );
    if (toggled !== undefined) {
      const from = this.boxes.get(toggled)!;
      const to = boxes.get(toggled)!;
      this.pan((from.x - to.x) * this.scale, (from.y - to.y) * this.scale);
    }
    this.boxes = boxes;
    this.folded = new Set(collapsed);
  }

  private drawBadges(root: MindNode, collapsed: Set<number>) {
    const count = (node: MindNode): number =>
      node.children.reduce((sum, child) => sum + 1 + count(child), 0);
    const seen = new Set<number>();
    const draw = (node: MindNode) => {
      if (!collapsed.has(node.id)) return node.children.forEach(draw);
      if (node.children.length === 0) return;
      seen.add(node.id);
      let badge = this.badges.get(node.id);
      if (!badge) {
        badge = this.createButton("badge", this.labels.unfold);
        badge.dataset.fold = String(node.id);
        this.badges.set(node.id, badge);
      }
      badge.textContent = String(count(node));
      const { x, y, width, height } = this.boxes.get(node.id)!;
      badge.style.transform = `translate(${x + width + 4}px, ${y + height / 2}px)`;
    };
    root.children.forEach(draw);

    for (const [id, badge] of this.badges) {
      if (seen.has(id)) continue;
      badge.remove();
      this.badges.delete(id);
    }
  }

  private drawEdges(root: MindNode, childrenOf: (node: MindNode) => MindNode[]) {
    const paths: SVGPathElement[] = [];
    const draw = (node: MindNode) => {
      const from = this.boxes.get(node.id)!;
      for (const child of childrenOf(node)) {
        const to = this.boxes.get(child.id)!;
        const path = document.createElementNS(SVG, "path");
        path.setAttribute("d", edgePath(from, to));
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
    this.apply();
  }

  /** Scales by a factor while the given viewport point stays where it is. */
  zoom(factor: number, originX = this.canvas.clientWidth / 2, originY = this.canvas.clientHeight / 2) {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
    const ratio = scale / this.scale;
    this.x = originX - (originX - this.x) * ratio;
    this.y = originY - (originY - this.y) * ratio;
    this.scale = scale;
    this.apply();
  }

  private apply() {
    const [x, y] = [Math.round(this.x), Math.round(this.y)];
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${this.scale})`;
    // The dot grid follows the map to show distance and scale. It gets
    // coarser when zoomed far out so the dots do not merge into a grey fill.
    let step = GRID * this.scale;
    while (step < GRID / 2) step *= 2;
    this.canvas.style.backgroundSize = `${step}px ${step}px`;
    this.canvas.style.backgroundPosition = `${x}px ${y}px`;
  }

  /** Puts the start of the document at the left, vertically centred. */
  center() {
    const boxes = [...this.boxes.values()];
    const bottom = Math.max(...boxes.map((box) => box.y + box.height)) * this.scale;
    const x = Math.max(MARGIN, this.canvas.clientWidth * 0.2);
    const y = Math.max(MARGIN, (this.canvas.clientHeight - bottom) / 2);
    this.pan(x - this.x, y - this.y);
  }

  /** Pans just enough to bring the node into the viewport, or its start if too big. */
  reveal(id: number) {
    const box = this.boxes.get(id);
    if (!box) return;
    const { scale } = this;
    this.revealArea(
      box.x * scale + this.x,
      box.y * scale + this.y,
      box.width * scale,
      box.height * scale,
    );
  }

  /** Like `reveal`, for a rectangle measured on screen such as the caret. */
  revealRect(rect: DOMRect) {
    const origin = this.canvas.getBoundingClientRect();
    this.revealArea(rect.x - origin.x, rect.y - origin.y, rect.width, rect.height);
  }

  private revealArea(left: number, top: number, width: number, height: number) {
    const shift = (start: number, size: number, viewport: number) => {
      if (start < MARGIN) return MARGIN - start;
      const overflow = start + size - (viewport - MARGIN);
      return overflow > 0 ? -Math.min(overflow, start - MARGIN) : 0;
    };
    this.pan(
      shift(left, width, this.canvas.clientWidth),
      shift(top, height, this.canvas.clientHeight),
    );
  }
}
