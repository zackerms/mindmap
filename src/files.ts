/*
 * Local file access. Browsers with the File System Access API write back to
 * the opened file; others fall back to a file input and a download.
 */

declare global {
  interface Window {
    showOpenFilePicker?(options?: object): Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?(options?: object): Promise<FileSystemFileHandle>;
  }
}

const TYPES = [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown", ".txt"] } }];

export interface Picked {
  file: File;
  handle?: FileSystemFileHandle;
}

const cancelled = (error: unknown) => {
  if (error instanceof DOMException && error.name === "AbortError") return undefined;
  throw error;
};

export async function pickOpen(): Promise<Picked | undefined> {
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

export async function pickSave(suggestedName: string): Promise<FileSystemFileHandle | undefined> {
  try {
    return await window.showSaveFilePicker!({ suggestedName, types: TYPES });
  } catch (error) {
    return cancelled(error);
  }
}

export async function write(handle: FileSystemFileHandle, text: string) {
  const stream = await handle.createWritable();
  await stream.write(text);
  await stream.close();
}

export function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}
