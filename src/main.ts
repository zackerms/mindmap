import { Editor } from "./editor";
import { Session } from "./files";
import { messages, pickLocale } from "./i18n";
import { MindDocument } from "./model/document";
import { attachGestures } from "./view/gestures";
import { attachMarquee } from "./view/marquee";
import { attachDrag } from "./view/drag";
import { attachContextMenu } from "./view/menu";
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

const toolbar = createToolbar(t, {
  newFile: () => session.blank(),
  open,
  save,
  copy: () =>
    run(async () => {
      await navigator.clipboard.writeText(editor.doc.toMarkdown());
      notify(t.copied);
    }),
});
const notify = (message: string) => toolbar.notify(message);
const showFile = () => toolbar.showFile(session.name, session.dirty);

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
  drop: (source, target) => editor.moveUnder(source, target),
});

attachContextMenu(canvas, (target) => {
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
  const action = { s: save, o: open }[event.key.toLowerCase()];
  if (!action) return;
  event.preventDefault();
  action();
});

window.addEventListener("focus", () => run(() => session.refresh()));

session.restore();
