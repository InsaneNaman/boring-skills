# Replacements the script does not check

`scripts/dep-guard.ts` holds the runtime list (`REPLACEMENTS` and `OVERLAPS`); run `dep-guard audit --json` to see it. This file covers swaps that depend on the project's setup, so a script cannot judge them. Read it during an audit, and confirm each swap against the project's runtime and targets before you suggest it.

## Tooling (dev dependencies)

| Package | Replace with | Condition |
|---|---|---|
| `ts-node`, `tsx` (to run scripts) | `node file.ts` | Node 22.18+ with erasable-only TypeScript (no `enum`, no parameter properties) |
| `nodemon` | `node --watch` | Node 22+ |
| `jest` | `node:test`, or `vitest` in a Vite project | Few Jest-only features in use (snapshot-heavy suites cost more to move) |
| `npm-run-all`, `concurrently` | `node --run` for one script; keep it for parallel runs | Node 22+ |
| `cross-env` | Inline env in the script, or `node --env-file` | No Windows `cmd` users |
| `webpack` + loaders | `vite` / `rolldown` | An app, not a library with custom loaders |
| `eslint-plugin-import` | `eslint-plugin-import-x` or oxlint | Lint time matters |

## Polyfills

| Package | Condition to remove |
|---|---|
| `core-js`, `regenerator-runtime` | Browser targets are evergreen (check the browserslist) |
| `whatwg-fetch`, `es6-promise`, `abort-controller`, `globalthis` | No IE11 or Node below 18 |

## React

| Package | Replace with | Condition |
|---|---|---|
| `prop-types` | TypeScript props | The project uses TypeScript |
| `react-helmet` | `<title>` and `<meta>` in components | React 19+ |
| `enzyme` | `@testing-library/react` | Enzyme has no adapter for React 18+ |
| `classnames` | `clsx` | Always (same API) |

## Keep these

Some heavy-looking packages are the right call: a date-time zone library when zones matter, a validator at a trust boundary (`zod`, `valibot`), a crypto library over hand-rolled crypto, `date-fns` when tree-shaken imports stay small. The ladder exists to avoid packages, not to avoid correctness.
