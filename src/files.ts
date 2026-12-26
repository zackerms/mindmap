import { keepHandle, takeDraft, writeDraft } from "./drafts";
import type { Editor } from "./editor";
import type { Messages } from "./i18n";
import { compose, parse, parseFile, PLAIN } from "./model/markdown";
import { createDoc } from "./model/tree";
import { forget, listRecent, listRecentExcept, remember } from "./recent";

/*
 * Local files. Browsers with the File System Access API write back to the
 * opened file; others fall back to a file input and a download.
 */

declare global {
  interface Window {
    showOpenFilePicker?(options?: object): Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?(options?: object): Promise<FileSystemFileHandle>;
  }

  interface FileSystemHandle {
    queryPermission?(access: { mode: "readwrite" }): Promise<PermissionState>;
    requestPermission?(access: { mode: "readwrite" }): Promise<PermissionState>;
  }
}

const TYPES = [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown", ".txt"] } }];

interface Picked {
  file: File;
  handle?: FileSystemFileHandle;
}

const cancelled = (error: unknown) => {
  if (error instanceof DOMException && error.name === "AbortError") return undefined;
  throw error;
};

async function pickOpen(): Promise<Picked | undefined> {
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({ types: TYPES });
      return { handle, file: await handle.getFile() };
    } catch (error) {
      return cancelled(error);
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.markdown,.txt";
    input.onchange = () => resolve(input.files?.[0] && { file: input.files[0] });
    input.oncancel = () => resolve(undefined);
    input.click();
  });
}

async function pickSave(suggestedName: string): Promise<FileSystemFileHandle | undefined> {
  try {
    return await window.showSaveFilePicker!({ suggestedName, types: TYPES });
  } catch (error) {
    return cancelled(error);
  }
}

const ACCESS = { mode: "readwrite" } as const;

async function hasAccess(handle: FileSystemFileHandle) {
  const state = await handle.queryPermission?.(ACCESS);
  return !state || state === "granted";
}

/**
 * A handle from an earlier page load needs the user's permission again. Asking
 * to write as well spares a second prompt when saving.
 */
async function askAccess(handle: FileSystemFileHandle) {
  return (await hasAccess(handle)) || (await handle.requestPermission!(ACCESS)) === "granted";
}

async function write(handle: FileSystemFileHandle, text: string) {
  const stream = await handle.createWritable();
  await stream.write(text);
  await stream.close();
}

function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const BLANK = "-\n";

/**
 * The map and surroundings in a file's text. A layout that could not be written
 * back is read line by line instead, to be saved elsewhere.
 */
function read(text: string) {
  const { nodes, frame, lossless } = parseFile(text);
  return lossless
    ? { root: createDoc(nodes), frame, lossless }
    : { root: createDoc(parse(text)), frame: PLAIN, lossless };
}

/** Ties the document in the editor to a local file and a recovery draft. */
export class Session {
  name = "untitled.md";
  /** Names this tab's draft; unset until it is restored. */
  private id?: string;
  private handle?: FileSystemFileHandle;
  private modified = 0;
  private saved = BLANK;
  private discardArmedUntil = 0;

  constructor(
    private editor: () => Editor,
    private t: Messages,
    private notify: (message: string) => void,
  ) {}

  private get text() {
    return this.editor().doc.toMarkdown();
  }

  get dirty() {
    return this.text !== this.saved;
  }

  /** The draft and the file handle survive reloads; write permission may not. */
  async restore() {
    const { id, draft, handle } = await takeDraft();
    this.id = id;
    this.handle = handle;
    if (draft) ({ name: this.name, saved: this.saved, modified: this.modified = 0 } = draft);
    const { root, frame } = read(draft?.text ?? "");
    this.editor().load(root, frame);
    await this.refresh();
  }

  keepDraft() {
    if (!this.id) return;
    const { id, name, text, saved, modified } = this;
    writeDraft({ id, name, text, saved, modified, linked: !!this.handle, at: Date.now() });
  }

  private link(handle: FileSystemFileHandle | undefined) {
    this.handle = handle;
    // Without it the next page load only has to ask where to save.
    if (this.id) keepHandle(this.id, handle).catch((error) => console.warn(error));
  }

  /** Unsaved work is dropped only when the same action is repeated. */
  private mayDiscard() {
    if (!this.dirty || Date.now() < this.discardArmedUntil) return true;
    this.discardArmedUntil = Date.now() + 4000;
    this.notify(this.t.confirmDiscard);
    return false;
  }

  blank() {
    if (!this.mayDiscard()) return;
    this.link(undefined);
    this.name = "untitled.md";
    this.saved = BLANK;
    this.editor().load(createDoc());
  }

  async open() {
    this.editor().finishEdit();
    if (!this.mayDiscard()) return;
    const picked = await pickOpen();
    if (picked) await this.show(picked);
  }

  /** Files opened or saved before, other than the current one. */
  recentFiles() {
    return this.handle ? listRecentExcept(this.handle) : listRecent();
  }

  /** Unsaved work is dropped, so the caller has to have asked first. */
  async openRecent(handle: FileSystemFileHandle) {
    this.editor().finishEdit();
    if (!(await askAccess(handle))) return;
    let file: File;
    try {
      file = await handle.getFile();
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotFoundError") throw error;
      await forget(handle);
      return this.notify(this.t.notFound);
    }
    await this.show({ file, handle });
  }

  private async show({ file, handle }: Picked) {
    const { root, frame, lossless } = read(await file.text());
    this.name = file.name;
    this.link(handle);
    this.modified = file.lastModified;
    if (handle) this.remember(handle);
    this.saved = compose(root.children, frame);
    if (!lossless) this.detach();
    this.editor().load(root, frame);
  }

  private remember(handle: FileSystemFileHandle) {
    // The list is a convenience; failing to update it must not fail the file.
    remember(handle).catch((error) => console.warn(error));
  }

  /** Stops writing to a file whose other content saving would destroy. */
  private detach() {
    this.link(undefined);
    this.name = this.name.replace(/(\.\w+)?$/, ".mindmap.md");
    this.notify(this.t.notOnlyList);
  }

  async save() {
    const text = this.text;
    if (this.handle) {
      if (!(await askAccess(this.handle))) return;
      const { lastModified } = await this.handle.getFile();
      if (lastModified !== this.modified) {
        this.modified = lastModified;
        this.keepDraft();
        return this.notify(this.t.confirmOverwrite);
      }
    } else if (window.showSaveFilePicker) {
      const picked = await pickSave(this.name);
      if (!picked) return;
      this.link(picked);
      this.name = picked.name;
    }

    if (this.handle) {
      await write(this.handle, text);
      this.modified = (await this.handle.getFile()).lastModified;
    } else {
      download(this.name, text);
    }
    this.saved = text;
    if (this.handle) this.remember(this.handle);
    this.keepDraft();
    this.notify(this.t.saved);
  }

  /** Picks up edits made by other programs while this window was away. */
  async refresh() {
    if (!this.handle || !(await hasAccess(this.handle))) return;
    const file = await this.handle.getFile();
    if (file.lastModified === this.modified) return;
    if (this.dirty) return this.notify(this.t.changedOnDisk);

    const { root, frame, lossless } = read(await file.text());
    this.modified = file.lastModified;
    const text = compose(root.children, frame);
    if (text === this.saved) return this.keepDraft();
    this.saved = text;
    if (!lossless) this.detach();
    else this.notify(this.t.reloaded);
    this.editor().replace(root, frame);
  }
}
