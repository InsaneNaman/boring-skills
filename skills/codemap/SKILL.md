---
name: codemap
description: Map a JS/TS repo before reading it. Use at the start of a task in an unfamiliar or large codebase, when asked where something lives or what uses it, before editing a file other files import, and before reporting a change (to name what it reaches).
allowed-tools: Bash(node *codemap.ts*), Bash(bun *codemap.ts*), Bash(deno *codemap.ts*)
---

# codemap

Orient with one command, then open only the files the task needs. Reading files to find your way costs tokens and attention every time; a map costs a few lines.

The script sits next to this file: `scripts/codemap.ts`. Run it with Node from any folder inside the repo, using its full path under this skill's base directory. Bun runs the same file (`bun …`), and so does Deno (`deno run --allow-read --allow-run=git --allow-env …`).

```bash
node <skill-dir>/scripts/codemap.ts [command]
```

Paths in and out are relative to the repo root. Add `--json` to any command for machine output.

## The loop

1. **Map.** `codemap` prints folders with file counts, each folder's busiest file (⭐ `←N`: imported by N), and the repo's hubs. Read it before opening anything.
2. **Locate.** `codemap --find <name>` matches file paths and export names: the component, hook or helper the task is about. Then `codemap <file>` shows its exports, its imports, its packages, and who imports it.
3. **Check the blast radius before a shared edit.** `codemap --importers <file>` lists direct importers and everything that reaches the file through them. A hub change needs every reached app or page verified, not only the file.
4. **Report what the change reaches.** `codemap --diff [ref]` (default `HEAD`) maps each changed file to everything that imports it. That list is the verification checklist and the blast-radius line of the report.

Done when: every file you edit was located through the map or a direct reference, and the report names what `--diff` says the change reaches.

## More questions it answers

| Question | Command |
|---|---|
| What does this file pull in? | `--deps <file>` |
| Which files does everything lean on? | `--hubs [n]` |
| Is there an import cycle? | `--cycles` |
| Which exports does nothing import? | `--unused` (files nothing imports are entry points and are left out) |
| Which outside packages are used, and how widely? | `--packages` |
| Only one part of a monorepo | `--focus <dir>` with the tree or `--unused` |
| A coarser or finer tree | `--depth <n>` (default 4) |

## Limits

- JS/TS only: `.js .jsx .ts .tsx .mjs .cjs .mts .cts`. Grep or the LSP still own call sites inside a file, string usage, CSS and SQL.
- Files come from `git ls-files` (ignore rules hold), or a folder walk outside git. Generated and built code is skipped: `node_modules`, `dist`, `build`, `.next`, `*.gen.*`, `*.d.ts` and similar.
- Imports resolve the way TypeScript and bundlers do: relative paths with or without extensions (`./x.js` finds `x.ts`), tsconfig `paths` and `baseUrl`, and workspace packages through `package.json` `exports` or `main`. A dynamic `import()` or `require` counts as using every export. `package.json` `imports` (`#alias`) is not followed.
- Imports and exports are read with patterns, not a parser. Comments and quoted code are ignored; an unusual form (an export built in a template literal) can be missed.
- `--unused` lists candidates. A framework can read an export by name (a route's `Route`, a config's `default`), so confirm before deleting.
- Needs Node 22.18 or newer (it runs the `.ts` file directly), or Bun, or Deno. No install. A 600 file repo maps in about 0.1 s, so run it again whenever the code has moved.
