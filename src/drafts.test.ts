import { describe, expect, it } from "vitest";
import { sortOrphans, type Draft } from "./drafts";

const draft = (id: string, at: number, unsaved = false): Draft => ({
  id,
  at,
  name: `${id}.md`,
  text: unsaved ? "- changed\n" : "-\n",
  saved: "-\n",
  modified: 0,
  linked: false,
});

describe("sortOrphans", () => {
  const older = draft("older", 1);
  const newer = draft("newer", 2);
  const unsaved = draft("unsaved", 0, true);

  it("restores the latest draft when no other tab is open", () => {
    expect(sortOrphans([older, newer], true)).toEqual({ adopted: newer, obsolete: [older] });
  });

  it("starts blank beside another tab", () => {
    expect(sortOrphans([older], false)).toEqual({ adopted: undefined, obsolete: [older] });
  });

  it("brings unsaved work back first", () => {
    expect(sortOrphans([newer, unsaved], false)).toEqual({ adopted: unsaved, obsolete: [newer] });
  });

  it("keeps the other unsaved drafts for later tabs", () => {
    const another = draft("another", 3, true);
    expect(sortOrphans([unsaved, another], true)).toEqual({ adopted: another, obsolete: [] });
  });
});
