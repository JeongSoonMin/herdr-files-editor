# herdr-files-editor

An editable **Files** panel for [Herdr](https://herdr.dev): a file browser for the focused pane's folder with syntax-highlighted in-place editing, image previews, git status marks and a right-click menu that creates, renames, duplicates and trashes files — on this machine and on remote machines Herdr is connected to.

![files-editor intro card](preview.png)

*The image above is the intro card — headline, feature pills and a live screenshot — and the preview the Herdr gallery shows.*

## Quick Install (via Herdr Agent)

Ask your agent inside Herdr:

> Read `~/.config/herdr-app/AGENTS.md`, then install this mod: copy `mods/files-editor/` from `https://github.com/JeongSoonMin/herdr-files-editor` into `~/.config/herdr-app/mods/`, mount it as a panel block in your layout, and verify with `herdr-app check`.

## Manual Installation

1. Copy `mods/files-editor/` → `~/.config/herdr-app/mods/files-editor/`
2. The mod is `place: "none"` — it only appears where a layout mounts it. A typical home is the side panel beside the terminal panes (like the Jesomi cozy/diary packs use):

   ```json
   {
     "id": "files",
     "type": "block",
     "content": { "mod": "files-editor", "props": { "bare": true } },
     "size": { "px": 368 },
     "min": 260,
     "max": 560
   }
   ```

   `bare: true` drops the mod's own border, rounded corners and background so your layout's surface shows through (32 px header, no divider line). Without the prop the mod draws its own rounded container with a 42 px header and a divider, so it can sit anywhere as a self-contained card.
3. Optional — bind **Save** to a key by merging into `~/.config/herdr-app/keys.json` (a `layout:<name>` section of your active layout, or `global`):

   ```json
   "layout:my-layout": { "cmd-s": "files-editor.save" }
   ```

   The header **Save** button works without any binding.
4. Verify: `herdr-app check ~/.config/herdr-app/mods/files-editor`

The layout reloads as soon as the file is saved.

## Features

- **Tree of the focused pane's folder.** Folders fold/unfold lazily (contents load on expand), rows are 28 px with a chevron, a folder/file icon and the name; `.git` is hidden. Per-context memory: when you switch space/tab/pane, the open folders and the open file are stashed and restored when you come back.
- **Git status marks.** `git status --porcelain` over the repo root tints rows: `A` (added/untracked) green, `M` amber, `D`/`U` red. Outside a repository (or without `git` on `PATH`) the tree simply has no marks.
- **Live without a daemon.** `watchFolder` on the root plus a 10 s poll, and a catch-up refresh when the Herdr window regains focus. A `files-editor.refresh` command forces an immediate reload.
- **Editable text previews.** Click a file to open it in a syntax-highlighted editor (language from the extension; `toml`→yaml, `tsx`/`jsx`→js, …). Edits show a dot plus a highlighted **Save** button (⌘S when bound). Saves are conflict-safe: `writeTextFile` refuses when the file changed on disk since you opened it, and the panel says so instead of clobbering. Files over 512 KiB — and files on remote machines, whose saving would write on this computer — open read-only; binary files show `Binary file · no text preview`. A `←` button returns to the tree.
- **Image previews.** `png jpg jpeg gif svg webp bmp ico tiff` open contain-fitted (never upscaled) with a `W×H · size` caption. Dimensions come from the file header (PNG/JPEG/GIF/BMP parsed in `compat.js`, SVG from its viewBox) or from `sips` on macOS for the rest; each preview is cached under `data/files-editor/imgcache` keyed by path+mtime+size and pruned to the 100 newest by mtime. Images over 100 MB, remote files and WSL files explain why they are not previewed.
- **Right-click menu** on rows or the empty tree (keyboard: ↑/↓, Enter, Esc): Open (show in the pane), Open in Default App, Reveal in Finder / Explorer, Copy Relative Path, Copy Absolute Path, Copy Name, Copy Contents, New File…, New Folder…, Rename…, Duplicate (`name copy.ext`, `name copy 2.ext`), Move to Trash…, Refresh.
- **Real Trash, not delete.** Trashing moves to `~/.Trash` (macOS), `~/.local/share/Trash/files` + a `.trashinfo` (Linux, so file managers can put it back) or the Recycle Bin (Windows, via a non-interactive PowerShell call that never pops a dialog). Dialogs confirm first and show the real error inline when something fails.
- **Remote machines.** The panel follows the focused pane's machine: folders, previews and file actions run there through Herdr's `exec`/`readTextFile` with the machine target. Editing stays on this computer — remote files open read-only — and image previews are local-only; both say so.
- **Cross-platform.** POSIX uses `sh`; native Windows (no WSL) switches to the runtime `fs` surface plus one PowerShell call per operation, with paths escaped as single-quoted literals so spaces, parentheses and apostrophes survive. WSL (`settings().wsl`) keeps the `sh` paths because Herdr runs exec inside the distro.

## Requirements & Notes

- **`git` on `PATH`** for status marks (optional — everything else works without it).
- **`sh`** on macOS/Linux (always present) or **PowerShell** on native Windows (always present). No other external tools.
- **`sips`** (macOS) is used only for image formats without a header parser (`webp`, `ico`, `tiff`); elsewhere those show `Cannot preview … images on this system`.
- Context-menu icons come from Herdr's shipped `workspace-chrome` mod, which ships with Herdr itself.
- **Caps:** 500 entries per folder and 5,000 rows total (the panel says when the list is limited), 1 MiB read cap (`readTextFile`), 512 KiB edit cap, 100 cached image copies.
- **Reads and writes stay where you point them.** The mod never touches a file until you save or use a menu action, and trashing is reversible by design.
- `checking()` is guarded, so `herdr-app check` loads the mod without starting timers, watchers or caches.

## Development

`mods/files-editor/compat.js` is pure logic (Windows path literals, image-header dimension parsing) with no Herdr or fs imports, so it is unit-testable with plain Node:

```sh
npm test        # or: node --test tests/
```

`main.js` holds the gpui-kit View (tree, editor, image pane, popup menu and dialogs). After any edit, run `herdr-app check mods/files-editor` — saving a broken file keeps the previous version running but flags it in `herdr-app status`.

## License

Licensed under the [MIT License](LICENSE).