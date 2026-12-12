import { Editor } from "./editor";
import { attachGestures } from "./gestures";
import { messages, pickLocale } from "./i18n";
import { parse, serialize } from "./markdown";
import { Session } from "./session";
import "./style.css";
import { createDoc } from "./tree";
import { View } from "./view";

const locale = pickLocale(navigator.languages);
const t = messages(locale);
document.documentElement.lang = locale;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

const apple = /Mac|iPhone|iPad/.test(navigator.platform);
const hint = apple ? t.hint : t.hint.replace("⌘", "Ctrl+").replace("⌥", "Alt+");

const canvas = element("main", "canvas");
const toolbar = element("header", "toolbar");
const title = element("span", "title");
const toast = element("div", "toast");
toast.setAttribute("role", "status");
document.body.append(canvas, toolbar, element("footer", "hint", hint), toast);

let toastTimer = 0;
function notify(message: string) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 4000);
}

function run(action: () => Promise<unknown>) {
  action().catch((error) => {
    console.error(error);
    notify(t.failed);
  });
}

function showTitle() {
  title.textContent = session.dirty ? `${session.name} •` : session.name;
  title.title = session.dirty ? t.unsaved : "";
}

const view = new View(canvas, t.placeholder);
attachGestures(view);

const session: Session = new Session(() => editor, t, notify);
const editor = new Editor(createDoc(), view, () => {
  showTitle();
  session.keepDraft();
});

const save = () =>
  run(async () => {
    await session.save();
    showTitle();
  });
const open = () => run(() => session.open());

const buttons: [string, () => void][] = [
  [t.newFile, () => session.blank()],
  [t.open, open],
  [t.save, save],
  [
    t.copy,
    () =>
      run(async () => {
        await navigator.clipboard.writeText(serialize(editor.root.children));
        notify(t.copied);
      }),
  ],
];
for (const [label, action] of buttons) {
  const button = element("button", "", label);
  button.type = "button";
  // Keeps focus, and therefore the edit in progress, on the canvas.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", action);
  toolbar.append(button);
}
toolbar.append(title);

const zoomLevel = element("button", "zoom", "100%");
zoomLevel.type = "button";
zoomLevel.title = t.resetZoom;
zoomLevel.addEventListener("mousedown", (event) => event.preventDefault());
zoomLevel.addEventListener("click", () => view.zoom(1 / view.scale));
view.onZoom = (scale) => (zoomLevel.textContent = `${Math.round(scale * 100)}%`);
document.body.append(zoomLevel);

window.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
  const factor = { "=": 1.2, "+": 1.2, "-": 1 / 1.2, "0": 1 / view.scale }[event.key];
  if (factor === undefined) return;
  event.preventDefault();
  view.zoom(factor);
});

window.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
  const action = { s: save, o: open }[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  action();
});

// While text is being edited the browser's own clipboard behaviour applies.
for (const type of ["copy", "cut"] as const) {
  document.addEventListener(type, (event) => {
    if (editor.editing !== null) return;
    event.preventDefault();
    event.clipboardData!.setData("text/plain", type === "cut" ? editor.cut() : editor.copy());
    notify(t.copied);
  });
}
document.addEventListener("paste", (event) => {
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (editor.editing !== null && !text.trim().includes("\n")) return;
  event.preventDefault();
  editor.paste(parse(text).nodes);
});

window.addEventListener("focus", () => run(() => session.refresh()));

session.restore();
