#!/usr/bin/env node
/**
 * codemap: a compact map of a JS/TS repo, so an agent finds its way without
 * opening file after file. One file, Node built-ins only, no dependencies.
 * Runs on Node 22.18+ (TypeScript type stripping), Bun and Deno.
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

import { execFile } from "node:child_process"
import { readFileSync, realpathSync, statSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { dirname, extname, join, resolve as resolvePath, sep } from "node:path"
import { fileURLToPath } from "node:url"

// ---- the model --------------------------------------------------------

/** What one importer takes from one file: names, or "*" for everything. */
/** `typeOnly`: every import of the file is `import type` (erased at runtime). */
export type Use = { path: string; names: string[] | "*"; typeOnly?: true }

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

/**
 * Import cycles: strongly connected groups of two or more files (Tarjan),
 * over runtime imports only. `import type` is erased, so a loop closed by it
 * cannot fail at load time and is not reported.
 */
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
    for (const { path: w, typeOnly } of g.files.get(v)?.local ?? []) {
      if (typeOnly || !g.files.has(w)) {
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

// A string right after one of these is a module path, so it is kept.
const SPEC_BEFORE = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*$/

/**
 * The source with comments and string contents blanked to spaces, so code
 * quoted in a string or a comment is not read as code, and line starts stay
 * where they were. Module paths (`from "x"`, `import("x")`) are kept. With
 * `keepStrings`, every string is kept: for JSON. A quoted string ends at its
 * line end, so a quote in a regex literal cannot swallow the rest of the file.
 */
export const stripComments = (text: string, keepStrings = false) => {
  const parts: string[] = []
  let from = 0
  // why: a scanner has to look ahead and jump the index past what it read
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      const line = text[i + 1] === "/"
      const end = line ? text.indexOf("\n", i) : text.indexOf("*/", i + 2)
      const stop = end === -1 ? text.length : line ? end : end + 2
      parts.push(text.slice(from, i), text.slice(i, stop).replace(/[^\n]/g, " "))
      from = stop
      i = stop - 1
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1
      while (j < text.length && text[j] !== c && (c === "`" || text[j] !== "\n")) {
        j += text[j] === "\\" ? 2 : 1
      }
      if (!keepStrings && !SPEC_BEFORE.test(text.slice(Math.max(0, i - 12), i))) {
        parts.push(text.slice(from, i + 1), text.slice(i + 1, j).replace(/[^\n]/g, " "))
        from = j
      }
      i = j
    }
  }
  parts.push(text.slice(from))
  return parts.join("")
}

// `import x, { a, b as c } from "m"`, `import * as n from "m"`,
// `export { a } from "m"`, `export * from "m"`, with an optional `type`.
const STATIC =
  /\b(import|export)\s+(type\s+)?((?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+))\s*from\s*["']([^"']+)["']/g
const SIDE_EFFECT = /\bimport\s*["']([^"']+)["']/g
const DYNAMIC = /(?<![\w$.])(?:import|require)\s*\(\s*(["'`])([^"'`$]+)\1\s*\)/g
const TYPE_EXPORT = /^\s*export\s+(?:declare\s+)?(?:type|interface|enum)\s+([\w$]+)/gm

// Value exports. Each pattern's last group holds the name or the name list.
const EXPORTS: [RegExp, (m: RegExpMatchArray) => string[]][] = [
  [/\bexport\s+default\b/g, () => ["default"]],
  [
    /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|(?:abstract\s+)?class|const(?!\s+enum\b)|let|var)\s+([\w$]+)/g,
    (m) => [m[1]],
  ],
  // `export const { a, b: c, ...d } = …` and `export const [e, f] = …`
  [
    /\bexport\s+(?:const|let|var)\s*[{[]([^}\]]*)[}\]]/g,
    (m) => m[1].split(",").map((p) => p.split(":").at(-1)?.split("=")[0].replace("...", "").trim() ?? "").filter(Boolean),
  ],
  // `export { a, b as c }` with or without `from`; type-only names left out.
  [
    /\bexport\s*\{([^}]*)\}/g,
    (m) => m[1].split(",").map((p) => p.trim()).filter((p) => p && !/^type\s/.test(p)).map((p) => p.split(/\s+as\s+/).at(-1) ?? p),
  ],
  [/\bexport\s*\*\s*as\s+([\w$]+)/g, (m) => [m[1]]],
]

/** Value export names, in source order. */
export const valueExports = (code: string) =>
  EXPORTS.flatMap(([re, names]) => [...code.matchAll(re)].map((m) => ({ at: m.index, names: names(m) })))
    .toSorted((a, b) => a.at - b.at)
    .flatMap((e) => e.names)

/** `import("x")` and `require("x")` with a plain string path. */
export const dynamicSpecs = (code: string) => [...code.matchAll(DYNAMIC)].map((m) => m[2])

export type Ref = {
  spec: string
  names: string[] | "*"
  star: boolean
  /** `import type …`, or every named import marked `type`. */
  typeOnly?: true
}

