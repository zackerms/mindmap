import { createNode, type MindNode } from "./tree";

const BULLET = /^([ \t]*)[-*+](?:[ \t]+(.*))?$/;
// A continuation line that looks like a bullet is escaped with a backslash.
const NEEDS_ESCAPE = /^(?=\\*[-*+](?:[ \t]|$))/;
const ESCAPED = /^\\(?=\\*[-*+](?:[ \t]|$))/;

export interface Parsed {
  nodes: MindNode[];
  /**
   * False when the text holds more than a bullet list. Such lines still become
   * nodes, but writing the result back would change the original file.
   */
  lossless: boolean;
}

export function parse(markdown: string): Parsed {
  const nodes: MindNode[] = [];
  const stack: { indent: number; node: MindNode }[] = [];
  let lossless = true;
  // The bullet that an indented line right below would continue.
  let open: { indent: number; node: MindNode } | null = null;

  for (const line of markdown.replace(/^﻿/, "").split(/\r?\n/)) {
    if (line.trim() === "") {
      open = null;
      continue;
    }
    const bullet = BULLET.exec(line);
    const indent = width(bullet ? bullet[1] : /^[ \t]*/.exec(line)![0]);
    if (!bullet && open && indent > open.indent) {
      // Saving writes exactly two spaces, so other depths would not survive.
      if (indent !== open.indent + 2) lossless = false;
      open.node.text += `\n${line.trim().replace(ESCAPED, "")}`;
      continue;
    }
    if (!bullet) lossless = false;

    const node = createNode((bullet ? (bullet[2] ?? "") : line).trim());
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    (stack[stack.length - 1]?.node.children ?? nodes).push(node);
    stack.push({ indent, node });
    open = bullet ? { indent, node } : null;
  }

  return { nodes, lossless };
}

export function isList(text: string): boolean {
  return BULLET.test(text.trim().split(/\r?\n/)[0]);
}

/** Trims every line and drops blank ones, which would end a list item. */
export function tidy(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

export function serialize(nodes: MindNode[], depth = 0): string {
  const indent = "  ".repeat(depth);
  return nodes
    .map((node) => {
      const [first, ...rest] = tidy(node.text).split("\n");
      const continued = rest.map((line) => `${indent}  ${line.replace(NEEDS_ESCAPE, "\\")}\n`);
      const item = `${indent}-${first ? ` ${first}` : ""}\n${continued.join("")}`;
      return item + serialize(node.children, depth + 1);
    })
    .join("");
}

function width(whitespace: string): number {
  let columns = 0;
  for (const char of whitespace) columns += char === "\t" ? 4 - (columns % 4) : 1;
  return columns;
}
