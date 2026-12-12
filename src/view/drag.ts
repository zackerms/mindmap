import type { Place } from "../model/document";
import { GAP_Y } from "./layout";
import type { View } from "./view";

export interface DragHandlers {
  canDrop(source: number, target: number): boolean;
  drop(source: number, target: number, place: Place): void;
}

interface Aim {
  element: HTMLElement;
  place: Place;
}

/** How far the pointer travels before a press counts as a drag, not a click. */
const THRESHOLD = 5;

/** How much of a node's height, at its top and at its bottom, drops beside it. */
const EDGE = 0.25;

const CLASSES: Record<Place, string> = {
  before: "drop-before",
  child: "drop-child",
  after: "drop-after",
};

/** Drags a node above or below another to reorder, or onto it to nest under it. */
export function attachDrag(view: View, { canDrop, drop }: DragHandlers) {
  const { canvas } = view;
  const ghost = document.createElement("div");
  ghost.className = "ghost";
  let press: { id: number; x: number; y: number } | null = null;
  let dragging = false;
  let target: Aim | null = null;

  const aim = (next: Aim | null) => {
    target?.element.classList.remove(CLASSES[target.place]);
    target = next;
    target?.element.classList.add(CLASSES[target.place]);
  };

  const nodeAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>(".node");

  /** What a drop at this point would do. The gap between nodes counts too. */
  const aimAt = (source: number, x: number, y: number): Aim | null => {
    const reach = (GAP_Y / 2) * view.scale;
    const direct = nodeAt(x, y);
    const near = direct ? [direct] : [nodeAt(x, y - reach), nodeAt(x, y + reach)];
    const element = near.find((node) => node && canDrop(source, Number(node.dataset.id)));
    if (!element) return null;
    const { top, height } = element.getBoundingClientRect();
    const at = (y - top) / height;
    return { element, place: at < EDGE ? "before" : at > 1 - EDGE ? "after" : "child" };
  };

  const end = () => {
    press = null;
    dragging = false;
    aim(null);
    ghost.remove();
    canvas.classList.remove("dragging");
  };

  canvas.addEventListener("pointerdown", (event) => {
    const node = (event.target as HTMLElement).closest<HTMLElement>(".node:not(.editing)");
    // Fingers pan the canvas, so only a mouse or pen drags nodes.
    const primary = event.button === 0 && !event.shiftKey && !event.ctrlKey;
    if (!node || !primary || event.pointerType === "touch") return;
    press = { id: Number(node.dataset.id), x: event.clientX, y: event.clientY };
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!press) return;
    if (!dragging) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < THRESHOLD) return;
      dragging = true;
      // Captured only now, as capturing earlier would swallow clicks on the node.
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("dragging");
      view.hideActions();
      ghost.textContent = view.element(press.id)!.textContent!.split("\n")[0];
      document.body.append(ghost);
    }
    // Far enough below the pointer to leave the drop line in sight.
    ghost.style.transform = `translate(${event.clientX + 12}px, ${event.clientY + 18}px)`;
    aim(aimAt(press.id, event.clientX, event.clientY));
  });

  canvas.addEventListener("pointerup", () => {
    if (press && target) drop(press.id, Number(target.element.dataset.id), target.place);
    end();
  });
  canvas.addEventListener("pointercancel", end);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") end();
  });
}