/** Type-only when the keyword says so, or every braced name carries `type`. */
const isTypeOnly = (typeWord: string | undefined, clause: string) => {
  const parts =
    clause
      .match(/^\{([^}]*)\}$/)?.[1]
      ?.split(",")
      .map((p) => p.trim())
      .filter(Boolean) ?? []
  const allTyped =
    parts.length > 0 && parts.every((p) => p.startsWith("type "))
  return Boolean(typeWord) || allTyped
}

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
  for (const [, kind, typeWord, clause, spec] of text.matchAll(STATIC)) {
    const star = kind === "export" && clause.trim() === "*"
    refs.push({
      spec,
      names: star ? [] : parseClause(kind, clause),
      star,
      ...(isTypeOnly(typeWord, clause) ? { typeOnly: true as const } : {}),
    })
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

// ---- resolving imports ------------------------------------------------

type Result<T> = { data: T; error: null } | { data: null; error: unknown }

const EXTS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]
// TS lets `./x.js` name `./x.ts`, the way it will be after compiling.
const TS_FOR: Record<string, string[]> = { ".js": [".ts", ".tsx"], ".jsx": [".tsx"], ".mjs": [".mts"], ".cjs": [".cts"] }
// Package export conditions, in the spirit of a bundler. `types` is left
// out: it points at `.d.ts` files, which are not mapped.
const CONDITIONS = new Set(["source", "bun", "node", "import", "module", "require", "development", "default"])

const isFile = (p: string) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false
const isDir = (p: string) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false

/** The file a path names, with TS's extension and index rules. */
export const probe = (base: string): string | null => {
  const ext = extname(base)
  const hit = [
    base,
    ...EXTS.map((e) => base + e),
    ...(TS_FOR[ext] ?? []).map((e) => base.slice(0, -ext.length) + e),
    ...EXTS.map((e) => join(base, `index${e}`)),
  ].find(isFile)
  return hit ? realpathSync(hit) : null
}

/** JSON with comments and trailing commas, as tsconfig files allow. */
const readJsonc = (path: string): Result<Record<string, any>> => {
  try {
    const text = stripComments(readFileSync(path, "utf8"), true).replace(/,(\s*[}\]])/g, "$1")
    return { data: JSON.parse(text), error: null }
  } catch (error) {
    return { data: null, error }
  }
}

/** A package.json `exports` entry, conditions picked in author order. */
const pickTarget = (t: unknown): string | null => {
  if (typeof t === "string") {
    return t
  }
  for (const v of Array.isArray(t) ? t : Object.entries(t ?? {}).filter(([k]) => CONDITIONS.has(k)).map(([, v]) => v)) {
    const hit = pickTarget(v)
    if (hit) {
      return hit
    }
  }
  return null
}

/** The file `exports` maps a subpath (`.` or `./x`) to, `*` patterns too. */
export const exportTarget = (exports: unknown, sub: string): string | null => {
  const map = exports !== null && typeof exports === "object" && !Array.isArray(exports)
    ? (exports as Record<string, unknown>)
    : null
  if (!map || !Object.keys(map).some((k) => k.startsWith("."))) {
    return sub === "." ? pickTarget(exports) : null
  }
  if (Object.hasOwn(map, sub)) {
    return pickTarget(map[sub])
  }
  for (const [key, value] of Object.entries(map)) {
    const [pre, post] = key.split("*")
    if (post !== undefined && sub.startsWith(pre) && sub.endsWith(post) && sub.length >= key.length - 1) {
      return pickTarget(value)?.replace("*", sub.slice(pre.length, sub.length - post.length)) ?? null
    }
  }
  return null
}

type PathMap = { base: string; paths: Record<string, string[]> }
type Config = { baseUrl?: string; paths?: PathMap }

/**
 * A resolver for one repo: relative paths, tsconfig `paths` and `baseUrl`,
 * and packages (workspace packages through `exports` or `main`). Returns
 * the real path of the file, or of the package folder for an outside
 * package, which is all the caller needs to tell it is not local.
 */
