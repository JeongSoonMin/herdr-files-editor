# Files Editor

An editable file browser for the folder of the focused pane: a lazy-folding tree with git status marks, syntax-highlighted in-place editing with conflict-safe saves, contain-fitted image previews, and a right-click menu (open, reveal, copy, create, rename, duplicate, trash) that runs on this machine or on a remote Herdr machine (remote files open read-only — saving writes on this computer only).

![files-editor Files panel](preview.png)

## What you see

- **Panel block** (any size; typically the 368 px side panel):
  - **Header:** `Files` title, then a right-aligned status line — the folder name with no file open, the open file's relative path while editing, `Saved` after a save, or the error colour when a save conflicted. While a file is open a `←` button clears it; while editable and dirty an accent dot and a solid **Save** button appear (grey **Save** otherwise). In `bare` mode the header is 32 px with no divider; framed mode is 42 px with a border line and the whole panel gets rounded corners, its own background and a 1 px border.
  - **Tree:** 28 px rows — 12 px chevron (folders only), 14 px folder/file icon (`t.muted`), truncating name, and a one-letter git mark (`A` green / `M` amber / `D`,`U` red) when the path is in the repo. Folders indent 18 px per level; hover tints the row; right-click opens the popup menu; right-click on empty space opens it for the root. Empty states: `Loading files…`, `No files`, `No folder`, the load error, or `File list limited to 500 entries per folder and 5,000 total`.
  - **File body:** the syntax-highlighted `Editor` (font and size from `settings()`), or a contain-fitted image centred above its `W×H · byte size` caption, or a dim message (`Cannot open this file`, `Binary file · no text preview`, `Image preview works for files on this computer only`, …).
- **Popup menu overlay** (238 px wide, height from the row count): icon + label rows, 9 px separators, arrow-key highlight on a `selected` pill, hover tint; Esc closes.
- **Dialog overlays:** New File / New Folder / Rename (360×196, `Input` pre-filled for rename, caption `in <folder>`, inline error line, Cancel + Create/Rename buttons) and Move to Trash? (380×204, the path plus an explanation that it is reversible, Cancel + a danger-styled Move to Trash button). Esc and Enter work; Enter submits except for the trash dialog.

## How it behaves

### Context, refresh and watching (`main.js`)

- `location()` resolves the working root from the active space and focus: focused pane's `cwd` → focused terminal's `cwd` → active space folder; `on` is the remote machine key (from `focused().terminal`'s `<machine>/` prefix, else the space's machine, else `null` for local); the context key is `JSON.stringify({cwd, on, space})`.
- `refresh(cx)` on a context change stashes `{folders, file}` under the old key and restores them under the new one (open folders and the open file follow you between spaces/tabs). It then, inside `cx.spawn`: re-`watchFolder(root)`, reload the root and every open folder (`loadFolder` sorts dirs first, caps at 500/folder and 5,000 total, and flags `limited`), drops folders that vanished (`test -d` probe on sh paths, `fs.exists` on Windows-local) instead of failing the whole refresh, and reads git marks.
- Git marks: `git rev-parse --show-toplevel` for the root, then `git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=all`; `??`/`A` → `A`, `U` → `U`, `D` → `D`, else `M`, keyed by absolute path. Any git failure (missing binary, not a repo) leaves the tree unmarked.
- `refreshIfDue` (every 500 ms timer) refreshes when the watch fired (`dirtyAt`), when the 10 s poll is due, or when the window regains focus after being hidden (`catchUp`); it skips while the window is inactive or a load is in flight. `watchFolder` failures clear the watcher so the poll takes over.
- `init` also starts a `nextCommand()` loop: `files-editor.save` → save, `files-editor.refresh` → refresh, `files-editor.open:<rel-path>` → `openCommand` (rejects absolute paths and `..`, expands parents, shows the file). With `props.menu` or `props.dialog` the mod instead boots in overlay mode (menu or dialog only, no tree, no watching).
- `checking()` short-circuits timers, watchers and the image-cache prune so `herdr-app check` stays silent.

### File operations

