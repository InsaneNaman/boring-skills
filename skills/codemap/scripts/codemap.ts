#!/usr/bin/env bun
/**
 * codemap: a compact map of a JS/TS repo, so an agent finds its way without
 * opening file after file. One file, Bun only, no dependencies.
 *
 *   codemap                      tree by folder, with hub files
 *   codemap <file>               exports, imports and importers of one file
 *   codemap --importers <file>   what imports it, directly and through others
 *   codemap --deps <file>        what it pulls in, directly and through others
 *   codemap --find <text>        files and export names that hold the text
 *   codemap --diff [ref]         changed files and everything they reach
 *   codemap --hubs [n]           the most imported files
 *   codemap --cycles             import cycles
 *   codemap --unused             exports no file imports
 *   codemap --packages           outside packages and how many files use each
 *
 * Options: --json (machine output), --depth <n> (tree), --focus <dir>.
 * Paths in and out are relative to the repo root (git's top level, or the
 * current folder outside git).
 */

import { realpathSync } from "node:fs"

// ---- the model --------------------------------------------------------

/** What one importer takes from one file: names, or "*" for everything. */
export type Use = { path: string; names: string[] | "*" }

export type FileInfo = {
  path: string
  exports: string[]
  /** Local files whose exports this file re-exports whole (`export *`). */
  starFrom: string[]
  local: Use[]
  /** Outside package names (`react`, `@scope/pkg`). */
  external: string[]
}

export type Graph = {
  files: Map<string, FileInfo>
  /** file → the files that import it */
  importers: Map<string, Set<string>>
}

export const buildGraph = (infos: readonly FileInfo[]): Graph => {
  const files = new Map(infos.map((f) => [f.path, f]))
  const importers = new Map<string, Set<string>>()
  for (const f of infos) {
    for (const use of f.local) {
      const set = importers.get(use.path) ?? new Set<string>()
      set.add(f.path)
      importers.set(use.path, set)
    }
  }
  return { files, importers }
}

const TEST = /\.(?:test|spec|dbtest|workerd-test)\.[cm]?[jt]sx?$/
export const isTest = (p: string) => TEST.test(p)

/** A file's exports, with `export *` followed to the source. */
export const exportsOf = (
  g: Graph,
  path: string,
  seen = new Set<string>()
): string[] => {
  const f = g.files.get(path)
  if (!f || seen.has(path)) {
    return []
  }
  seen.add(path)
  const star = f.starFrom.flatMap((p) => exportsOf(g, p, seen))
  return [...new Set([...f.exports, ...star.filter((n) => n !== "default")])]
}

/** Breadth first over `next`, nearest first, start excluded. */
const walk = (start: string, next: (p: string) => Iterable<string>) => {
  const seen = new Set([start])
  const queue = [start]
  // why: a queue read by index keeps the walk O(n) without shift()
  for (let i = 0; i < queue.length; i++) {
    for (const p of next(queue[i])) {
      if (!seen.has(p)) {
        seen.add(p)
        queue.push(p)
      }
    }
  }
  return queue.slice(1)
}

/** Everything that reaches `path` through imports. */
export const reach = (g: Graph, path: string) =>
  walk(path, (p) => g.importers.get(p) ?? [])

/** Everything `path` pulls in through imports. */
export const deps = (g: Graph, path: string) =>
  walk(path, (p) => (g.files.get(p)?.local ?? []).map((u) => u.path))

/** Most imported first. Tests import everything, so they do not count. */
export const hubs = (g: Graph, n: number) =>
  [...g.importers]
    .filter(([path]) => g.files.has(path))
    .map(([path, by]) => ({
      path,
      count: [...by].filter((p) => !isTest(p)).length,
    }))
    .filter((h) => h.count > 0)
    .toSorted((a, b) => b.count - a.count || a.path.localeCompare(b.path))
    .slice(0, n)

/** Folders down to `depth`, each with its file count and busiest file. */
export const tree = (g: Graph, depth: number, focus = "") =>
  Object.entries(
    Object.groupBy(
      [...g.files.keys()].filter((p) => p.startsWith(focus)),
      (p) => p.split("/").slice(0, -1).slice(0, depth).join("/") || "."
    )
  )
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([dir, paths = []]) => {
      const count = (p: string) => g.importers.get(p)?.size ?? 0
      const top = paths.toSorted((a, b) => count(b) - count(a))[0]
      const name = top.slice(dir === "." ? 0 : dir.length + 1)
      return { dir, files: paths.length, hub: count(top) >= 3 ? { name, count: count(top) } : null }
    })

/** Files whose path, or an export name, holds `text` (case ignored). */
export const find = (g: Graph, text: string) => {
  const q = text.toLowerCase()
  return [...g.files.keys()].flatMap((path) => {
    const names = exportsOf(g, path).filter((e) => e.toLowerCase().includes(q))
    return path.toLowerCase().includes(q) || names.length > 0
      ? [{ path, names }]
      : []
  })
}

