import type { Direction, MindDocument } from "./model/document";
import { isList, parse } from "./model/markdown";
import type { MindNode } from "./model/tree";
import type { View } from "./view/view";

const ARROWS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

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

  load(root: MindNode) {
    this.doc.load(root);
    this.render();
    this.view.center();
    // A blank document is ready to type into.
    if (this.doc.isBlank) this.change((doc) => doc.startEdit(doc.selected));
  }

  replace(root: MindNode) {
    this.change((doc) => doc.replace(root));
  }

  finishEdit() {
    if (this.doc.editing !== null) this.change((doc) => doc.finishEdit());
  }

  private change(action: (doc: MindDocument) => void) {
    action(this.doc);
    this.render();
  }

  private render() {
    const { root, selected, editing } = this.doc;
    if (this.focused !== null && this.focused !== editing) {
      this.view.element(this.focused)?.blur();
    }

    this.view.render(root, selected, editing);
    this.view.reveal(selected);
    // A blank node is discarded when left, so there is nothing to add to yet.
    if (this.pointing && this.doc.node(selected).text.trim()) this.view.showActions(selected);
    else this.view.hideActions();

    if (editing !== null) this.focus(editing, editing !== this.focused);
    this.focused = editing;
    this.onChange();
  }

  private focus(id: number, caretToEnd: boolean) {
    const el = this.view.element(id)!;
    el.focus({ preventScroll: true });
    if (!caretToEnd) return;
    const selection = window.getSelection()!;
    selection.selectAllChildren(el);
    selection.collapseToEnd();
  }

  private caretOnEdgeLine(key: "ArrowUp" | "ArrowDown"): boolean {
    const el = this.view.element(this.doc.editing!)!;
    const caret = window.getSelection()!.getRangeAt(0);
    const head = document.createRange();
    head.selectNodeContents(el);
    head.setEnd(caret.startContainer, caret.startOffset);
    const before = head.toString();
    // A trailing newline is the browser's placeholder for the caret.
    const after = el.textContent!.slice(before.length).replace(/\n$/, "");
    return !(key === "ArrowUp" ? before : after).includes("\n");
  }

  private keydown(event: KeyboardEvent) {
    // Keys pressed during IME composition belong to the input method.
    if (event.isComposing || event.keyCode === 229) return;
    // Focused toolbar buttons keep their native keys.
    if ((event.target as HTMLElement).closest("button")) return;

    const { key, shiftKey, altKey } = event;
    const editing = this.doc.editingNode;
    // Typing keeps the add buttons; moving around by keyboard puts them away.
    if (!editing || ["Enter", "Tab", "Escape", "ArrowUp", "ArrowDown"].includes(key)) {
      this.pointing = false;
      this.view.hideActions();
    }
    const handle = (action: (doc: MindDocument) => void) => {
      event.preventDefault();
      this.change(action);
    };

    if (event.metaKey || event.ctrlKey) {
      if (key.toLowerCase() !== "z") return;
      // Let the browser undo typing; fall back to document undo after that.
      if (this.doc.hasTyped) return;
      return handle((doc) => (shiftKey ? doc.redo() : doc.undo()));
    }

    if (altKey) {
      if (key !== "ArrowUp" && key !== "ArrowDown") return;
      return handle((doc) => doc.move(key === "ArrowUp" ? -1 : 1));
    }

    if (key === "Enter" && shiftKey) {
      // The browser inserts the line break itself. From a mere selection, start
      // editing first so that its default action lands in the node.
      if (!editing) this.change((doc) => doc.startEdit(doc.selected));
      return;
    }

    if (key === "Tab") {
      return handle((doc) => {
        if (shiftKey) doc.outdent();
        else if (editing && !editing.text.trim()) doc.indent();
        else doc.addChild();
      });
    }

    if (key === "Enter") {
      return handle((doc) => {
        if (editing && !editing.text.trim()) doc.finishEdit();
        else doc.addSibling();
      });
    }

    if (key === "ArrowUp" || key === "ArrowDown") {
      // Inside multi-line text the arrows move the caret until it reaches the edge.
      if (editing && !this.caretOnEdgeLine(key)) return;
      return handle((doc) => doc.navigate(ARROWS[key]));
    }

    if (editing) {
      const emptyLeaf = !editing.text && editing.children.length === 0;
      if (key === "Escape" || (key === "Backspace" && emptyLeaf)) {
        return handle((doc) => doc.finishEdit());
      }
      return;
    }

    if (key === " " || key === "F2") return handle((doc) => doc.startEdit(doc.selected));
    if (key === "Backspace" || key === "Delete") return handle((doc) => doc.delete());
    if (key === "ArrowLeft" || key === "ArrowRight") {
      return handle((doc) => doc.navigate(ARROWS[key]));
    }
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
    const addButton = (target: EventTarget | null) =>
      (target as HTMLElement).closest<HTMLElement>("[data-add]")?.dataset.add;

    canvas.addEventListener("pointerdown", (event) => {
      // Keeps focus on the node; the click that follows does the adding.
      if (addButton(event.target)) return event.preventDefault();
      const id = nodeId(event.target);
      this.pointing = id !== undefined;
      if (id !== undefined && id === this.doc.editing) return this.render();
      event.preventDefault();
      this.change((doc) => (id === undefined ? doc.finishEdit() : doc.select(id)));
    });

    canvas.addEventListener("click", (event) => {
      const kind = addButton(event.target);
      if (kind) this.change((doc) => (kind === "child" ? doc.addChild() : doc.addSibling()));
    });

    canvas.addEventListener("dblclick", (event) => {
      const id = nodeId(event.target);
      if (id !== undefined && id !== this.doc.editing) this.change((doc) => doc.startEdit(id));
    });
  }

  private listenToClipboard() {
    // While text is being edited the browser's own clipboard behaviour applies.
    for (const type of ["copy", "cut"] as const) {
      document.addEventListener(type, (event) => {
        if (this.doc.editing !== null) return;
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
      this.change((doc) => doc.paste(parse(text).nodes));
    });
  }
}

function nodeId(target: EventTarget | null): number | undefined {
  const el = (target as HTMLElement).closest<HTMLElement>(".node");
  return el ? Number(el.dataset.id) : undefined;
}
