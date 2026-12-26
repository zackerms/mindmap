/*
 * The files worked on before, newest first. Only handles are kept, not contents.
 * They live in IndexedDB because localStorage cannot hold a file handle.
 */

import { transaction } from "./idb";

export interface RecentFile {
  handle: FileSystemFileHandle;
  openedAt: number;
}

const KEY = "files";
const LIMIT = 10;

export async function listRecent(): Promise<RecentFile[]> {
  return (await transaction("readonly", (store) => store.get(KEY))) ?? [];
}

/** The list without one file. Two handles can point at the same file. */
export async function listRecentExcept(handle: FileSystemFileHandle): Promise<RecentFile[]> {
  const files = await listRecent();
  const same = await Promise.all(files.map((file) => file.handle.isSameEntry(handle)));
  return files.filter((_, index) => !same[index]);
}

async function store(files: RecentFile[]) {
  await transaction("readwrite", (target) => target.put(files.slice(0, LIMIT), KEY));
}

export async function remember(handle: FileSystemFileHandle) {
  await store([{ handle, openedAt: Date.now() }, ...(await listRecentExcept(handle))]);
}

export async function forget(handle: FileSystemFileHandle) {
  await store(await listRecentExcept(handle));
}
