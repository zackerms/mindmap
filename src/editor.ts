import { commands } from "./commands";
import { findBinding, shortcutOf } from "./keymap";
import type { MindDocument, Place } from "./model/document";
import { isList, parse, type Frame } from "./model/markdown";
import type { MindNode } from "./model/tree";
import type { View } from "./view/view";

/**
 * Turns keys, pointers and the clipboard into changes of the document, and
 * brings the view up to date after each one.
 */
export class Editor {
  /** The node that currently has the caret. */
  private focused: number | null = null;
  /** True while the selection is driven by mouse or touch, which shows the add buttons. */
  private pointing = false;

  constructor(
    readonly doc: MindDocument,
    private view: View,
    private onChange: () => void,
    private onCopy: () => void,
  ) {
    this.listen();
  }

  load(root: MindNode, frame?: Frame) {
    this.doc.load(root, frame);
    this.render();
    this.view.center();
    // A blank document is ready to type into.
    if (this.doc.isBlank) this.change((doc) => doc.startEdit(doc.selected));
  }

  replace(root: MindNode, frame?: Frame) {
    this.change((doc) => doc.replace(root, frame));
  }

  addMap() {
    this.change(commands.addMap);
  }

  canMove(id: number, target: number): boolean {
    return this.doc.canMove(id, target);
  }

  moveTo(id: number, target: number, place: Place) {
    this.pointing = false;
    this.change((doc) => doc.moveTo(id, target, place));
  }

  selectRange(ids: number[]) {
    this.pointing = false;
    this.change((doc) => doc.setRange(ids));
  }

  finishEdit() {
    if (this.doc.editing !== null) this.change((doc) => doc.finishEdit());
  }

  private change(action: (doc: MindDocument) => void) {
    action(this.doc);
    this.render();
  }

  private render() {
    const { root, selected, editing, collapsed, range } = this.doc;
    if (this.focused !== null && this.focused !== editing) {
      this.view.element(this.focused)?.blur();
    }

    this.view.render(root, selected, editing, collapsed, range);
    // A blank node is discarded when left, so there is nothing to add to yet.
    const node = this.doc.node(selected);
    if (this.pointing && node.text.trim()) this.view.showActions(selected, node.children.length > 0);
    else this.view.hideActions();

    if (editing !== null) this.focus(editing, editing !== this.focused);
    this.focused = editing;
    // Panning while a range is being dragged would move nodes under the pointer.
    if (range.size === 0) this.reveal();
    this.onChange();
  }

  /** Keeps what is being worked on in sight: the caret while typing, else the node. */
  private reveal() {
    const { selected, editing } = this.doc;
    const selection = window.getSelection()!;
    const caret =
      editing !== null && selection.rangeCount > 0
        ? selection.getRangeAt(0).getBoundingClientRect()
        : undefined;
    // An empty line gives the caret no size, so fall back to the node.
    if (caret?.height) this.view.revealRect(caret);
    else this.view.reveal(selected);
  }

  private focus(id: number, caretToEnd: boolean) {
    const el = this.view.element(id)!;
    el.focus({ preventScroll: true });
    if (!caretToEnd) return;
    const selection = window.getSelection()!;
    selection.selectAllChildren(el);
    selection.collapseToEnd();
  }

  private caretOnEdgeLine(direction: "up" | "down"): boolean {
    const el = this.view.element(this.doc.editing!)!;
    const caret = window.getSelection()!.getRangeAt(0);
    const head = document.createRange();
    head.selectNodeContents(el);
    head.setEnd(caret.startContainer, caret.startOffset);
    const before = head.toString();
    // A trailing newline is the browser's placeholder for the caret.
    const after = el.textContent!.slice(before.length).replace(/\n$/, "");
    return !(direction === "up" ? before : after).includes("\n");
  }

