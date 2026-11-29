# Working on boring-skills

This repo holds agent skills. Each one lives in `skills/<name>/`: a `SKILL.md`, and a `scripts/` folder only when the skill runs code.

## Before you add or change a skill

- Read the skill you touch end to end. Then run `bun run check` (typecheck and `bun test`); it must pass before and after.
- A new skill earns its place by changing what an agent does by default. Show the difference: a test for a script, a cited reason for a writing rule.
- Keep `SKILL.md` short enough to hold in one read. Put reference that only some runs need in a sibling file, and point to it from `SKILL.md` with the condition for reading it.
- Write the `description` as the trigger: what the skill is, then each distinct case that should fire it. One case per clause.
- State the behaviour you want. A ban only where no positive phrasing exists, and then next to the positive target.

## Code

- Bun built-ins first (`Bun.file`, `Bun.Glob`, `Bun.Transpiler`, `bun:test`). No runtime dependencies.
- One script per skill until it truly needs two.
- Errors are values: a function that can fail returns `{ data, error }`; catch a throwing API once, at the edge.
- Tests sit next to the script as `*.test.ts`. Pure logic is tested directly; one test runs the script on a small fixture folder.

## Publishing

- New skill: add its folder to `skills` in `.claude-plugin/plugin.json` and a row to the README table.
- Bump `version` in `.claude-plugin/plugin.json` for any change users should receive.
- Before a push: no personal paths (`/Users/…`, `/home/…`), no secrets, no email addresses in any file.
