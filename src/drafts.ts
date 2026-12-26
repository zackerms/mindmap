/*
 * Recovery drafts, one per browser tab, so that tabs holding different files do
 * not overwrite each other. A draft left by a closed tab is taken over by a
 * later one.
 */

import { transaction } from "./idb";

export interface Draft {
  id: string;
  name: string;
  text: string;
  saved: string;
  /** The modification time of the file when it was last read or written. */
  modified: number;
  /** Whether a file handle is kept for this draft. */
  linked: boolean;
  /** When the draft was written. */
  at: number;
}

const PREFIX = "mindmap.draft";

const keyOf = (id: string) => `${PREFIX}:${id}`;
const handleKey = (id: string) => `handle:${id}`;
// randomUUID and locks are missing where the page is not served securely.
const newId = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);

/** Marks a draft as belonging to this tab until it closes. False if another tab has it. */
function claim(id: string): Promise<boolean> {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(keyOf(id), { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        // Never settling keeps the lock for the life of the page.
        if (lock) return new Promise(() => {});
      })
      .catch(reject);
  });
}

async function openTabs(): Promise<Set<string>> {
  const { held = [] } = (await navigator.locks?.query()) ?? {};
  return new Set(held.map((lock) => lock.name!));
}

/**
 * What a new tab does with the drafts of closed tabs. Unsaved work is always
 * brought back. A saved one is only brought back when no other tab is open, and
 * the rest of the saved ones are of no further use.
 */
export function sortOrphans(orphans: Draft[], alone: boolean) {
  const unsaved = (draft: Draft) => draft.text !== draft.saved;
  const newest = [...orphans].sort((a, b) => b.at - a.at);
  const adopted = newest.find(unsaved) ?? (alone ? newest[0] : undefined);
  const obsolete = newest.filter((draft) => draft !== adopted && !unsaved(draft));
  return { adopted, obsolete };
}

function parse(stored: string | null): Draft | undefined {
  return stored ? (JSON.parse(stored) as Draft) : undefined;
}

function storedDrafts(): Draft[] {
  return Object.keys(localStorage)
    .filter((key) => key === PREFIX || key.startsWith(`${PREFIX}:`))
    .map((key) => {
      const draft = parse(localStorage.getItem(key))!;
      // Earlier versions kept a single draft without an id.
      return { ...draft, id: draft.id ?? "", at: draft.at ?? 0 };
    });
}

async function remove(id: string) {
  localStorage.removeItem(id ? keyOf(id) : PREFIX);
  await keepHandle(id, undefined);
}

export async function keepHandle(id: string, handle: FileSystemFileHandle | undefined) {
  const key = handleKey(id);
  await (handle
    ? transaction("readwrite", (store) => store.put(handle, key))
    : transaction("readwrite", (store) => store.delete(key)));
}

function keptHandle(id: string): Promise<FileSystemFileHandle | undefined> {
  return transaction("readonly", (store) => store.get(handleKey(id))).catch(() => undefined);
}

/** Settles which draft this tab owns, and returns what it should start with. */
export async function takeDraft(): Promise<{ id: string; draft?: Draft; handle?: FileSystemFileHandle }> {
  const own = parse(sessionStorage.getItem(PREFIX));
  let draft = own;
  let id = own?.id;

  if (!own) {
    const open = await openTabs();
    const orphans = storedDrafts().filter((other) => !open.has(keyOf(other.id)));
    const alone = ![...open].some((name) => name.startsWith(`${PREFIX}:`));
    const { adopted, obsolete } = sortOrphans(orphans, alone);
    draft = adopted;
    id = adopted?.id;
    for (const other of obsolete) remove(other.id).catch((error) => console.warn(error));
  }

  const handle = draft?.linked ? await keptHandle(draft.id ?? "") : undefined;

  // A duplicated tab starts with the id of the original, which still holds it.
  if (!id || !(await claim(id))) {
    id = newId();
    await claim(id);
    // The draft of an earlier version moves to its new key.
    if (draft && !draft.id) localStorage.removeItem(PREFIX);
  }
  if (handle && id !== draft!.id) keepHandle(id, handle).catch((error) => console.warn(error));

  return { id, draft, handle: handle?.name === draft?.name ? handle : undefined };
}

export function writeDraft(draft: Draft) {
  const stored = JSON.stringify(draft);
  try {
    sessionStorage.setItem(PREFIX, stored);
    localStorage.setItem(keyOf(draft.id), stored);
  } catch {
    // Storage can be full or blocked; editing must keep working.
  }
}
