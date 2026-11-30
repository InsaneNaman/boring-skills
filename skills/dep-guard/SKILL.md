---
name: dep-guard
description: Resist new dependencies. Before a package is added, walk a ladder (not needed, already in the repo, the platform, an installed package, in-house code) and only then score the package 0–100, where no peer dependencies earns the most. Also audits a repo's existing dependencies for native or lighter replacements (moment → Intl or dayjs, axios → fetch, lodash → built-ins) with a focus on speed and bundle size. Use when about to run npm/pnpm/yarn/bun add or install; when a plan, diff or PR adds a package to package.json; when the user asks "should I use X", "which library for Y" or "X vs Y"; and when the user asks to slim down dependencies, shrink a bundle, speed up installs or audit package.json.
allowed-tools: Bash(node *dep-guard.ts*), Bash(bun *dep-guard.ts*)
---

# dep-guard

The best dependency is the one never added. A package is code you do not own, that ships to every user, that you upgrade forever, and that anyone in its tree can change under you. Adding it takes one command. Removing it later takes a migration. So the default answer to "add X" is no, and the package has to win its place.

This is the dependency sibling of [ponytail](https://github.com/DietrichGebert/ponytail): ponytail resists code, dep-guard resists packages. Resist the change, never the reading: understand the need fully before you say no.

Why each rule and threshold exists, with sources: [EVIDENCE.md](EVIDENCE.md). Read it when the user questions a rule or a score.

## Before you add: the ladder

Stop at the first rung that holds, and say which rung in one line.

1. **Does it need to exist?** A feature nobody asked for needs no package.
2. **Is it already in this repo?** Search for a helper, hook or util that does it. `codemap --find <name>` (the codemap skill) or grep.
3. **Does the platform do it?** `fetch`, `Intl`, `crypto.randomUUID`, `structuredClone`, `URLSearchParams`, `AbortController`, `util.parseArgs`, `util.styleText`, `fs.rm`/`fs.mkdir` recursive, `node --env-file`, CSS over JS.
4. **Does an installed package already cover it?** Check `package.json` first; a second library for the same job is the most common bloat.
5. **Can you write it in-house?** Under about 50 lines with a test, owned and readable: write it. Mark a known limit with a `shortcut:` comment naming the ceiling and when to upgrade.
6. **Only then, score the package.**

Never write in-house what must be correct in ways tests cannot prove: cryptography, auth protocols, date-time zone rules, parsers for untrusted input. There, the best-scored mature package wins.

## Show the trade-off

When rung 5 or 6 is in play, show the options side by side before choosing:

| Option | Lines you own | Install size | Peer deps | Risk | Fits the need |
|---|---|---|---|---|---|
| In-house | ~30 | 0 | 0 | your bugs | exactly |
| `pkg-a` | 0 | 40 KB | 0 | supply chain | 90% |

Then one line: the recommendation and the one reason that decides it.

## The score

```bash
node <skill-dir>/scripts/dep-guard.ts score <pkg>
```

It reads registry.npmjs.org (it sends only the package name) and prints a 0–100 score:

| Criterion | Max | Full points |
|---|---|---|
| Peer deps | 25 | None. Optional only: 20. One required: 10. Two: 5. More: 0 |
| Transitive deps | 20 | None. 1–3: 16. 4–10: 10. 11–30: 5 |
| Install size (whole tree) | 15 | Up to 50 KB. 200 KB: 11. 1 MB: 6. 5 MB: 2 |
| Install scripts | 10 | None anywhere in the tree |
| Maintenance | 10 | Published in the last 12 months, not deprecated |
| ESM + types | 10 | 5 each |
| Trust | 10 | Provenance 5; two or more maintainers 5 |

- **80+**: acceptable, if nothing on the ladder does the job. **60–79**: needs a written reason; look for a lighter option. **Under 60**: write it in-house or pick another.
- A known built-in replacement outranks any score: `moment` has no deps and scores 82, and the verdict is still "do not add: use Intl".
- The tree is counted from the latest version of each dependency, so counts are close, not exact. Install size is not bundle size: for a browser package, say that tree-shaking can ship less.

## Audit what is already there

```bash
node <skill-dir>/scripts/dep-guard.ts audit [package.json]          # offline
node <skill-dir>/scripts/dep-guard.ts audit --score [package.json]  # plus a score per runtime dep
```

It lists packages with a native or lighter replacement (runtime deps first, because they ship to users) and overlaps (two packages for one job, such as `moment` and `dayjs`). `--score` sends registry names only for runtime deps, never `workspace:`, `file:` or git specs; a private package name can still leak through a plain name, so ask before `--score` on a private repo.

Then rank what to change by gain over cost:

1. Run `codemap --packages` to see how many files use each package. A heavy package used in two files is the cheapest big win.
2. For each candidate, give the gain in concrete units (KB gzip, install MB, deps removed, a faster cold start) and the cost (files to touch, behaviour that differs).
3. Suggest; never swap a dependency without the user's yes. Change is hard, so each swap is its own small, tested change.

The replacement list is curated, not complete. Read [REPLACEMENTS.md](REPLACEMENTS.md) for the full list and for packages not in the script.

## Reply shape

End with one or two lines: the rung that decided it, and what you did not check (bundle size in the real build, the license, the package's own code).
