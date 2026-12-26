const en = {
  placeholder: "Type something",
  newFile: "New",
  newMap: "New mind map",
  open: "Open",
  recent: "Recent",
  noRecent: "No other recent files",
  notFound: "That file was moved or deleted",
  discardAndOpen: "Discard unsaved changes and open",
  save: "Save",
  copy: "Copy Markdown",
  unsaved: "Unsaved changes",
  addChild: "Add child",
  addSibling: "Add sibling (Enter)",
  fold: "Hide children",
  unfold: "Show hidden nodes",
  copied: "Copied as Markdown",
  copyImage: "Copy PNG",
  copiedImage: "Copied as PNG",
  saved: "Saved",
  reloaded: "Reloaded changes from disk",
  confirmDiscard: "You have unsaved changes. Repeat to discard them.",
  confirmOverwrite: "The file changed on disk. Save again to overwrite it.",
  changedOnDisk: "The file changed on disk and you have unsaved changes.",
  notOnlyList: "Saving would break this file's layout, so it will not be overwritten. Saving creates a new file.",
  failed: "Could not access the file",
  hint: "Enter sibling · Shift+Enter new line · Tab child · Shift+Tab outdent · Space edit · Shift+drag select · ⌥↑↓ reorder · ⌘. fold · ⌘Z undo",
};

export type Messages = typeof en;

const ja: Messages = {
  placeholder: "入力する",
  newFile: "新規",
  newMap: "新しいマインドマップ",
  open: "開く",
  recent: "最近",
  noRecent: "ほかに最近使ったファイルはありません",
  notFound: "ファイルが移動または削除されています",
  discardAndOpen: "未保存の変更を破棄して開く",
  save: "保存",
  copy: "Markdown をコピー",
  unsaved: "未保存の変更があります",
  addChild: "子ノードを追加",
  addSibling: "同じ階層に追加 (Enter)",
  fold: "子ノードを隠す",
  unfold: "隠したノードを表示",
  copied: "Markdown をコピーしました",
  copyImage: "PNG をコピー",
  copiedImage: "PNG をコピーしました",
  saved: "保存しました",
  reloaded: "ファイルの変更を読み込みました",
  confirmDiscard: "未保存の変更があります。破棄するにはもう一度操作してください。",
  confirmOverwrite: "ファイルが外部で変更されています。上書きするにはもう一度保存してください。",
  changedOnDisk: "ファイルが外部で変更されましたが、未保存の変更があります。",
  notOnlyList: "このファイルは書き戻すと構造が崩れるため上書きしません。保存すると別ファイルになります。",
  failed: "ファイルにアクセスできませんでした",
  hint: "Enter 同じ階層 · Shift+Enter 改行 · Tab 子 · Shift+Tab 一つ上へ · Space 編集 · Shift+ドラッグ 範囲選択 · ⌥↑↓ 並べ替え · ⌘. 折りたたみ · ⌘Z 元に戻す",
};

const dictionaries = { en, ja };

export type Locale = keyof typeof dictionaries;

/** Picks the first of the preferred languages that has a dictionary. */
export function pickLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const code = language.split("-")[0].toLowerCase();
    if (code in dictionaries) return code as Locale;
  }
  return "en";
}

export function messages(locale: Locale): Messages {
  return dictionaries[locale];
}