/** Import cycles: strongly connected groups of two or more files (Tarjan). */
export const cycles = (g: Graph) => {
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const out: string[][] = []
  const visit = (v: string) => {
    index.set(v, index.size)
    low.set(v, index.get(v) ?? 0)
    stack.push(v)
    onStack.add(v)
    for (const { path: w } of g.files.get(v)?.local ?? []) {
      if (!g.files.has(w)) {
        continue
      }
      if (!index.has(w)) {
        visit(w)
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0))
      }
    }
    if (low.get(v) === index.get(v)) {
      const group: string[] = []
      let w: string | undefined
      do {
        w = stack.pop()
        if (w !== undefined) {
          onStack.delete(w)
          group.push(w)
        }
      } while (w !== undefined && w !== v)
      if (group.length > 1) {
        out.push(group.toSorted())
      }
    }
  }
  // ponytail: recursive Tarjan; a repo with import chains thousands deep
  // would need the iterative form.
  for (const v of g.files.keys()) {
    if (!index.has(v)) {
      visit(v)
    }
  }
  return out
}

/**
 * Exports nothing imports, in files that something does import. Files with
 * no importers are entry points (routes, scripts, configs) whose exports a
 * framework reads, so they are left out rather than flagged.
 */
export const unused = (g: Graph) =>
  [...g.files.values()].flatMap((f) => {
    const by = [...(g.importers.get(f.path) ?? [])]
    if (by.length === 0) {
      return []
    }
    const used = new Set<string>()
    for (const p of by) {
      for (const u of g.files.get(p)?.local ?? []) {
        if (u.path !== f.path) {
          continue
        }
        if (u.names === "*") {
          return []
        }
        for (const n of u.names) used.add(n)
      }
    }
    const names = f.exports.filter((n) => !used.has(n))
    return names.length > 0 ? [{ path: f.path, names }] : []
  })

/** Outside packages, most used first. */
export const packages = (g: Graph) =>
  Object.entries(
    Object.groupBy(
      [...g.files.values()].flatMap((f) => f.external.map((pkg) => ({ pkg, path: f.path }))),
      (e) => e.pkg
    )
  )
    .map(([pkg, uses = []]) => ({ pkg, files: uses.length }))
    .toSorted((a, b) => b.files - a.files || a.pkg.localeCompare(b.pkg))

// ---- reading source ---------------------------------------------------

// `import x, { a, b as c } from "m"`, `import * as n from "m"`,
// `export { a } from "m"`, `export * from "m"`, with an optional `type`.
const STATIC =
  /\b(import|export)\s+(type\s+)?((?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+))\s*from\s*["']([^"']+)["']/g
const SIDE_EFFECT = /\bimport\s*["']([^"']+)["']/g
const TYPE_EXPORT = /^\s*export\s+(?:declare\s+)?(?:type|interface|enum)\s+([\w$]+)/gm

export type Ref = { spec: string; names: string[] | "*"; star: boolean }

/** The names a static import or re-export takes from its module. */
export const parseClause = (kind: string, clause: string): Ref["names"] => {
  if (/^\*\s+as\s/.test(clause)) {
    return "*"
  }
  const names: string[] = []
  const brace = clause.match(/\{([^}]*)\}/)
  const head = clause.replace(/\{[^}]*\}/, "").replace(/,/g, "").trim()
  if (kind === "import" && head) {
    names.push("default")
  }
  for (const part of brace?.[1].split(",") ?? []) {
    const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]
    if (name) {
      names.push(name)
    }
  }
  return names
}

/** Every module reference in a source file, with the names it takes. */
export const parseRefs = (text: string, dynamic: string[]): Ref[] => {
  const refs: Ref[] = []
  for (const [, kind, , clause, spec] of text.matchAll(STATIC)) {
    const star = kind === "export" && clause.trim() === "*"
    refs.push({ spec, names: star ? [] : parseClause(kind, clause), star })
  }
  for (const [, spec] of text.matchAll(SIDE_EFFECT)) {
    refs.push({ spec, names: [], star: false })
  }
  // A dynamic import or require can read anything.
  for (const spec of dynamic) {
    refs.push({ spec, names: "*", star: false })
  }
  return refs
}

export const typeExports = (text: string) =>
  [...text.matchAll(TYPE_EXPORT)].map(([, name]) => name)

/** `@scope/pkg/deep` → `@scope/pkg`; `pkg/deep` → `pkg`; `node:fs` stays. */
export const packageName = (spec: string) =>
  spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/")

// ---- reading the repo -------------------------------------------------

