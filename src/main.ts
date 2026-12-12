import { Editor } from "./editor";
import { messages, pickLocale } from "./i18n";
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

const canvas = element("main", "canvas");
const toolbar = element("header", "toolbar");
const title = element("span", "title");
const toast = element("div", "toast");
toast.setAttribute("role", "status");
document.body.append(canvas, toolbar, element("footer", "hint", t.hint), toast);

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

const session: Session = new Session(() => editor, t, notify);
const editor = new Editor(createDoc(), new View(canvas, t.placeholder), () => {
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

window.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
  const action = { s: save, o: open }[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  action();
});

window.addEventListener("focus", () => run(() => session.refresh()));

session.restore();
