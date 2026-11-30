#!/usr/bin/env node
/**
 * dep-guard: score an npm package before it is added, and audit a
 * package.json for dependencies with a native or lighter replacement.
 * One file, Node built-ins only, no dependencies. Runs on Node 22.18+, Bun
 * and Deno.
 *
 *   dep-guard score <pkg>            0–100 score from registry metadata
 *   dep-guard audit [package.json]   replacements and overlaps, offline
 *   dep-guard audit --score [file]   the audit, plus a score per runtime dep
 *
 * Option: --json (machine output).
 *
 * Network: `score` and `audit --score` read registry.npmjs.org and send only
 * package names. `audit` alone reads nothing but the file.
 */

import { readFile } from "node:fs/promises"
import { realpathSync } from "node:fs"
import { fileURLToPath } from "node:url"

type Result<T> = { data: T; error: null } | { data: null; error: string }

// ---- replacements -----------------------------------------------------

export type Replacement = { native?: string; lighter?: string; why: string }

/**
 * Packages with a built-in or a much lighter replacement. Curated from the
 * e18e module-replacements data (github.com/es-tooling/module-replacements)
 * and the Node docs; Node versions are where the built-in became usable.
 */
export const REPLACEMENTS: Record<string, Replacement> = {
  moment: { native: "Intl.DateTimeFormat / Intl.RelativeTimeFormat (Temporal where shipped)", lighter: "dayjs (about 3 KB gzip)", why: "about 70 KB gzip with locales, mutable dates, in maintenance mode by its own docs" },
  "moment-timezone": { native: "Intl.DateTimeFormat with timeZone", lighter: "dayjs + timezone plugin", why: "ships the whole tz database" },
  lodash: { native: "Array, Object and structuredClone methods", lighter: "es-toolkit", why: "about 25 KB gzip whole; most helpers are now built in" },
  underscore: { native: "Array and Object methods", why: "most helpers are now built in" },
  axios: { native: "fetch (Node 18+, browsers)", lighter: "ofetch or ky", why: "about 13 KB gzip plus follow-redirects and form-data" },
  "node-fetch": { native: "fetch (Node 18+)", why: "Node has fetch built in" },
  "cross-fetch": { native: "fetch (Node 18+)", why: "every target runtime has fetch" },
  "isomorphic-fetch": { native: "fetch (Node 18+)", why: "every target runtime has fetch" },
  request: { native: "fetch (Node 18+)", why: "deprecated since 2020" },
  uuid: { native: "crypto.randomUUID() (v4)", why: "built into Node 14.17+ and browsers" },
  chalk: { native: "util.styleText (Node 20.12+)", lighter: "picocolors", why: "picocolors is about 14x smaller" },
  colors: { native: "util.styleText (Node 20.12+)", lighter: "picocolors", why: "the 2022 sabotage release; unmaintained" },
  dotenv: { native: "node --env-file / process.loadEnvFile (Node 20.12+)", why: "Node reads .env files itself" },
  rimraf: { native: "fs.rm(path, { recursive: true, force: true })", why: "built into Node 14.14+" },
  mkdirp: { native: "fs.mkdir(path, { recursive: true })", why: "built into Node 10.12+" },
  "fs-extra": { native: "node:fs/promises (cp, rm, mkdir recursive)", why: "the built-ins now cover it" },
  glob: { native: "fs.glob (Node 22+)", lighter: "tinyglobby", why: "glob pulls in a large tree" },
  qs: { native: "URLSearchParams", why: "built in for flat query strings" },
  "query-string": { native: "URLSearchParams", why: "built in for flat query strings" },
  classnames: { lighter: "clsx", why: "same API, smaller and faster" },
  "object-assign": { native: "Object.assign / spread", why: "built in since ES2015" },
  "left-pad": { native: "String.prototype.padStart", why: "built in since ES2017" },
  "deep-equal": { native: "util.isDeepStrictEqual (Node)", why: "built in" },
  "lodash.clonedeep": { native: "structuredClone", why: "built in (Node 17+, browsers)" },
  clone: { native: "structuredClone", why: "built in (Node 17+, browsers)" },
  minimist: { native: "util.parseArgs (Node 18.3+)", why: "built in" },
  yargs: { native: "util.parseArgs (Node 18.3+)", why: "built in for most CLIs; yargs is a large tree" },
  bluebird: { native: "Promise", why: "native promises are fast now" },
  q: { native: "Promise", why: "native promises are fast now" },
  "crypto-js": { native: "Web Crypto (crypto.subtle)", why: "built in; crypto-js is discontinued" },
  "abort-controller": { native: "AbortController", why: "built in (Node 15+)" },
  "form-data": { native: "FormData (Node 18+)", why: "built in" },
  "array-flatten": { native: "Array.prototype.flat", why: "built in since ES2019" },
  "body-parser": { native: "express.json() / express.urlencoded()", why: "built into Express 4.16+" },
}