  private keydown(event: KeyboardEvent) {
    // Keys pressed during IME composition belong to the input method.
    if (event.isComposing || event.keyCode === 229) return;
    // Focused toolbar buttons keep their native keys.
    if ((event.target as HTMLElement).closest("button")) return;

    const editing = this.doc.editing !== null;
    // Typing keeps the add buttons; moving around by keyboard puts them away.
    if (!editing || ["Enter", "Tab", "Escape", "ArrowUp", "ArrowDown"].includes(event.key)) {
      this.pointing = false;
      this.view.hideActions();
    }

    const binding = findBinding(shortcutOf(event), {
      doc: this.doc,
      caretOnEdge: (direction) => this.caretOnEdgeLine(direction),
    });
    if (!binding) return;
    if (!binding.keepDefault) event.preventDefault();
    this.change(binding.command);
  }

  private listen() {
    this.listenToKeys();
    this.listenToPointer();
    this.listenToClipboard();
  }

  private listenToKeys() {
    window.addEventListener("keydown", (event) => this.keydown(event));

    this.view.canvas.addEventListener("input", (event) => {
      const id = nodeId(event.target);
      if (id === undefined || id !== this.doc.editing) return;
      const el = this.view.element(id)!;
      // Browsers leave a <br> behind when all text is erased, which adds a blank line.
      if (!el.textContent) el.replaceChildren();
      this.change((doc) => doc.setText(el.textContent!));
    });
  }

  private listenToPointer() {
    const { canvas } = this.view;
    const button = (target: EventTarget | null) =>
      (target as HTMLElement).closest<HTMLElement>("[data-add], [data-fold]")?.dataset;

    canvas.addEventListener("pointerdown", (event) => {
      // Keeps focus on the node; the click that follows does the work.
      if (button(event.target)) return event.preventDefault();
      const id = nodeId(event.target);
      const secondary = event.button !== 0 || event.ctrlKey;
      // A press on the range keeps it, to drag it or open its menu. A plain
      // click still selects the one node, once it is clear it was not a drag.
      if (id !== undefined && this.doc.range.has(id) && !event.shiftKey) {
        return event.preventDefault();
      }
      // Shift starts a range, which is reported separately.
      if (event.shiftKey && id !== this.doc.editing) {
        event.preventDefault();
        return this.finishEdit();
      }
      this.pointing = id !== undefined;
      if (id !== undefined && id === this.doc.editing) return this.render();
      event.preventDefault();
      this.change((doc) => {
        if (id !== undefined) return doc.select(id);
        doc.finishEdit();
        if (!secondary) doc.clearRange();
      });
    });

    canvas.addEventListener("click", (event) => {
      const id = nodeId(event.target);
      if (id !== undefined && this.doc.range.has(id) && !event.shiftKey) {
        this.pointing = true;
        return this.change((doc) => doc.select(id));
      }
      const data = button(event.target);
      if (!data) return;
      this.pointing = true;
      if (data.fold) this.change((doc) => doc.toggleFold(Number(data.fold)));
      else this.change(data.add === "child" ? commands.addChild : commands.addSibling);
    });

    canvas.addEventListener("dblclick", (event) => {
      const id = nodeId(event.target);
      if (id !== undefined && id !== this.doc.editing) this.change((doc) => doc.startEdit(id));
    });
  }

  private listenToClipboard() {
    // While text is being edited the browser's own clipboard behaviour applies,
    // except that copying with no text selected copies the node.
    for (const type of ["copy", "cut"] as const) {
      document.addEventListener(type, (event) => {
        const textSelected = !window.getSelection()!.isCollapsed;
        if (this.doc.editing !== null && (type === "cut" || textSelected)) return;
        event.preventDefault();
        let text = "";
        if (type === "cut") this.change((doc) => (text = doc.cut()));
        else text = this.doc.copy();
        event.clipboardData!.setData("text/plain", text);
        this.onCopy();
      });
    }
    document.addEventListener("paste", (event) => {
      const text = event.clipboardData?.getData("text/plain") ?? "";
      // Into a node being edited, only a list arrives as new nodes; prose stays text.
      if (this.doc.editing !== null && !isList(text)) return;
      event.preventDefault();
      this.change((doc) => doc.paste(parse(text)));
    });
  }
}

function nodeId(target: EventTarget | null): number | undefined {
  const el = (target as HTMLElement).closest<HTMLElement>(".node");
  return el ? Number(el.dataset.id) : undefined;
}
