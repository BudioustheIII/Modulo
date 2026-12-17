![The Modulo editor with a page open on the canvas](docs/example.png)

> [!WARNING]
> The only official places to get modulo are this repository and [the website](https://budioustheiii.github.io/Modulo/).

> [!NOTE]
> Feel free to contribute! Any help would be greatly appreciated.

# Modulo

A visual website builder for Windows. Lay out pages on a canvas, connect what they do in a node graph, and export plain HTML, CSS and JavaScript you can host anywhere.

**[Website](https://budioustheiii.github.io/Modulo/)** | **[Download for Windows](https://github.com/BudioustheIII/Modulo/releases/latest)**

## What it does

- **Canvas.** Drag elements anywhere on the page. Hold `J` while dragging to lock one to an edge, a corner or the centre, so it keeps its place at every screen width.
- **Breakpoints.** Switch between desktop, tablet and mobile, and override styles for each.
- **Nodes.** Wire colours, text, layout, styles and interactions together in a graph.
- **Clean export.** You get `index.html`, one stylesheet and your assets. A small script is added only if the page has interactions. Nothing depends on Modulo.
- **Local files.** Each project is a single `.modulo` file on your computer, with autosave and crash recovery. There is no account.

## Shortcuts

| Action | Keys |
| --- | --- |
| Canvas | `Ctrl` `1` |
| Node graph | `Ctrl` `2` |
| Add a node | `Shift` `A` |
| Lock while dragging | `J` |
| Preview | `Ctrl` `P` |
| Export | `Ctrl` `E` |

## Build from source

You need [Node.js](https://nodejs.org) 22.12 or newer, [Rust](https://rustup.rs), and the [Tauri prerequisites for Windows](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev     # run the app
npm run tauri build   # build the installers
```

Installers are written to `src-tauri/target/release/bundle`.

## Code layout

| Path | Contents |
| --- | --- |
| `src/core` | Project model, node graph engine and code generation, with no React |
| `src/store` | Editor state, undo history, saving and recovery |
| `src/canvas`, `src/nodes`, `src/panels`, `src/shell` | The interface |
| `src-tauri` | The Windows app: files, recent projects, recovery and export |

The website's code is on the [`website`](https://github.com/BudioustheIII/Modulo/tree/website) branch.