/** One package per job is enough; two is a smell. */
export const OVERLAPS: Record<string, string[]> = {
  dates: ["moment", "moment-timezone", "dayjs", "date-fns", "luxon"],
  http: ["axios", "node-fetch", "cross-fetch", "got", "superagent", "ky", "ofetch", "undici"],
  utilities: ["lodash", "underscore", "ramda", "es-toolkit", "remeda"],
  colors: ["chalk", "colors", "picocolors", "kleur", "ansi-colors"],
  ids: ["uuid", "nanoid", "cuid", "@paralleldrive/cuid2", "ulid"],
  "cli args": ["yargs", "commander", "minimist", "meow", "cac"],
  validation: ["zod", "yup", "joi", "valibot", "ajv", "superstruct"],
  "class names": ["classnames", "clsx"],
}

/** `lodash.debounce` and friends point at the native method too. */
export const replacementFor = (name: string): Replacement | null =>
  REPLACEMENTS[name] ??
  (name.startsWith("lodash.") ? { native: `the built-in for ${name.slice(7)}`, lighter: "es-toolkit", why: "single lodash methods are mostly built in now" } : null)

// ---- the score --------------------------------------------------------

/** What the score needs, read from registry metadata. */
export type Facts = {
  name: string
  version: string
  peers: string[]
  optionalPeers: string[]
  /** Every package in the install tree except the root. */
  transitive: string[]
  /** Unpacked size of the whole tree, in bytes. */
  installBytes: number
  /** Packages in the tree that run an install script. */
  installScripts: string[]
  /** ISO date of the last publish. */
  modified: string
  deprecated: string | null
  esm: boolean
  types: boolean
  provenance: boolean
  maintainers: number
}

export type Part = { label: string; points: number; max: number; detail: string }

