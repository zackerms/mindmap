import type { View } from "./view";

/** Shift and drag draws a rectangle that reports the nodes it touches. */
export function attachMarquee(view: View, onSelect: (ids: number[]) => void) {
  const { canvas } = view;
  const box = document.createElement("div");
  box.className = "marquee";
  let start: { x: number; y: number } | null = null;
  let reported = "";

  const update = (x: number, y: number) => {
    const left = Math.min(start!.x, x);
    const top = Math.min(start!.y, y);
    const right = Math.max(start!.x, x);
    const bottom = Math.max(start!.y, y);
    Object.assign(box.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    });
    const ids = [...canvas.querySelectorAll<HTMLElement>(".node")]
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left <= right && rect.right >= left && rect.top <= bottom && rect.bottom >= top;
      })
      .map((node) => Number(node.dataset.id));
    if (ids.join() === reported) return;
    reported = ids.join();
    onSelect(ids);
  };

  canvas.addEventListener("pointerdown", (event) => {
    const onControl = (event.target as HTMLElement).closest("button, .editing");
    if (event.button !== 0 || !event.shiftKey || event.pointerType !== "mouse" || onControl) return;
    start = { x: event.clientX, y: event.clientY };
    reported = "";
    canvas.setPointerCapture(event.pointerId);
    document.body.append(box);
    update(start.x, start.y);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (start) update(event.clientX, event.clientY);
  });
  const end = () => {
    start = null;
    box.remove();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}
