import type { View } from "./view";

export interface DragHandlers {
  canDrop(source: number, target: number): boolean;
  drop(source: number, target: number): void;
}

/** How far the pointer travels before a press counts as a drag, not a click. */
const THRESHOLD = 5;

/** Drags a node onto another one to give it a new parent. */
export function attachDrag(view: View, { canDrop, drop }: DragHandlers) {
  const { canvas } = view;
  const ghost = document.createElement("div");
  ghost.className = "ghost";
  let press: { id: number; x: number; y: number } | null = null;
  let dragging = false;
  let target: HTMLElement | null = null;

  const aim = (element: HTMLElement | null) => {
    target?.classList.remove("drop-target");
    target = element;
    target?.classList.add("drop-target");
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
    ghost.style.transform = `translate(${event.clientX + 12}px, ${event.clientY + 8}px)`;
    const over = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>(".node");
    aim(over && canDrop(press.id, Number(over.dataset.id)) ? over : null);
  });

  canvas.addEventListener("pointerup", () => {
    if (press && target) drop(press.id, Number(target.dataset.id));
    end();
  });
  canvas.addEventListener("pointercancel", end);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") end();
  });
}
