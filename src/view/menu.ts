export interface MenuItem {
  label: string;
  run(): void;
}

/** Replaces the browser's context menu over an element, except on text being edited. */
export function attachContextMenu(target: HTMLElement, itemsFor: (on: HTMLElement) => MenuItem[]) {
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.setAttribute("role", "menu");

  const close = () => menu.remove();

  const createItem = ({ label, run }: MenuItem) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = label;
    item.addEventListener("click", () => {
      // Closed first, so that the action is free to take the focus.
      close();
      run();
    });
    return item;
  };

  target.addEventListener("contextmenu", (event) => {
    if ((event.target as HTMLElement).closest(".editing")) return;
    event.preventDefault();
    menu.replaceChildren(...itemsFor(event.target as HTMLElement).map(createItem));
    document.body.append(menu);
    // Kept inside the window when opened near its edge.
    menu.style.left = `${Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 4)}px`;
    menu.style.top = `${Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 4)}px`;
    menu.querySelector("button")!.focus();
  });

  window.addEventListener("pointerdown", (event) => {
    if (!menu.contains(event.target as Node)) close();
  }, true);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  window.addEventListener("wheel", close);
  window.addEventListener("blur", close);
}
