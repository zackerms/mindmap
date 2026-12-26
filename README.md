# mindmap

A minimal, keyboard-driven mind map editor. Your map is just a Markdown list:

```markdown
- Trip
  - Flights
  - Hotel
    - Near the station
```

No account, no server, no custom format. Open the file in any editor, paste it
into an AI chat, or let a coding agent work on it.

## Keys

Use `Ctrl` instead of `⌘` on Windows and Linux.

| Key                 | Action                                    |
| ------------------- | ----------------------------------------- |
| `Enter`             | New node on the same level                |
| `Shift` `Enter`     | New line inside a node                    |
| `Tab`               | Go to the first child, or create one      |
|                     | (on a blank node: indent it)              |
| `Shift` `Tab`       | Move up one level                         |
| `Space` / `F2`      | Edit the selected node                    |
| `Esc`               | Stop editing                              |
| Arrows              | Move the selection                        |
| `⌥` `↑` / `↓`       | Reorder                                   |
| `Backspace`         | Delete the selected node and its children |
| `⌘` `Z` / `⇧` `⌘` `Z` | Undo / redo                             |
| `⌘` `.`             | Hide or show children (not saved to file) |
| `⌘` `C` / `X`       | Copy or cut nodes as Markdown             |
| `⌘` `V`             | Paste as a new map (into a node if typing)|
| `⌘` `O` / `⌘` `S`   | Open / save                               |
| `⌘` `P`             | Recent files (Chrome and Edge)            |
| `⌘` `+` / `-` / `0` | Zoom in / out / reset                     |

Click or tap a node to get buttons for adding a child or, below the top level, a
sibling.
Right-click the canvas to start another map in the same file.
Hold `Shift` and drag to select a range. Right-click to copy the range, a branch
or everything as Markdown or PNG.
Drag a node onto another to make it a child of that one, or to its upper or lower
edge to put it before or after it.
Drag the background or scroll to pan. Pinch, or scroll while holding `⌘`, to zoom.

## Files

- Chrome and Edge save back to the file you opened. Other browsers download a copy.
- Chrome and Edge also list recent files. The browser stores references to them,
  not their contents, and may ask for permission again.
- If another program changes the open file, it is reloaded when you return to the
  window. With unsaved changes you are warned before anything is overwritten.
- Each browser tab holds its own file, named in the tab's title. A new tab starts
  blank, or with the unsaved work of a closed one.
- A file may hold several lists among headings, paragraphs and code. Each list
  becomes its own tree, and saving leaves all other text as it was.
- A layout that cannot be written back, such as a paragraph inside a list item,
  is opened but never overwritten.
- Extra lines of a node are written indented under its bullet. Blank lines inside
  a node are dropped.

The UI is available in English and Japanese and follows the browser language.

## Development

Requires Node.js 26; `.node-version` pins the version used for development.

```sh
npm install
npm run dev
npm test
npm run build   # static files in dist/
```

## Layout

- `src/model/` holds the map and its rules. It does not touch the DOM or import
  from anywhere else.
- `src/view/` draws the map and the controls around it.
- `src/keymap.ts` lists what each key does, as commands from `src/commands.ts`.
- `src/editor.ts` turns input into model changes and redraws the view.
- `src/files.ts` opens and saves files; `src/recent.ts` remembers them and
  `src/drafts.ts` keeps unsaved work.

## Deployment

The build is static, so any static host works. `wrangler.jsonc` is set up for
[Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/):

```sh
npm run build
npx wrangler deploy
```

## License

[MIT](LICENSE)
