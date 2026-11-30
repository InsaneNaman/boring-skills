# Working on boring-skills

This repo holds agent skills. Each one lives in `skills/<name>/`: a `SKILL.md`, an `EVIDENCE.md`, and a `scripts/` folder only when the skill runs code.

## Before you add or change a skill

- Read the skill you touch end to end. Then run `npm run check` (or the same script through any package manager: typecheck and `node --test`); it must pass before and after.
- A new skill earns its place by changing what an agent does by default. Show the difference: a test for a script, a cited reason for a writing rule.
- Keep `SKILL.md` short enough to hold in one read. Put reference that only some runs need in a sibling file, and point to it from `SKILL.md` with the condition for reading it.
- Write the `description` as the trigger: what the skill is, then each distinct case that should fire it. One case per clause.
- State the behaviour you want. A ban only where no positive phrasing exists, and then next to the positive target.
- Write `EVIDENCE.md` as you build, not after: what you read (papers with DOI or URL, docs, other skills and their licenses), which rule each source shaped, and how strong it is. Mark your own design choices as judgment and figures you could not check as unverified. A rule with no source and no stated reason does not ship.

## Code

- Node built-ins only (`node:fs`, `node:path`, `node:child_process`, `fetch`, `node:test`), so Node 22.18+, Bun and Deno all run the same `.ts` file. No runtime dependencies. Erasable TypeScript only (no `enum`, no parameter properties): Node strips types, it does not compile them.
- Import local files with the `.ts` extension. Check the entry with `process.argv[1]` against `import.meta.url`, not `import.meta.main` (Node 24.2+).
- One script per skill until it truly needs two.
- Errors are values: a function that can fail returns `{ data, error }`; catch a throwing API once, at the edge.
- Tests sit next to the script as `*.test.ts`, using `node:test` and `node:assert/strict`. Pure logic is tested directly; one test runs the script on a small fixture folder. A script that calls the network takes the fetch function as a parameter, so tests run offline.

## Publishing

- New skill: add its folder to `skills` in `.claude-plugin/plugin.json` and a row to the README table.
- Bump `version` in `.claude-plugin/plugin.json` for any change users should receive.
- Before a push: no personal paths (`/Users/…`, `/home/…`), no secrets, no email addresses in any file.
