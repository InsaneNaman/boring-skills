# How codemap was built, and why

What we read while making this skill, and which choice each source shaped.

## Where the idea came from

- **JordanCoin/codemap** ([github.com/JordanCoin/codemap](https://github.com/JordanCoin/codemap)): a repo map for agents. codemap here is a small take on it, cut down to what a JS/TS repo needs: a tree with hub files, one file's exports and importers, the blast radius of a diff.
- **Why a map at all**: an agent that opens file after file to find its way spends tokens and attention on reading it does not need. A map of a few lines answers "where is it" and "what does a change reach" before any file is opened. This is a design judgment from use, not a measured result.

## Choices and their sources

| Choice | Source |
|---|---|
| Import cycles with Tarjan's algorithm | Tarjan 1972, *Depth-first search and linear graph algorithms*, SIAM J. Computing, [doi:10.1137/0201010](https://doi.org/10.1137/0201010): strongly connected components in one pass. A component of two or more files is a cycle. |
| Hubs (most imported files) and blast radius (reverse reach) | Plain graph walks over the importer map. Tests are left out of hub counts because they import everything. |
| Files from `git ls-files` | Respects `.gitignore`, so generated and vendored code stays out without a second ignore list. |
| `--unused` lists candidates only | Frameworks read exports by name (a route's `Route`, a config's `default`), so a tool cannot prove an export is dead. |

## The move from Bun to Node (v0.2)

The first version used Bun built-ins: `Bun.Transpiler.scan` for imports and exports, `Bun.resolveSync` for module resolution, `Bun.Glob`, `Bun.spawn`. We moved to Node built-ins so any agent can run it with whatever runtime it has. The same file runs on Node, Bun and Deno.

| What changed | Based on |
|---|---|
| Run `.ts` directly, no build step | Node type stripping, on by default from Node 22.18 and 23.6 ([Node docs: TypeScript](https://nodejs.org/api/typescript.html)). Only erasable syntax is allowed, so `tsconfig.json` sets `erasableSyntaxOnly`. |
| Typecheck against Node 22 APIs | `@types/node` is pinned to the 22 line, so the typecheck fails on an API newer than the stated minimum. |
| Main-module check | `import.meta.main` arrived in Node 24.2; comparing `process.argv[1]` with `import.meta.url` works from 22.18. |
| Folder walk outside git | `fs.readdir(dir, { recursive: true })` ([Node docs](https://nodejs.org/api/fs.html#fspromisesreaddirpath-options)) instead of `Bun.Glob`. |
| Resolving imports | Written to follow TypeScript's rules ([TS handbook: module resolution](https://www.typescriptlang.org/docs/handbook/modules/reference.html)): extension and `index` probing, `./x.js` naming `./x.ts`, tsconfig `paths` (longest prefix wins) and `baseUrl`, `extends`. Packages follow Node's `exports` rules ([Node docs: packages](https://nodejs.org/api/packages.html#conditional-exports)): subpaths, `*` patterns, conditions in author order; `types` is skipped because `.d.ts` files are not mapped. |
| Reading imports and exports | Patterns over the source after comments and non-module strings are blanked, instead of a parser, to keep zero dependencies. The trade-off is in the Limits section of [SKILL.md](SKILL.md). |

**How we checked the port.** Before the change, the Bun version dumped the full import graph of three real repos (about 700 files). The Node version produced the same graph, file for file, with one deliberate difference: a bundler query import (`./globals.css?url`) now maps to the real `globals.css` file. Both runs take about 0.1 s on a 600 file repo. The tests in `scripts/codemap.test.ts` cover each resolver rule with a fixture folder.