- `directory(path, on)`: one `sh -c` loop printing NUL-separated `kind\0name` pairs (skips `.git`, caps at 500, ends with `test -d` so a missing/non-folder path exits non-zero); native `fs.readdir` on Windows-local.
- `statInfo(path, on)`: BSD/GNU `stat` via sh, or one PowerShell `Get-Item` on Windows-local; `{mtime, size}` or null.
- `showText`: `readTextFile` (1 MiB cap); NUL byte → binary message; ≥950 KB of text → stat to decide read-only (and clip the display at 400 KB with a truncation note); remote files (`on` set) are also read-only — `writeTextFile` writes on this computer only, so saving a remote file would target the local path of the same name. Otherwise an `EditorState` with theme-derived syntax colours (`ansi1`–`ansi6`, `dim`) and a `change` listener that sets `dirty`.
- `save`: `writeTextFile(abs, text, original)` — the third argument makes the write fail when the file changed on disk since open; success sets `Saved`, failure shows the real reject reason in the status line plus a `notify`. A save attempted on a remote read-only file explains why with an info toast. No-ops with no file open.
- `showImage`: stats the file (refuses above 100 MB), gets dimensions (SVG via `viewBox`/width/height; PNG/JPEG/GIF/BMP via `compat.js` header parsing; anything else via `sips` on macOS, else the unsupported message), then copies the bytes into `data/files-editor/imgcache/<hash>.<ext>` keyed by `path|mtime|size` (djb2-style `hash`, base 36) so `image()` (which resolves against the app folder) always shows the current version. Remote roots and WSL files (the app's native fs cannot resolve the distro's paths) get their message before any I/O. The staleness check runs before the cache write, so navigating away skips it.
- `pruneCache` (init only): keeps the 100 newest cache entries by `fs.stat` mtime (the cache is local, so stat is available); eviction order never affects correctness.

### Menu, dialogs and destructive actions

- `menuEntries(menu)` builds the row list (separators as `null`): row → Open / (folder: New File…, New Folder… | local file: Open in Default App) / Reveal in Finder / Copy Relative Path / Copy Absolute Path / Copy Name / Copy Contents (non-images) / Rename… / Duplicate / Move to Trash… / Refresh; empty tree → New File…, New Folder…, Open in Finder, Copy Folder Path, Refresh. Remote (`menu.on`) rows drop the local-only actions (default app, reveal) — Copy Contents still works remotely through `readTextFile` with the machine target.
- `choose(id)` closes the popup and dispatches: `open`/`refresh` go through `run()` commands; copies use `cx.write_to_clipboard` + a toast; create/rename/trash open the dialog overlay **from the same mod** (`openOverlay({mod: "files-editor", props: {dialog}})`) so the popup, dialog and panel share one codebase.
- `create`: sh `mkdir`/`: >` (exit 4 = exists, 5 = failed) or native fs on Windows-local; duplicate-name errors surface inline in the dialog. `rename`: sh `mv` or PowerShell `Move-Item -LiteralPath` (atomic where possible, folders included); same-name closes the dialog. `duplicate`: sh loop picking `X copy.ext` / `X copy 2.ext` then `cp -R`, or a recursive `copyTree` with the same naming on Windows-local. `trash`: macOS `~/.Trash`, Linux `~/.local/share/Trash/files` **plus a `.trashinfo` in `~/.local/share/Trash/info`** (freedesktop spec: `Path` = the raw absolute source path, `DeletionDate`) so file managers can put the item back, Windows Recycle Bin via `Microsoft.VisualBasic.FileIO.FileSystem` + `OnlyErrorDialogs` (never pops UI); collisions get `.1`, `.2`… suffixes; the root path is refused; failures show the real stderr in the dialog and a toast. Every success fires `files-editor.refresh` and a success toast.
- `launchDefault` / `reveal`: `open` (macOS), `cmd /c start` / `explorer /select,` (Windows-local), `xdg-open` (Linux, and WSL). explorer.exe exits non-zero even on success, so on Windows only a failed start is reported; elsewhere a non-zero exit shows the error toast.

### Rendering details

