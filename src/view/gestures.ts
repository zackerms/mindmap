import type { View } from "./view";

interface Point {
  x: number;
  y: number;
}

/** Safari reports trackpad pinches with its own event instead of ctrl+wheel. */
interface GestureEvent extends MouseEvent {
  scale: number;
}

const MAX_WHEEL_STEP = 25;

/** Pans and zooms the canvas with a mouse, trackpad, touch screen or zoom keys. */
export function attachGestures(view: View) {
  const { canvas } = view;
  const pointers = new Map<number, Point>();

  canvas.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement;
    // Only the primary button drags; the others open menus. Shift selects a range.
    if (event.button !== 0 || event.shiftKey || target.closest("button")) return;
    const node = target.closest(".node");
    // A mouse drags only the background; fingers may start anywhere but on text being edited.
    if (node && (event.pointerType === "mouse" || node.classList.contains("editing"))) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Capturing on a node would redirect its double click to the canvas.
    if (!node) canvas.setPointerCapture(event.pointerId);
  });

  const span = () => {
    const [a, b = a] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  canvas.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    const before = span();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = span();
    view.pan(after.x - before.x, after.y - before.y);
    if (before.distance > 0) view.zoom(after.distance / before.distance, after.x, after.y);
  });

  const release = (event: PointerEvent) => pointers.delete(event.pointerId);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      if (event.ctrlKey || event.metaKey) {
        const step = Math.max(-MAX_WHEEL_STEP, Math.min(MAX_WHEEL_STEP, event.deltaY));
        view.zoom(Math.exp(-step / 100), event.clientX, event.clientY);
      } else {
        view.pan(-event.deltaX, -event.deltaY);
      }
    },
    { passive: false },
  );

  window.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const factor = { "=": 1.2, "+": 1.2, "-": 1 / 1.2, "0": 1 / view.scale }[event.key];
    if (factor === undefined) return;
    event.preventDefault();
    view.zoom(factor);
  });

  let pinched = 1;
  canvas.addEventListener("gesturestart", (event) => {
    event.preventDefault();
    pinched = 1;
  });
  canvas.addEventListener("gesturechange", (event) => {
    event.preventDefault();
    const { scale, clientX, clientY } = event as GestureEvent;
    // Touch screens fire this too, where the pointers above already zoom.
    if (pointers.size === 0) view.zoom(scale / pinched, clientX, clientY);
    pinched = scale;
  });
}