export const makeResolver = (root: string) => {
  const configs = new Map<string, Config>()

  const readConfig = (file: string, seen: Set<string>): Config => {
    const json = seen.has(file) ? null : readJsonc(file).data
    if (!json) {
      return {}
    }
    seen.add(file)
    const dir = dirname(file)
    const opts = json.compilerOptions ?? {}
    const parents = [json.extends ?? []].flat()
      .filter((e: unknown): e is string => typeof e === "string" && e.startsWith("."))
      .map((e) => readConfig(resolvePath(dir, e.endsWith(".json") ? e : `${e}.json`), seen))
    const up: Config = Object.assign({}, ...parents)
    const baseUrl = typeof opts.baseUrl === "string" ? resolvePath(dir, opts.baseUrl) : up.baseUrl
    const paths = opts.paths
      ? { base: baseUrl ?? dir, paths: opts.paths }
      : up.paths && { base: baseUrl ?? up.paths.base, paths: up.paths.paths }
    return { baseUrl, paths }
  }

  /** The nearest tsconfig.json (or jsconfig.json) at or above `dir`. */
  const configFor = (dir: string): Config => {
    const cached = configs.get(dir)
    if (cached) {
      return cached
    }
    const file = ["tsconfig.json", "jsconfig.json"].map((n) => join(dir, n)).find(isFile)
    const parent = dirname(dir)
    const config = file
      ? readConfig(file, new Set())
      : dir === root || parent === dir ? {} : configFor(parent)
    configs.set(dir, config)
    return config
  }

  const viaPaths = (spec: string, { paths, baseUrl }: Config) => {
    const keys = Object.keys(paths?.paths ?? {})
      .filter((k) => {
        const [pre, post] = k.split("*")
        return post === undefined ? k === spec : spec.startsWith(pre) && spec.endsWith(post)
      })
      .toSorted((a, b) => b.length - a.length)
    for (const key of keys) {
      const [pre, post = ""] = key.split("*")
      const star = spec.slice(pre.length, spec.length - post.length)
      for (const target of paths?.paths[key] ?? []) {
        const hit = probe(resolvePath(paths?.base ?? root, target.replace("*", star)))
        if (hit) {
          return hit
        }
      }
    }
    return baseUrl ? probe(resolvePath(baseUrl, spec)) : null
  }

  const viaPackage = (spec: string, dir: string) => {
    const name = packageName(spec)
    let at = dir
    // why: walk up the way Node looks for node_modules
    while (!isDir(join(at, "node_modules", name))) {
      if (dirname(at) === at) {
        return null
      }
      at = dirname(at)
    }
    const pkgDir = realpathSync(join(at, "node_modules", name))
    if (!pkgDir.startsWith(`${root}/`) || pkgDir.includes("/node_modules/")) {
      return pkgDir
    }
    // A workspace package: find the file inside the repo.
    const pkg = readJsonc(join(pkgDir, "package.json")).data ?? {}
    const sub = `.${spec.slice(name.length)}`
    const target = pkg.exports !== undefined
      ? exportTarget(pkg.exports, sub)
      : sub === "." ? (pkg.module ?? pkg.main ?? "index") : sub
    return target ? probe(resolvePath(pkgDir, target)) : null
  }

  return (raw: string, dir: string): Result<string> => {
    // A bundler query (`./a.css?url`) or hash names the same file.
    const spec = raw.replace(/(?!^)[?#].*$/, "")
    const hit = spec.startsWith(".") || spec.startsWith("/")
      ? probe(resolvePath(dir, spec))
      : (viaPaths(spec, configFor(dir)) ?? viaPackage(spec, dir))
    return hit ? { data: hit, error: null } : { data: null, error: new Error(`cannot resolve ${raw} from ${dir}`) }
  }
}

// ---- reading the repo -------------------------------------------------

const SOURCE = /\.(?:[cm]?[jt]sx?)$/
// Generated, built or vendored code: mapping it only adds noise.
const SKIP =
  /(?:^|\/)(?:node_modules|dist|build|out|coverage|\.next|\.output|\.turbo|\.wrangler|paraglide|\.agents)\/|\.gen\.[cm]?[jt]sx?$|\.d\.ts$/

const sh = (cmd: string[], cwd: string) =>
  new Promise<string | null>((done) => {
    execFile(cmd[0], cmd.slice(1), { cwd, maxBuffer: 256 * 1024 * 1024 }, (error, stdout) =>
      done(error ? null : stdout)
    )
  })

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
    // Outside git: walk the folder; SKIP drops the usual heavy ones.
    (await readdir(root, { recursive: true })).map((p) => p.replaceAll(sep, "/"))
  return all.filter((p) => SOURCE.test(p) && !SKIP.test(p))
}

const scanFile = async (
  root: string,
  path: string,
  resolve: ReturnType<typeof makeResolver>
): Promise<FileInfo> => {
  const text = stripComments(await readFile(`${root}/${path}`, "utf8"))
  const dir = `${root}/${path.split("/").slice(0, -1).join("/")}`
  const byPath = new Map<string, Use>()
  const starFrom: string[] = []
  const external = new Set<string>()
  for (const ref of parseRefs(text, dynamicSpecs(text))) {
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
    // Type-only only while every import of this file so far is.
    const typeOnly =
      (prev ? prev.typeOnly === true : true) && ref.typeOnly === true
    byPath.set(target, {
      path: target,
      names,
      ...(typeOnly ? { typeOnly: true as const } : {}),
    })
  }
  return {
    path,
    exports: [...new Set([...valueExports(text), ...typeExports(text)])],
    starFrom,
    local: [...byPath.values()],
    external: [...external].toSorted(),
  }
}

export const load = async (cwd = process.cwd()) => {
  const root = await findRoot(cwd)
  const paths = await listFiles(root)
  const resolve = makeResolver(root)
  return { root, graph: buildGraph(await Promise.all(paths.map((p) => scanFile(root, p, resolve)))) }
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

// why: `import.meta.main` needs Node 24.2+; this check works from 22.18
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2)
  const out = await run(argv)
  console.log(argv.includes("--json") ? JSON.stringify(out.data, null, 2) : out.text)
}
