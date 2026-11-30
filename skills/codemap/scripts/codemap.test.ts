import assert from "node:assert/strict"
import { after, before, describe, test } from "node:test"
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  buildGraph,
  dynamicSpecs,
  exportTarget,
  stripComments,
  valueExports,
  cycles,
  deps,
  exportsOf,
  find,
  hubs,
  packageName,
  packages,
  parseClause,
  parseRefs,
  reach,
  run,
  tree,
  typeExports,
  unused,
} from "./codemap.ts"
import type { FileInfo, Use } from "./codemap.ts"

const file = (path: string, local: Use[] = [], more: Partial<FileInfo> = {}) =>
  ({ path, local, exports: [], starFrom: [], external: [], ...more }) satisfies FileInfo
const use = (path: string, names: Use["names"] = []) => ({ path, names })

describe("parsing", () => {
  test("parseClause reads default, named, renamed, type and namespace", () => {
    assert.deepEqual(parseClause("import", "React, { useState, type FC, a as b }"), [
      "default",
      "useState",
      "FC",
      "a",
    ])
    assert.deepEqual(parseClause("import", "* as path"), "*")
    assert.deepEqual(parseClause("export", "{ x as y }"), ["x"])
  })

  test("parseRefs finds static, re-export, star, side effect and dynamic", () => {
    const refs = parseRefs(
      [
        'import X, { a } from "./a"',
        'import type { T } from "./t"',
        'export * from "./star"',
        'export { b } from "./b"',
        'import "./side"',
        "export const later = 1 // no from here",
      ].join("\n"),
      ["./dyn"]
    )
    assert.deepEqual(refs, [
      { spec: "./a", names: ["default", "a"], star: false },
      { spec: "./t", names: ["T"], star: false, typeOnly: true },
      { spec: "./star", names: [], star: true },
      { spec: "./b", names: ["b"], star: false },
      { spec: "./side", names: [], star: false },
      { spec: "./dyn", names: "*", star: false },
    ])
  })

  test("stripComments blanks comments and strings, keeps module paths and line starts", () => {
    const code = stripComments('// import "./a"\nconst u = "http://x" /* import "./b" */\nimport "./c"\nconst s = \'export const fake = 1; import "./d"\'')
    assert.deepEqual(parseRefs(code, []).map((r) => r.spec), ["./c"])
    assert.deepEqual(valueExports(code), [])
    assert.doesNotMatch(code, /http/)
    assert.equal(code.split("\n").length, 4)
    assert.match(stripComments('{ "a": "b" // c\n}', true), /"b"/)
  })

  test("a quote in a regex literal does not hide the next line", () => {
    const code = stripComments('const q = /["\']/\nimport "./after"')
    assert.deepEqual(parseRefs(code, []).map((r) => r.spec), ["./after"])
  })

  test("valueExports reads every export form, in source order", () => {
    const code = [
      "export default function main() {}",
      "export async function load() {}",
      "export abstract class Shape {}",
      "export const one = 1, ignoredSecond = 2",
      "export const { a, b: renamed, ...rest } = obj",
      "export { x, y as why, type T }",
      'export { fromB } from "./b"',
      'export * as ns from "./ns"',
      "export const enum Skip { A }",
    ].join("\n")
    assert.deepEqual(valueExports(code), ["default", "load", "Shape", "one", "a", "renamed", "rest", "x", "why", "fromB", "ns"])
  })

  test("dynamicSpecs reads import() and require() with plain strings only", () => {
    assert.deepEqual(dynamicSpecs('import("./a"); require(\'./b\'); x.require("./no"); import(`./${n}`); import.meta.url'), ["./a", "./b"])
  })

  test("exportTarget follows subpaths, patterns and conditions", () => {
    assert.equal(exportTarget("./main.js", "."), "./main.js")
    assert.equal(exportTarget({ types: "./i.d.ts", import: "./i.js" }, "."), "./i.js")
    const map = { ".": { default: "./src/index.ts" }, "./ui/*": "./src/ui/*.tsx", "./x": null }
    assert.equal(exportTarget(map, "."), "./src/index.ts")
    assert.equal(exportTarget(map, "./ui/button"), "./src/ui/button.tsx")
    assert.equal(exportTarget(map, "./x"), null)
    assert.equal(exportTarget(map, "./missing"), null)
  })

  test("typeExports and packageName", () => {
    assert.deepEqual(typeExports("export type A = 1\nexport interface B {}\nexport declare enum C {}"), ["A", "B", "C"])
    assert.deepEqual(packageName("@scope/pkg/deep/x"), "@scope/pkg")
    assert.deepEqual(packageName("react-dom/client"), "react-dom")
    assert.deepEqual(packageName("node:fs"), "node:fs")
  })
})

// a ← b ← c, a ← d, a test imports a, index re-exports a whole.
const g = buildGraph([
  file("src/a.ts", [], { exports: ["useA", "TypeA", "spare"], external: ["react"] }),
  file("src/b.ts", [use("src/a.ts", ["useA"])], { external: ["react", "zod"] }),
  file("src/c.ts", [use("src/b.ts", ["default"])]),
  file("src/d.ts", [use("src/a.ts", ["TypeA"])], { exports: ["Dee"] }),
  file("src/a.test.ts", [use("src/a.ts", ["useA"])]),
  file("src/index.ts", [use("src/a.ts", "*")], { starFrom: ["src/a.ts"] }),
])