const step = (value: number, table: [number, number][]) =>
  table.find(([limit]) => value <= limit)?.[1] ?? 0

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`

/** 0–100. No peer dependencies is worth the most: a peer is a version
 * contract the adding project must keep forever. */
export const score = (f: Facts, now = new Date()): { total: number; parts: Part[] } => {
  const required = f.peers.filter((p) => !f.optionalPeers.includes(p))
  const months = (now.getTime() - new Date(f.modified).getTime()) / (30 * 24 * 3600 * 1000)
  const parts: Part[] = [
    {
      label: "peer deps",
      max: 25,
      points: f.peers.length === 0 ? 25 : required.length === 0 ? 20 : step(required.length, [[1, 10], [2, 5]]),
      detail: f.peers.length === 0 ? "none" : `${required.length} required, ${f.peers.length - required.length} optional: ${f.peers.join(", ")}`,
    },
    {
      label: "transitive deps",
      max: 20,
      points: step(f.transitive.length, [[0, 20], [3, 16], [10, 10], [30, 5]]),
      detail: `${f.transitive.length}`,
    },
    {
      label: "install size",
      max: 15,
      points: step(f.installBytes, [[50e3, 15], [200e3, 11], [1e6, 6], [5e6, 2]]),
      detail: kb(f.installBytes),
    },
    {
      label: "install scripts",
      max: 10,
      points: f.installScripts.length === 0 ? 10 : 0,
      detail: f.installScripts.length === 0 ? "none" : f.installScripts.join(", "),
    },
    {
      label: "maintenance",
      max: 10,
      points: f.deprecated ? 0 : step(months, [[12, 10], [24, 6], [48, 3]]),
      detail: f.deprecated ? `deprecated: ${f.deprecated}` : `last publish ${f.modified.slice(0, 10)}`,
    },
    {
      label: "ESM + types",
      max: 10,
      points: (f.esm ? 5 : 0) + (f.types ? 5 : 0),
      detail: `${f.esm ? "ESM" : "CJS only"}, ${f.types ? "types bundled" : "no bundled types"}`,
    },
    {
      label: "trust",
      max: 10,
      points: (f.provenance ? 5 : 0) + step(-f.maintainers, [[-2, 5], [-1, 2]]),
      detail: `${f.provenance ? "provenance" : "no provenance"}, ${f.maintainers} maintainer${f.maintainers === 1 ? "" : "s"}`,
    },
  ]
  return { total: parts.reduce((sum, p) => sum + p.points, 0), parts }
}

/** A known replacement outranks any score: the ladder comes first. */
export const verdict = (total: number, replacement: Replacement | null = null) =>
  replacement?.native ? `do not add: use ${replacement.native}`
  : replacement?.lighter ? `prefer ${replacement.lighter}`
  : total >= 80 ? "acceptable, if nothing on the ladder does the job"
  : total >= 60 ? "needs a written reason; look for a lighter option first"
  : "write it in-house or pick another package"

// ---- reading the registry ---------------------------------------------

// npm's rules: lowercase, URL-safe, optional @scope/.
const NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/

export const validName = (name: string) => NAME.test(name) && name.length <= 214

export type Fetcher = (url: string, accept?: string) => Promise<Result<any>>

const REGISTRY = "https://registry.npmjs.org"

export const fetchJson: Fetcher = async (url, accept = "application/json") => {
  try {
    const res = await fetch(url, { headers: { accept }, signal: AbortSignal.timeout(15_000) })
    return res.ok ? { data: await res.json(), error: null } : { data: null, error: `${res.status} ${url}` }
  } catch (error) {
    return { data: null, error: `${url}: ${String(error)}` }
  }
}

const urlFor = (name: string, tail = "") => `${REGISTRY}/${name.replace("/", "%2f")}${tail}`

/** The version `latest` points to, from the short metadata document. */
const latestOf = (doc: any) => doc?.versions?.[doc?.["dist-tags"]?.latest]

const TREE_LIMIT = 400

/**
 * Collects the facts for one package. The tree walk takes the latest version
 * of each dependency instead of matching ranges, so counts are close, not exact.
 */
export const facts = async (name: string, get: Fetcher = fetchJson): Promise<Result<Facts>> => {
  if (!validName(name)) {
    return { data: null, error: `not a valid npm package name: ${name}` }
  }
  const [manifest, short] = await Promise.all([
    get(urlFor(name, "/latest")),
    get(urlFor(name), "application/vnd.npm.install-v1+json"),
  ])
  if (manifest.error !== null || short.error !== null) {
    return { data: null, error: manifest.error ?? short.error ?? "unknown error" }
  }
  const m = manifest.data
  // ponytail: latest-of-each walk, capped; a lockfile-accurate tree would
  // need semver range matching.
  const seen = new Map<string, any>()
  let level = Object.keys(m.dependencies ?? {})
  while (level.length > 0 && seen.size < TREE_LIMIT) {
    const fresh = level.filter((d) => !seen.has(d) && validName(d)).slice(0, TREE_LIMIT - seen.size)
    const docs = await Promise.all(fresh.map((d) => get(urlFor(d), "application/vnd.npm.install-v1+json")))
    const next: string[] = []
    for (const [i, d] of fresh.entries()) {
      const v = latestOf(docs[i].data)
      seen.set(d, v ?? null)
      next.push(...Object.keys(v?.dependencies ?? {}))
    }
    level = next
  }
  const tree = [...seen.entries()]
  const exp = JSON.stringify(m.exports ?? {})
  return {
    data: {
      name,
      version: m.version,
      peers: Object.keys(m.peerDependencies ?? {}),
      optionalPeers: Object.entries(m.peerDependenciesMeta ?? {}).filter(([, v]: [string, any]) => v?.optional).map(([k]) => k),
      transitive: tree.map(([d]) => d),
      installBytes: (m.dist?.unpackedSize ?? 0) + tree.reduce((sum, [, v]) => sum + (v?.dist?.unpackedSize ?? 0), 0),
      installScripts: [
        ...(["preinstall", "install", "postinstall"].some((s) => m.scripts?.[s]) ? [name] : []),
        ...tree.filter(([, v]) => v?.hasInstallScript).map(([d]) => d),
      ],
      modified: short.data.modified ?? new Date(0).toISOString(),
      deprecated: typeof m.deprecated === "string" ? m.deprecated : null,
      esm: m.type === "module" || typeof m.module === "string" || /"import"/.test(exp),
      types: typeof (m.types ?? m.typings) === "string" || /"types"/.test(exp),
      provenance: Boolean(m.dist?.attestations?.provenance),
      maintainers: Array.isArray(m.maintainers) ? m.maintainers.length : 0,
    },
    error: null,
  }
}

// ---- the audit --------------------------------------------------------

export type Finding = { name: string; runtime: boolean; replacement: Replacement }
export type Overlap = { job: string; names: string[] }

/** Local, git and workspace specs are not on the registry; never send them. */
const LOCAL_SPEC = /^(?:workspace:|file:|link:|portal:|git|github:|https?:)/

export const audit = (pkg: any) => {
  const runtime = Object.entries({ ...pkg.dependencies, ...pkg.optionalDependencies } as Record<string, string>)
  const dev = Object.entries((pkg.devDependencies ?? {}) as Record<string, string>)
  const all = [...runtime.map(([n, v]) => ({ n, v, runtime: true })), ...dev.map(([n, v]) => ({ n, v, runtime: false }))]
  const names = new Set(all.map((d) => d.n))
  const findings: Finding[] = all.flatMap(({ n, runtime }) => {
    const replacement = replacementFor(n)
    return replacement ? [{ name: n, runtime, replacement }] : []
  })
  const overlaps: Overlap[] = Object.entries(OVERLAPS)
    .map(([job, group]) => ({ job, names: group.filter((n) => names.has(n)) }))
    .filter((o) => o.names.length > 1)
  const scorable = runtime.filter(([n, v]) => !LOCAL_SPEC.test(String(v)) && validName(n)).map(([n]) => n)
  // Runtime findings first: they ship to users.
  return { findings: findings.toSorted((a, b) => Number(b.runtime) - Number(a.runtime)), overlaps, scorable }
}

// ---- the command line -------------------------------------------------

type Out = { data: unknown; text: string; failed?: boolean }

const usage = "usage: dep-guard score <pkg> | dep-guard audit [--score] [package.json]  [--json]"

const scoreText = (f: Facts, s: ReturnType<typeof score>) =>
  [
    `${f.name}@${f.version}  ${s.total}/100: ${verdict(s.total, replacementFor(f.name))}`,
    ...s.parts.map((p) => `  ${p.label.padEnd(16)}${String(p.points).padStart(3)}/${p.max}  ${p.detail}`),
    ...(replacementFor(f.name) ? [`  why: ${replacementFor(f.name)?.why}; lighter: ${replacementFor(f.name)?.lighter ?? "none listed"}`] : []),
  ].join("\n")

export const run = async (argv: string[], get: Fetcher = fetchJson): Promise<Out> => {
  const [cmd, ...rest] = argv.filter((a) => a !== "--json")
  if (cmd === "score" && rest[0]) {
    const f = await facts(rest[0], get)
    if (f.error !== null) {
      return { data: { error: f.error }, text: `dep-guard: ${f.error}`, failed: true }
    }
    const s = score(f.data)
    return { data: { ...f.data, score: s.total, parts: s.parts, replacement: replacementFor(rest[0]) }, text: scoreText(f.data, s) }
  }
  if (cmd === "audit") {
    const withScore = rest.includes("--score")
    const file = rest.find((a) => !a.startsWith("--")) ?? "package.json"
    let pkg: unknown
    try {
      pkg = JSON.parse(await readFile(file, "utf8"))
    } catch (error) {
      return { data: { error: String(error) }, text: `dep-guard: cannot read ${file}: ${String(error)}`, failed: true }
    }
    const a = audit(pkg)
    const scores = withScore
      ? await Promise.all(a.scorable.map(async (n) => {
          const f = await facts(n, get)
          return f.error === null ? { name: n, total: score(f.data).total, error: null } : { name: n, total: null, error: f.error }
        }))
      : []
    const text = [
      a.findings.length === 0 ? "replacements: none" : "replacements (runtime first):",
      ...a.findings.map((f) => `  ${f.runtime ? "runtime" : "dev    "}  ${f.name} → ${[f.replacement.native, f.replacement.lighter].filter(Boolean).join(", or ")}  (${f.replacement.why})`),
      a.overlaps.length === 0 ? "overlaps: none" : "overlaps (two packages for one job):",
      ...a.overlaps.map((o) => `  ${o.job}: ${o.names.join(", ")}`),
      ...(withScore
        ? ["scores (runtime deps, lowest first):", ...scores.toSorted((x, y) => (x.total ?? -1) - (y.total ?? -1)).map((s) => `  ${s.total === null ? "  ?" : String(s.total).padStart(3)}  ${s.name}${s.error ? `  (${s.error})` : ""}`)]
        : []),
    ].join("\n")
    return { data: { ...a, scores }, text }
  }
  return { data: { usage }, text: usage, failed: cmd !== "--help" && cmd !== "-h" }
}

// why: `import.meta.main` needs Node 24.2+; this check works from 22.18
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2)
  const out = await run(argv)
  console.log(argv.includes("--json") ? JSON.stringify(out.data, null, 2) : out.text)
  process.exitCode = out.failed ? 1 : 0
}