const SOURCE = /\.(?:[cm]?[jt]sx?)$/
// Generated, built or vendored code: mapping it only adds noise.
const SKIP =
  /(?:^|\/)(?:node_modules|dist|build|out|coverage|\.next|\.output|\.turbo|\.wrangler|paraglide|\.agents)\/|\.gen\.[cm]?[jt]sx?$|\.d\.ts$/

const sh = async (cmd: string[], cwd: string) => {
  const p = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "ignore" })
  const text = await new Response(p.stdout).text()
  return (await p.exited) === 0 ? text : null
}

// The real path: the resolver returns real paths (macOS /var is
// /private/var), and a root under a symlink would match none of them.
const findRoot = async (cwd: string) =>
  realpathSync((await sh(["git", "rev-parse", "--show-toplevel"], cwd))?.trim() ?? cwd)

const listFiles = async (root: string) => {
  const git = await sh(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
    root
  )
  const all =
    git?.split("\n") ??
    // Outside git: walk the folder, skipping the usual heavy ones.
    (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: root })))
  return all.filter((p) => SOURCE.test(p) && !SKIP.test(p))
}

/** Bun.resolveSync throws on a miss; this is the one place that catches. */
const resolve = (spec: string, dir: string) => {
  try {
    return { data: Bun.resolveSync(spec, dir), error: null }
  } catch (error) {
    return { data: null, error }
  }
}

const scanFile = async (root: string, path: string): Promise<FileInfo> => {
  const text = await Bun.file(`${root}/${path}`).text()
  const loader = /x$/.test(path) ? "tsx" : "ts"
  const scanned = new Bun.Transpiler({ loader }).scan(text)
  const dynamic = scanned.imports
    .filter((i) => i.kind === "dynamic-import" || i.kind === "require-call")
    .map((i) => i.path)
  const dir = `${root}/${path.split("/").slice(0, -1).join("/")}`
  const byPath = new Map<string, Use>()
  const starFrom: string[] = []
  const external = new Set<string>()
  for (const ref of parseRefs(text, dynamic)) {
    const hit = resolve(ref.spec, dir)
    const local =
      hit.data !== null &&
      hit.data.startsWith(`${root}/`) &&
      !hit.data.includes("/node_modules/")
    if (!local) {
      if (!ref.spec.startsWith(".")) {
        external.add(packageName(ref.spec))
      }
      continue
    }
    const target = hit.data.slice(root.length + 1)
    if (ref.star) {
      starFrom.push(target)
    }
    const prev = byPath.get(target)
    const names =
      prev?.names === "*" || ref.names === "*" || ref.star
        ? "*"
        : [...new Set([...(prev?.names ?? []), ...ref.names])]
    byPath.set(target, { path: target, names })
  }
  return {
    path,
    exports: [...new Set([...scanned.exports, ...typeExports(text)])],
    starFrom,
    local: [...byPath.values()],
    external: [...external].toSorted(),
  }
}

export const load = async (cwd = process.cwd()) => {
  const root = await findRoot(cwd)
  const paths = await listFiles(root)
  return { root, graph: buildGraph(await Promise.all(paths.map((p) => scanFile(root, p)))) }
}

const changed = async (root: string, ref: string) => {
  const diff = (await sh(["git", "diff", "--name-only", ref], root)) ?? ""
  const fresh =
    (await sh(["git", "ls-files", "--others", "--exclude-standard"], root)) ?? ""
  return [...new Set(`${diff}\n${fresh}`.split("\n"))].filter(Boolean)
}

// ---- the command line -------------------------------------------------

type Out = { data: unknown; text: string }

const lines = (label: string, items: readonly string[]) =>
  items.length === 0
    ? `${label}: none`
    : [`${label} (${items.length}):`, ...items.map((i) => `  ${i}`)].join("\n")

const short = (items: readonly string[], n = 8) =>
  items.slice(0, n).join(", ") + (items.length > n ? `, … ${items.length - n} more` : "")