describe("graph", () => {
  test("hubs count importers, tests left out", () => {
    assert.deepEqual(hubs(g, 1), [{ path: "src/a.ts", count: 3 }])
  })

  test("reach and deps walk nearest first", () => {
    assert.deepEqual(reach(g, "src/a.ts"), ["src/b.ts", "src/d.ts", "src/a.test.ts", "src/index.ts", "src/c.ts"])
    assert.deepEqual(deps(g, "src/c.ts"), ["src/b.ts", "src/a.ts"])
  })

  test("export * is followed to the source", () => {
    assert.deepEqual(exportsOf(g, "src/index.ts"), ["useA", "TypeA", "spare"])
  })

  test("find matches paths and export names", () => {
    assert.deepEqual(find(g, "dee"), [{ path: "src/d.ts", names: ["Dee"] }])
  })

  test("unused: a star import counts as using everything", () => {
    assert.deepEqual(unused(g), [])
    const noStar = buildGraph([...g.files.values()].filter((f) => f.path !== "src/index.ts"))
    assert.deepEqual(unused(noStar), [{ path: "src/a.ts", names: ["spare"] }])
  })

  test("cycles finds a loop and nothing else", () => {
    assert.deepEqual(cycles(g), [])
    const loop = buildGraph([
      file("x.ts", [use("y.ts")]),
      file("y.ts", [use("z.ts")]),
      file("z.ts", [use("x.ts")]),
      file("w.ts", [use("x.ts")]),
    ])
    assert.deepEqual(cycles(loop), [["x.ts", "y.ts", "z.ts"]])
    // A loop closed by `import type` is erased at runtime: not a cycle.
    const typed = buildGraph([
      file("app.ts", [use("routes.ts")]),
      file("routes.ts", [{ path: "app.ts", names: ["App"], typeOnly: true }]),
    ])
    assert.deepEqual(cycles(typed), [])
  })

  test("tree and packages", () => {
    assert.deepEqual(tree(g, 1), [{ dir: "src", files: 6, hub: { name: "a.ts", count: 4 } }])
    assert.deepEqual(packages(g), [
      { pkg: "react", files: 2 },
      { pkg: "zod", files: 1 },
    ])
  })
})

describe("run on a real folder (no git)", () => {
  let dir = ""
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "codemap-"))
    await mkdir(join(dir, "src/ui"), { recursive: true })
    await mkdir(join(dir, "node_modules/skip"), { recursive: true })
    await writeFile(join(dir, "src/ui/button.tsx"), "export function Button() { return null }\nexport const unusedThing = 1\n")
    await writeFile(join(dir, "src/ui/index.ts"), 'export * from "./button"\n')
    await writeFile(join(dir, "src/page.tsx"), 'import { Button } from "./ui"\nimport { z } from "zod"\nexport default () => Button\n')
    await writeFile(join(dir, "node_modules/skip/index.js"), "export const x = 1\n")
    // tsconfig paths (with comments), `.js` naming a `.ts` file, a workspace
    // package linked into node_modules, and a commented-out import.
    await writeFile(join(dir, "tsconfig.json"), '{\n  // jsonc\n  "compilerOptions": { "paths": { "@/*": ["./src/*"] }, },\n}\n')
    await mkdir(join(dir, "packages/kit/src"), { recursive: true })
    await writeFile(join(dir, "packages/kit/package.json"), '{ "name": "@me/kit", "exports": { ".": { "types": "./dist/i.d.ts", "default": "./src/index.ts" } } }')
    await writeFile(join(dir, "packages/kit/src/index.ts"), "export const kit = 1\n")
    await mkdir(join(dir, "node_modules/@me"), { recursive: true })
    await symlink(join(dir, "packages/kit"), join(dir, "node_modules/@me/kit"))
    await writeFile(join(dir, "src/util.ts"), "export const util = 1\n")
    await writeFile(
      join(dir, "src/app.ts"),
      'import { Button } from "@/ui"\nimport { util } from "./util.js?raw"\nimport { kit } from "@me/kit"\n// import "./page"\nexport const app = [Button, util, kit]\n'
    )
  })
  after(() => rm(dir, { recursive: true, force: true }))

  test("maps files, resolves index re-exports, skips node_modules", async () => {
    const out = await run(["--json"], dir)
    assert.partialDeepStrictEqual(out.data, { files: 6 })
    const page = await run(["src/page.tsx"], dir)
    assert.partialDeepStrictEqual(page.data, { imports: ["src/ui/index.ts"], packages: ["zod"] })
    const index = await run(["src/ui/index.ts"], dir)
    assert.partialDeepStrictEqual(index.data, { exports: ["Button", "unusedThing"] })
  })

  test("resolves tsconfig paths, .js to .ts and workspace packages", async () => {
    const app = await run(["src/app.ts"], dir)
    assert.partialDeepStrictEqual(app.data, {
      imports: ["packages/kit/src/index.ts", "src/ui/index.ts", "src/util.ts"],
      packages: [],
    })
    const page = await run(["src/page.tsx"], dir)
    assert.partialDeepStrictEqual(page.data, { importedBy: [] })
  })

  test("an unknown file says so instead of failing", async () => {
    const out = await run(["src/nope.ts"], dir)
    assert.match(out.text, /not a mapped source file/)
  })
})
