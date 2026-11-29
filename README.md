# boring-skills

Agent skills that pick the boring option: the smallest thing that works, the platform before a package, one file before three, plain words before clever ones.

Each skill is a folder with a `SKILL.md` and, when it needs one, a script. No framework, no build step, no runtime dependencies. Read a skill in two minutes, change it in five.

## Skills

| Skill | What it does | Invoked by |
|---|---|---|
| [codemap](./skills/codemap/SKILL.md) | Maps a JS/TS repo in one command: folder tree with hub files, a file's exports and importers, the blast radius of a diff, import cycles, unused exports. One Bun script, about 0.1 s on a 250 file repo. | the agent, or you |
| [plain-english](./skills/plain-english/SKILL.md) | Makes the agent reply in plain, scannable English: ASD-STE100 sentence rules plus an output shape that leads with the next action. Every rule cites its evidence. | the agent, or you |

## Install

**Claude Code** (updates itself):

```bash
claude plugin marketplace add InsaneNaman/boring-skills
claude plugin install boring-skills@boring-skills
```

**Any agent that reads skill folders** (Codex, Cursor, others): copy a skill folder into your agent's skills directory, for example `.claude/skills/codemap/`. A copy does not update itself.

`codemap` needs [Bun](https://bun.sh) 1.1 or newer. `plain-english` needs nothing.

## Try it

```bash
bun skills/codemap/scripts/codemap.ts            # map this repo
bun skills/codemap/scripts/codemap.ts --diff     # what your change reaches
```

In a chat: "map this repo", "what uses `formatDate`?", "what does my diff touch?", or "reply in plain English from now on".

## The house rules

What makes a skill fit here:

- **It earns its place.** It changes what the agent does by default. A rule the model already follows is deleted.
- **Boring tools.** The runtime's built-ins first, then a dependency only when a few lines cannot do the job.
- **Short.** A `SKILL.md` an agent can hold in its head. Detail that only some runs need moves to a second file behind a pointer.
- **Tested.** A script ships with `bun test` tests. A writing rule ships with the reason it exists.

`AGENTS.md` has the contributor detail.

## Develop

```bash
bun install
bun run check     # typecheck + tests
```

## Credits

- `codemap` is a small take on [JordanCoin/codemap](https://github.com/JordanCoin/codemap), cut down to what a Bun or Node repo needs.
- `plain-english` pairs well with [i-have-adhd](https://github.com/ayghri/i-have-adhd) by Ayoub Ghriss, which goes further on output shape for ADHD readers.
- The layout follows [mattpocock/skills](https://github.com/mattpocock/skills).
- ASD-STE100 is a specification of the ASD (Aerospace, Security and Defence Industries Association of Europe). This repo paraphrases its writing rules and does not include its dictionary.

## License

MIT © 2026 Naman Gupta