/** Accepts a path from the repo root or from the current folder. */
const locate = (g: Graph, root: string, arg: string) => {
  const fromCwd = `${process.cwd()}/${arg}`.slice(root.length + 1)
  return [arg, fromCwd, arg.replace(/^\.\//, "")].find((p) => g.files.has(p)) ?? null
}

const describe = (g: Graph, path: string): Out => {
  const f = g.files.get(path)
  const data = {
    path,
    exports: exportsOf(g, path),
    imports: f?.local.map((u) => u.path).toSorted() ?? [],
    packages: f?.external ?? [],
    importedBy: [...(g.importers.get(path) ?? [])].toSorted(),
  }
  return {
    data,
    text: [
      path,
      lines("exports", data.exports),
      lines("imports", data.imports),
      `packages: ${data.packages.join(", ") || "none"}`,
      lines("imported by", data.importedBy),
    ].join("\n"),
  }
}

const near = (g: Graph, path: string, direct: string[], all: string[]): Out => {
  const through = all.filter((p) => !direct.includes(p))
  return {
    data: { path, direct, through },
    text: [lines("direct", direct), lines("through others", through)].join("\n"),
  }
}

const usage = `usage: codemap [<file> | --importers <file> | --deps <file> | --find <text>
               | --diff [ref] | --hubs [n] | --cycles | --unused | --packages]
               [--json] [--depth <n>] [--focus <dir>]`

export const run = async (argv: string[], cwd = process.cwd()): Promise<Out> => {
  const flag = (name: string) => {
    const i = argv.indexOf(name)
    return i === -1 ? undefined : (argv[i + 1] ?? "")
  }
  const has = (name: string) => argv.includes(name)
  const { root, graph: g } = await load(cwd)
  const focus = flag("--focus")?.replace(/\/?$/, "/") ?? ""
  const need = (name: string) => {
    const arg = flag(name)
    return arg ? locate(g, root, arg) : null
  }

  if (has("--help") || has("-h")) {
    return { data: { usage }, text: usage }
  }
  if (has("--importers") || has("--deps")) {
    const name = has("--importers") ? "--importers" : "--deps"
    const path = need(name)
    if (!path) {
      return { data: { error: "not a mapped file" }, text: `codemap: ${flag(name) || "a file"} is not a mapped source file` }
    }
    if (name === "--importers") {
      return near(g, path, [...(g.importers.get(path) ?? [])].toSorted(), reach(g, path))
    }
    const direct = (g.files.get(path)?.local ?? []).map((u) => u.path).toSorted()
    return near(g, path, direct, deps(g, path))
  }
  if (has("--find")) {
    const found = find(g, flag("--find") ?? "")
    return {
      data: found,
      text: found.map((r) => (r.names.length ? `${r.path}  [${r.names.join(", ")}]` : r.path)).join("\n") || "no match",
    }
  }
  if (has("--diff")) {
    const ref = flag("--diff")
    const files = (await changed(root, ref && !ref.startsWith("--") ? ref : "HEAD")).filter((p) => g.files.has(p))
    const rows = files.map((path) => ({ path, reaches: reach(g, path) }))
    const leaves = rows.filter((r) => r.reaches.length === 0).map((r) => r.path)
    const text = [
      ...rows.filter((r) => r.reaches.length > 0).map((r) => `${r.path}  → reaches ${r.reaches.length}: ${short(r.reaches)}`),
      leaves.length ? `nothing imports (${leaves.length}): ${short(leaves, 20)}` : "",
    ].filter(Boolean).join("\n")
    return { data: rows, text: text || "no changed source files" }
  }
  if (has("--hubs")) {
    const top = hubs(g, Number(flag("--hubs")) || 15)
    return { data: top, text: top.map((h) => `←${String(h.count).padStart(3)}  ${h.path}`).join("\n") }
  }
  if (has("--cycles")) {
    const found = cycles(g)
    return {
      data: found,
      text: found.length === 0 ? "no import cycles" : found.map((c) => `cycle (${c.length}): ${c.join(" → ")}`).join("\n"),
    }
  }
  if (has("--unused")) {
    const found = unused(g).filter((u) => u.path.startsWith(focus))
    return {
      data: found,
      text: found.length === 0
        ? "every export of an imported file is used"
        : [...found.map((u) => `${u.path}  [${u.names.join(", ")}]`), "", "Check before deleting: a framework or a dynamic import may read these by name."].join("\n"),
    }
  }
  if (has("--packages")) {
    const list = packages(g)
    return { data: list, text: list.map((p) => `${String(p.files).padStart(4)}  ${p.pkg}`).join("\n") }
  }

  const positional = argv.find((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"))
  if (positional) {
    const path = locate(g, root, positional)
    return path
      ? describe(g, path)
      : { data: { error: "not a mapped file" }, text: `codemap: ${positional} is not a mapped source file\n${usage}` }
  }

  const rows = tree(g, Number(flag("--depth")) || 4, focus)
  const top = hubs(g, 10).filter((h) => h.path.startsWith(focus))
  return {
    data: { root, files: g.files.size, tree: rows, hubs: top },
    text: [
      `${g.files.size} source files. ⭐ file ←N: the folder's most imported file, imported by N.`,
      ...rows.map((r) => `${r.dir}/ (${r.files})${r.hub ? `  ⭐ ${r.hub.name} ←${r.hub.count}` : ""}`),
      "",
      "Hubs:",
      ...top.map((h) => `  ←${h.count}  ${h.path}`),
    ].join("\n"),
  }
}

if (import.meta.main) {
  const argv = Bun.argv.slice(2)
  const out = await run(argv)
  console.log(argv.includes("--json") ? JSON.stringify(out.data, null, 2) : out.text)
}