- `rows()` recurses open folders (depth ≤ 40, total ≤ 5,000); row ids are `fe-<path>`; right-click stops propagation before opening the menu so the panel's own handler never fires twice.
- The image pane measures itself with `on_size_change` and contain-fits (`min(maxW/w, maxH/h, 1)`), so previews never upscale and always fit narrow panels.
- `close()` releases the `EditorState` / `InputState` native handles.

## Built from

- `mods/files-editor/mod.json` — `{ "place": "none" }`: mounted only where a layout puts it.
- `mods/files-editor/main.js` — `class FilesEditor extends View` using `gpui-kit` (`View`, `div`, `svg`, `image`), `gpui-base` (`v_flex`, `h_flex`, `Editor`, `EditorState`, `InputState`, `Input`) and `herdr` (`spaces`, `panes`, `focused`, `exec`, `readTextFile`, `writeTextFile`, `watchFolder`, `theme`, `settings`, `window`, `props`, `appHome`, `notify`, `checking`, `nextCommand`, `openOverlay`, `closeOverlay`, `run`), plus `fs/promises` for the Windows-local and cache paths.
- `mods/files-editor/compat.js` — pure helpers (`windowsLiteral`, `imageDims`) with no imports, unit-tested under plain Node (`tests/compat.test.mjs`).
- `mods/files-editor/{chevron-down,chevron-right,file,folder}.svg` — tree row icons; menu icons come from the shipped `mods/workspace-chrome/*.svg`.
- Cache: `~/.config/herdr-app/data/files-editor/imgcache/` (Herdr's per-mod data dir).

## Watch out

- **Mount, don't merge.** The mod has no palette entry and no window; add a block to your personal layout (clone a shipped layout first only when you are on `main`/`terminals`/`win98`). `bare: true` is the panel-prop the Jesomi packs use; omit it for a standalone card.
- **The ⌘S binding is per user.** `files-editor.save` only does something while the panel is mounted; bind it in the `layout:<name>` section you actually use (or `global`) — this repo ships no `keys.json` because the chord belongs to your layout, not to the mod.
- **Windows vs WSL.** `isWinLocal(on)` is false whenever the file lives on another machine or on WSL (`settings().wsl`), because Herdr runs `exec` inside the distro there — the sh paths are the only ones that resolve Linux paths. Never route WSL through the native fs branch.
- **PowerShell literals.** Every path handed to PowerShell goes through `windowsLiteral` (single-quoted, slashes → backslashes, inner quotes doubled); passing raw strings re-opens the injection/quoting bugs this mod fixed.
- **Conflict-safe saves are load-bearing.** `writeTextFile`'s expected-original argument is the only thing stopping a silent clobber of an editor's changes; keep it.
- **`on` must travel with every path.** Menu, dialog and action props carry `on` (the machine key); dropping it silently targets the local machine instead of the remote one.
- **Caps are deliberate.** 500/folder, 5,000 total, 512 KiB editable, 1 MiB readable, 100 MB image preview, 100 cache entries — the panel announces the list cap instead of truncating silently.
- **Remote files are read-only.** `writeTextFile` has no machine target — it writes on this computer. Opening a remote file editable would save it to the local path of the same name (usually failing, sometimes clobbering an unrelated local file), so remote files open read-only and a save attempt explains that.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/files-editor` exits `0` and `herdr-app status` reports no errors.
- The panel shows the focused pane's folder; expanding folders loads lazily; switching space/tab and back restores open folders and the open file.
- Inside a git repo, added/modified/deleted/conflicted files carry their tinted mark; outside one, the tree is unmarked and nothing errors.
- Editing a text file and saving (button or ⌘S) writes the file; saving after an external change reports the conflict instead of overwriting. A file on a remote machine opens read-only and a save attempt says why.
- An image opens contain-fitted with its dimensions; a remote machine's image and a WSL file each explain why they are not previewed.
- Right-click creates/renames/duplicates/trashes with inline errors, and trashed files land in the system Trash/Recycle Bin — on Linux with a `.trashinfo` so they can be put back.
- On native Windows the same operations run through the PowerShell/fs paths (including WSL via the sh paths), and paths with spaces/apostrophes survive.