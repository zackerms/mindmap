import { createNode, type MindNode } from "./tree";

const BULLET = /^([ \t]*)[-*+](?:[ \t]+(.*))?$/;
// A continuation line that looks like a bullet is escaped with a backslash.
const NEEDS_ESCAPE = /^(?=\\*[-*+](?:[ \t]|$))/;
const ESCAPED = /^\\(?=\\*[-*+](?:[ \t]|$))/;
// "- - -" and "* * *" are horizontal rules, not list items.
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^ {0,3}(```|~~~)/;

/** Reads every non-blank line as a node, for text that is pasted in. */
export function parse(markdown: string): MindNode[] {
  const nodes: MindNode[] = [];
  const list = new ListBuilder(nodes);
  for (const line of toLines(markdown)) {
    if (line.trim() === "") list.blank();
    else list.add(line, BULLET.exec(line));
  }
  return nodes;
}

/** Everything in a file that is not a list, to be written back as it was. */
export interface Frame {
  /** The text before, between and after the lists: one more than there are lists. */
  texts: string[];
  eol: "\n" | "\r\n";
}

export const PLAIN: Frame = { texts: ["", ""], eol: "\n" };

export interface ParsedFile {
  nodes: MindNode[];
  frame: Frame;
  /** False when saving would change how the file is structured. */
  lossless: boolean;
}

/** Reads the lists of a Markdown file and keeps the rest of it aside. */
export function parseFile(markdown: string): ParsedFile {
  const nodes: MindNode[] = [];
  const texts: string[] = [];
  let text = "";
  let blanks = "";
  let fence: string | null = null;
  let list: ListBuilder | null = null;
  let lossless = true;

  for (const [index, line] of toLines(markdown).entries()) {
    if (fence) {
      text += `${line}\n`;
      if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    if (line.trim() === "") {
      blanks += `${line}\n`;
      list?.blank();
      continue;
    }

    const indent = indentOf(line);
    // Four spaces outside a list make a code block.
    const bullet = RULE.test(line) || (!list && indent >= 4) ? null : BULLET.exec(line);
    if (bullet) {
      // A blank line before an unindented bullet separates two lists.
      if (!list || (blanks && indent === 0)) {
        if (indent > 0) lossless = false;
        texts.push(text + blanks);
        text = "";
        list = new ListBuilder(nodes, texts.length - 1);
      }
      blanks = "";
      list.add(line, bullet);
    } else if (list?.continues(indent)) {
      list.add(line, null);
    } else {
      // Indented text under a list item belongs to it, but a node cannot hold it.
      if (list && indent > 0) lossless = false;
      list = null;
      text += `${blanks}${line}\n`;
      blanks = "";
      const opening = index === 0 && line === "---" ? "---" : FENCE.exec(line)?.[1];
      if (opening) fence = opening;
    }
  }

  text += blanks;
  if (texts.length === 0) {
    // No list yet: the first one will go after the existing text.
    texts.push(text && !text.endsWith("\n\n") ? `${text}\n` : text);
    text = "";
  }
  texts.push(text);
  const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
  return { nodes, frame: { texts, eol }, lossless };
}

/** Puts the lists back between the text of their file. */
export function compose(nodes: MindNode[], { texts, eol }: Frame): string {
  const last = texts.length - 2;
  let result = "";
  for (const [list, text] of texts.slice(0, -1).entries()) {
    const body = serialize(nodes.filter((node) => Math.min(node.list ?? 0, last) === list));
    // Blank lines that only set lists apart go when there is nothing to separate.
    const separator = list > 0 && !text.trim();
    result += separator && (!body || !result) ? body : text + body;
  }
  result += texts[texts.length - 1];
  return eol === "\n" ? result : result.replaceAll("\n", eol);
}

/** Turns bullet lines and their continuations into a tree. */
class ListBuilder {
  private stack: { indent: number; node: MindNode }[] = [];
  /** The bullet that an indented line right below would continue. */
  private open: { indent: number; node: MindNode } | null = null;

  constructor(
    private nodes: MindNode[],
    private list?: number,
  ) {}

  blank() {
    this.open = null;
  }

  /** Whether a line indented this far is written back exactly as it is. */
  continues(indent: number): boolean {
    return this.open !== null && indent === this.open.indent + 2;
  }

  add(line: string, bullet: RegExpExecArray | null) {
    const indent = indentOf(line);
    if (!bullet && this.open && indent > this.open.indent) {
      this.open.node.text += `\n${line.trim().replace(ESCAPED, "")}`;
      return;
    }
    const node = createNode((bullet ? (bullet[2] ?? "") : line).trim());
    const { stack } = this;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1]?.node;
    if (!parent) node.list = this.list;
    (parent?.children ?? this.nodes).push(node);
    stack.push({ indent, node });
    this.open = bullet ? { indent, node } : null;
  }
}

function toLines(markdown: string): string[] {
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function indentOf(line: string): number {
  return width(/^[ \t]*/.exec(line)![0]);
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
