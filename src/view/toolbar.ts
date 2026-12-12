import type { Messages } from "../i18n";

export interface ToolbarActions {
  newFile(): void;
  open(): void;
  /** Left out where the browser cannot reopen files. */
  recent?(): void;
  save(): void;
  copy(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

/** Everything around the canvas: the toolbar, the shortcut hint and notices. */
export function createToolbar(t: Messages, actions: ToolbarActions) {
  const toolbar = element("header", "toolbar");
  const title = element("span", "title");
  const toast = element("div", "toast");
  toast.setAttribute("role", "status");

  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const hint = apple ? t.hint : t.hint.replaceAll("⌘", "Ctrl+").replace("⌥", "Alt+");

  const buttons: Partial<Record<keyof ToolbarActions, HTMLButtonElement>> = {};
  for (const name of ["newFile", "open", "recent", "save", "copy"] as const) {
    if (!actions[name]) continue;
    const button = element("button", "", t[name]);
    button.type = "button";
    // Keeps focus, and therefore the edit in progress, on the canvas.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => actions[name]!());
    toolbar.append(button);
    buttons[name] = button;
  }
  toolbar.append(title);
  document.body.append(toolbar, element("footer", "hint", hint), toast);

  let toastTimer = 0;
  return {
    buttons,
    notify(message: string) {
      toast.textContent = message;
      toast.classList.add("visible");
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 4000);
    },
    showFile(name: string, dirty: boolean) {
      title.textContent = dirty ? `${name} •` : name;
      title.title = dirty ? t.unsaved : "";
    },
  };
}
