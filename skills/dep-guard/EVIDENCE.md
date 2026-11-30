# How dep-guard was built, and why

What we read while making this skill, and which rule each source shaped. Ratings: **strong** (measured, large sample), **moderate** (documented practice or a smaller study), **judgment** (our design choice, stated as one).

## Where the idea came from

- **ponytail** by DietrichGebert ([github.com/DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail), MIT). The shape of this skill is borrowed from it: a stop-at-the-first-rung ladder ("Does it need to exist? Reuse… stdlib… installed dependency… minimum code"), "lazy about the solution, never about reading", a `shortcut:` comment that names a ceiling and an upgrade path, and a closing line on what was skipped. dep-guard applies the same stance to packages instead of code.
- **e18e module-replacements** ([github.com/es-tooling/module-replacements](https://github.com/es-tooling/module-replacements), MIT). The source for most entries in `REPLACEMENTS`: its `native`, `micro-utilities` and `preferred` manifests. We copied the mapping (package → replacement), not the files, and added the Node version for each built-in from the Node docs.

## Why resist a new dependency at all

| Claim | Evidence | Strength |
|---|---|---|
| A few packages reach most of the ecosystem | Zimmermann et al. 2019, [*Small World with High Risks: A Study of Security Threats in the npm Ecosystem*](https://www.usenix.org/conference/usenixsecurity19/presentation/zimmerman), USENIX Security: an average npm package implicitly trusts about 79 third-party packages and 39 maintainers. | strong |
| Trees grow over time | Decan, Mens & Grosjean 2019, [*An empirical comparison of dependency network evolution in seven software packaging ecosystems*](https://doi.org/10.1007/s10664-017-9589-y), Empirical Software Engineering: npm has the most transitive dependencies of the seven. | strong |
| One removal can break builds everywhere | The `left-pad` unpublish, March 2016 (npm blog, "kik, left-pad, and npm"). | moderate (incident) |
| A trusted package can turn hostile | `event-stream` (2018, a new maintainer added a wallet stealer); `colors` and `faker` (2022, sabotaged by their author); the Shai-Hulud worm (2025, spread through install scripts). | moderate (incidents) |

## Why each criterion and weight

| Criterion | Reason | Strength |
|---|---|---|
| Peer deps weigh most (25) | The user asked for it, and the reason holds: a peer is a version contract the adding project must keep for every future upgrade. npm 7+ installs peers itself and fails with `ERESOLVE` on a conflict ([npm docs, peerDependencies](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#peerdependencies)). | moderate (mechanism), judgment (weight) |
| Transitive deps (20) | Every package in the tree is an extra maintainer you trust (Zimmermann 2019). | strong (risk), judgment (steps) |
| Install scripts (10, all or nothing) | Install scripts run code at install time with the user's rights. pnpm 10 turned them off by default for that reason ([pnpm 10 release notes](https://github.com/pnpm/pnpm/releases/tag/v10.0.0)); Bun runs them only for `trustedDependencies` ([Bun docs](https://bun.sh/docs/install/lifecycle)). | moderate |
| Install size (15) | A proxy for parse time, cold start and CI time. It is not bundle size; the skill says so. | judgment |
| Maintenance, ESM + types, trust (10 each) | A deprecated or abandoned package becomes your fork. Provenance ([npm docs](https://docs.npmjs.com/generating-provenance-statements)) links a version to the source and build that made it. Two or more maintainers lower the single-account risk. | moderate |
| A replacement outranks the score | A package can score well and still be the wrong call: `moment` has no dependencies and scores 82, but `Intl` does the job with nothing to install. The ladder comes first; the score only ranks what survives it. | judgment |
| Bands at 80 and 60 | Chosen so a small, peerless, maintained package passes and a large tree with peers needs a written reason. Checked against live scores: dayjs 83, moment 82 (overridden), axios 69, @tanstack/react-query 66. | judgment |

## How the script reads the registry

- `GET registry.npmjs.org/<pkg>/latest` for the manifest: `peerDependencies`, `peerDependenciesMeta`, `dependencies`, `scripts`, `types`, `exports`, `dist.unpackedSize`, `dist.attestations`, `maintainers`, `deprecated`.
- `GET registry.npmjs.org/<pkg>` with `Accept: application/vnd.npm.install-v1+json` (the abbreviated format, [npm registry docs](https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md)) for `modified` and, for each dependency, `hasInstallScript` and size.
- Package names are checked against npm's naming rules before any request, so a crafted name cannot change the URL. Only names leave the machine, and `workspace:`, `file:` and git specs never do.
- Shortcut: the tree takes the latest version of each dependency instead of matching semver ranges, capped at 400 packages. Counts are close, not exact.
