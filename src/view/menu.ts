export interface MenuItem {
  label: string;
  /** Secondary text shown beside the label. */
  detail?: string;
  run(): void;
}

export type Menu = ReturnType<typeof createMenu>;

/** A small popup list of actions, driven by pointer or arrow keys. */
export function createMenu() {
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.setAttribute("role", "menu");

  const close = () => menu.remove();

  const createItem = ({ label, detail, run }: MenuItem) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = label;
    if (detail) {
      const aside = document.createElement("small");
      aside.textContent = detail;
      item.append(aside);
    }
    item.addEventListener("click", () => {
      // Closed first, so that the action is free to take the focus.
      close();
      run();
    });
    return item;
  };

  menu.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const items = [...menu.querySelectorAll("button")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + step + items.length) % items.length].focus();
  });
  window.addEventListener("pointerdown", (event) => {
    if (!menu.contains(event.target as Node)) close();
  }, true);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  window.addEventListener("wheel", close);
  window.addEventListener("blur", close);

  return {
    open(x: number, y: number, items: MenuItem[]) {
      menu.replaceChildren(...items.map(createItem));
      document.body.append(menu);
      // Kept inside the window when opened near its edge.
      menu.style.left = `${Math.min(x, window.innerWidth - menu.offsetWidth - 4)}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - menu.offsetHeight - 4)}px`;
      menu.querySelector("button")!.focus();
    },
  };
}

/** Replaces the browser's context menu over an element, except on text being edited. */
export function attachContextMenu(
  menu: Menu,
  target: HTMLElement,
  itemsFor: (on: HTMLElement) => MenuItem[],
) {
  target.addEventListener("contextmenu", (event) => {
    if ((event.target as HTMLElement).closest(".editing")) return;
    event.preventDefault();
    menu.open(event.clientX, event.clientY, itemsFor(event.target as HTMLElement));
  });
}
