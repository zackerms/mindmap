import { Editor } from "./editor";
import { Session } from "./files";
import { messages, pickLocale } from "./i18n";
import { MindDocument } from "./model/document";
import { attachGestures } from "./view/gestures";
import { attachMarquee } from "./view/marquee";
import { attachDrag } from "./view/drag";
import { attachContextMenu, createMenu } from "./view/menu";
import { renderPng } from "./view/png";
import "./view/style.css";
import { createToolbar } from "./view/toolbar";
import { View } from "./view/view";

const locale = pickLocale(navigator.languages);
const t = messages(locale);
document.documentElement.lang = locale;

const canvas = document.createElement("main");
canvas.className = "canvas";
document.body.append(canvas);

const view = new View(canvas, t.placeholder, {
  child: t.addChild,
  sibling: t.addSibling,
  fold: t.fold,
  unfold: t.unfold,
});
attachGestures(view);

function run(action: () => Promise<unknown>) {
  action().catch((error) => {
    console.error(error);
    notify(t.failed);
  });
}

const save = () =>
  run(async () => {
    await session.save();
    showFile();
  });
const open = () => run(() => session.open());

const menu = createMenu();
const listRecentFiles = async () => {
  editor.finishEdit();
  const files = await session.recentFiles();
  if (files.length === 0) return notify(t.noRecent);
  const { left, bottom } = toolbar.buttons.recent!.getBoundingClientRect();
  const items = files.map(({ handle, openedAt }) => ({
    label: handle.name,
    // Names can repeat across folders, which the browser does not reveal.
    detail: new Date(openedAt).toLocaleString(locale, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    run: () => {
      const openIt = () => run(() => session.openRecent(handle));
      if (!session.dirty) return openIt();
      // Asked in place: reopening the list to repeat the choice takes too long.
      menu.open(left, bottom + 6, [{ label: t.discardAndOpen, detail: handle.name, run: openIt }]);
    },
  }));
  menu.open(left, bottom + 6, items);
};
const showRecent = window.showOpenFilePicker ? () => run(listRecentFiles) : undefined;

const toolbar = createToolbar(t, {
  newFile: () => session.blank(),
  open,
  recent: showRecent,
  save,
});
const notify = (message: string) => toolbar.notify(message);
const showFile = () => {
  toolbar.showFile(session.name, session.dirty);
  // Tells the browser's tabs apart.
  document.title = `${session.dirty ? "• " : ""}${session.name} - mindmap`;
};

const session: Session = new Session(() => editor, t, notify);
const editor = new Editor(
  new MindDocument(),
  view,
  () => {
    showFile();
    session.keepDraft();
  },
  () => notify(t.copied),
);

attachMarquee(view, (ids) => editor.selectRange(ids));
attachDrag(view, {
  canDrop: (source, target) => editor.canMove(source, target),
  drop: (source, target, place) => editor.moveTo(source, target, place),
});

attachContextMenu(menu, canvas, (target) => {
  const { doc } = editor;
  const scope = doc.range.size > 0 ? "range" : target.closest(".node") ? "node" : "all";
  const items = [{ label: t.newMap, run: () => editor.addMap() }];
  if (doc.isBlank) return items;
  return [
    ...items,
    {
      label: t.copy,
      run: () =>
        run(async () => {
          await navigator.clipboard.writeText(doc.copy(scope));
          notify(t.copied);
        }),
    },
    {
      label: t.copyImage,
      run: () =>
        run(async () => {
          // The image is handed over as a promise so Safari keeps the permission.
          const png = renderPng(view, doc.pick(scope));
          await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
          notify(t.copiedImage);
        }),
    },
  ];
});

window.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
  const action = { s: save, o: open, p: showRecent }[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  action();
});

window.addEventListener("focus", () => run(() => session.refresh()));

run(() => session.restore());
