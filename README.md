# boring-skills

**Keep it simple, stupid and boring.**

> **Alpha (0.x).** Skill names, `codemap` commands and its `--json` output can change between releases without notice. Pin a commit if you depend on them, and read the release notes before you update.

Agent skills that pick the plain, proven option every time: the smallest thing that works, the platform before a package, one file before three, plain words before clever ones.

Each skill is a folder with a `SKILL.md` and, when it needs one, a script. No framework, no build step, no runtime dependencies. Read a skill in two minutes, change it in five.

## Skills

| Skill | What it does | Invoked by |
|---|---|---|
| [codemap](./skills/codemap/SKILL.md) | Maps a JS/TS repo in one command: folder tree with hub files, a file's exports and importers, the blast radius of a diff, import cycles, unused exports. One script, about 0.1 s on a 600 file repo. | the agent, or you |
| [plain-english](./skills/plain-english/SKILL.md) | Makes the agent reply in plain, scannable English: ASD-STE100 sentence rules plus an output shape that leads with the next action. Every rule cites its evidence. | the agent, or you |
| [dep-guard](./skills/dep-guard/SKILL.md) | Resists new dependencies: a ladder (platform, in-repo, in-house) before any package, then a 0–100 score where no peer dependencies earns the most. Audits `package.json` for native or lighter swaps (moment → Intl or dayjs, axios → fetch). | the agent, or you |
| [tweet-ideas](./skills/tweet-ideas/SKILL.md) | Turns finished work into tech-insight posts for X and Threads: two or three versions per idea, each scored 0–100 on a rubric built from ranking code and headline A/B studies. | the agent, or you |

## Install

A plugin updates itself. [skills.sh](https://skills.sh) copies editable files into your project, and you update them by hand. Pick one way per agent: installing both gives you every skill twice.

<details>
<summary><strong>Claude Code</strong> (updates itself)</summary>

```bash
claude plugin marketplace add InsaneNaman/boring-skills
claude plugin install boring-skills@boring-skills
```

</details>

<details>
<summary><strong>Codex</strong> (updates itself)</summary>

```bash
codex plugin marketplace add InsaneNaman/boring-skills
codex plugin add boring-skills@boring-skills
```

</details>

<details>
<summary><strong>OpenCode</strong> (manual updates)</summary>

```bash
npx skills@latest add InsaneNaman/boring-skills -a opencode
```

</details>

<details>
<summary><strong>Any other agent</strong> (Cursor, Windsurf, Amp, Devin, pi; manual updates)</summary>

```bash
npx skills@latest add InsaneNaman/boring-skills -a <agent>   # omit -a to choose
```

Update with `npx skills@latest update`. Or copy a skill folder by hand into your agent's skills directory, for example `.claude/skills/codemap/`.

</details>

`codemap` and `dep-guard` run one TypeScript file with [Node](https://nodejs.org) 22.18 or newer, [Bun](https://bun.sh) or [Deno](https://deno.com); nothing to install. `dep-guard score` reads the public npm registry. `plain-english` and `tweet-ideas` need nothing.

## Try it

```bash
node skills/codemap/scripts/codemap.ts            # map this repo
node skills/codemap/scripts/codemap.ts --diff     # what your change reaches
node skills/dep-guard/scripts/dep-guard.ts score dayjs
node skills/dep-guard/scripts/dep-guard.ts audit  # replacements in ./package.json
```

In a chat: "map this repo", "what uses `formatDate`?", "should I add axios?", "slim down our deps", "tweet ideas from this", or "reply in plain English from now on".

## The house rules

What makes a skill fit here:

- **It earns its place.** It changes what the agent does by default. A rule the model already follows is deleted.
- **Boring tools.** The runtime's built-ins first, then a dependency only when a few lines cannot do the job. Scripts use Node built-ins only, so Node, Bun and Deno all run them.
- **Short.** A `SKILL.md` an agent can hold in its head. Detail that only some runs need moves to a second file behind a pointer.
- **Tested.** A script ships with `node:test` tests. A writing rule ships with the reason it exists.
- **Sourced.** Every skill has an `EVIDENCE.md`: what we read while making it (papers, docs, other skills) and which rule each source shaped, so the next agent can check the reasoning instead of trusting it.

`AGENTS.md` has the contributor detail.

## Develop

```bash
npm install       # or pnpm / yarn / bun: any package manager works
npm run check     # typecheck + tests (node --test)
```

## Credits

- `codemap` is a small take on [JordanCoin/codemap](https://github.com/JordanCoin/codemap), cut down to what a Bun or Node repo needs.
- `plain-english` pairs well with [i-have-adhd](https://github.com/ayghri/i-have-adhd) by Ayoub Ghriss, which goes further on output shape for ADHD readers.
- `dep-guard` is modelled on [ponytail](https://github.com/DietrichGebert/ponytail) by DietrichGebert (MIT): its ladder and its stance of resisting code, applied here to packages.
- `dep-guard`'s replacement list draws on the e18e [module-replacements](https://github.com/es-tooling/module-replacements) data (MIT).
- `tweet-ideas` rests on X's open-source ranking code and published research on virality, headline A/B tests and memorability; [EVIDENCE.md](./skills/tweet-ideas/EVIDENCE.md) lists every paper.
- The layout and the skill-writing style follow [mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock (MIT).
- ASD-STE100 is a specification of the ASD (Aerospace, Security and Defence Industries Association of Europe). This repo paraphrases its writing rules and does not include its dictionary.

## License

MIT © 2026 Naman Gupta
