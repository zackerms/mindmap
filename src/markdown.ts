import { createNode, type MindNode } from "./tree";

const BULLET = /^([ \t]*)[-*+](?:[ \t]+(.*))?$/;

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

  for (const line of markdown.replace(/^﻿/, "").split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const bullet = BULLET.exec(line);
    if (!bullet) lossless = false;

    const indent = width(bullet ? bullet[1] : /^[ \t]*/.exec(line)![0]);
    const node = createNode((bullet ? (bullet[2] ?? "") : line).trim());
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    (stack[stack.length - 1]?.node.children ?? nodes).push(node);
    stack.push({ indent, node });
  }

  return { nodes, lossless };
}

export function serialize(nodes: MindNode[], depth = 0): string {
  return nodes
    .map((node) => {
      const text = node.text.trim();
      const line = `${"  ".repeat(depth)}-${text ? ` ${text}` : ""}\n`;
      return line + serialize(node.children, depth + 1);
    })
    .join("");
}

function width(whitespace: string): number {
  let columns = 0;
  for (const char of whitespace) columns += char === "\t" ? 4 - (columns % 4) : 1;
  return columns;
}
