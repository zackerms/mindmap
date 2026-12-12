import { describe, expect, it } from "vitest";
import { layout } from "./layout";
import { parse } from "../model/markdown";
import { createDoc } from "../model/tree";

describe("layout", () => {
  it("centres a parent on its children and stacks separate trees", () => {
    const root = createDoc(parse("- a\n  - b\n  - c\n- d\n").nodes);
    const [a, d] = root.children;
    const [b, c] = a.children;
    const boxes = layout(root, () => ({ width: 100, height: 20 }));
    const centre = (id: number) => boxes.get(id)!.y + boxes.get(id)!.height / 2;

    expect(centre(a.id)).toBe((centre(b.id) + centre(c.id)) / 2);
    expect(boxes.get(b.id)!.x).toBeGreaterThan(100);
    expect(boxes.get(d.id)!.y).toBeGreaterThan(boxes.get(c.id)!.y + 20);
  });

  it("starts every depth at one x, past the widest node before it", () => {
    const root = createDoc(parse("- a\n  - wide\n    - b\n  - c\n    - d\n").nodes);
    const [wide, c] = root.children[0].children;
    const boxes = layout(root, (node) => ({ width: node.text.length * 100, height: 20 }));
    const x = (id: number) => boxes.get(id)!.x;

    expect(x(c.id)).toBe(x(wide.id));
    expect(x(c.children[0].id)).toBe(x(wide.children[0].id));
    expect(x(c.children[0].id)).toBeGreaterThan(x(wide.id) + 400);
  });
});
