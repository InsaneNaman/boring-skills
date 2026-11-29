import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  buildGraph,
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
} from "./codemap"
import type { FileInfo, Use } from "./codemap"

const file = (path: string, local: Use[] = [], more: Partial<FileInfo> = {}) =>
  ({ path, local, exports: [], starFrom: [], external: [], ...more }) satisfies FileInfo
const use = (path: string, names: Use["names"] = []) => ({ path, names })

describe("parsing", () => {
  test("parseClause reads default, named, renamed, type and namespace", () => {
    expect(parseClause("import", "React, { useState, type FC, a as b }")).toEqual([
      "default",
      "useState",
      "FC",
      "a",
    ])
    expect(parseClause("import", "* as path")).toBe("*")
    expect(parseClause("export", "{ x as y }")).toEqual(["x"])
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
    expect(refs).toEqual([
      { spec: "./a", names: ["default", "a"], star: false },
      { spec: "./t", names: ["T"], star: false },
      { spec: "./star", names: [], star: true },
      { spec: "./b", names: ["b"], star: false },
      { spec: "./side", names: [], star: false },
      { spec: "./dyn", names: "*", star: false },
    ])
  })

  test("typeExports and packageName", () => {
    expect(typeExports("export type A = 1\nexport interface B {}\nexport declare enum C {}")).toEqual(["A", "B", "C"])
    expect(packageName("@scope/pkg/deep/x")).toBe("@scope/pkg")
    expect(packageName("react-dom/client")).toBe("react-dom")
    expect(packageName("node:fs")).toBe("node:fs")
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
    expect(hubs(g, 1)).toEqual([{ path: "src/a.ts", count: 3 }])
  })

  test("reach and deps walk nearest first", () => {
    expect(reach(g, "src/a.ts")).toEqual(["src/b.ts", "src/d.ts", "src/a.test.ts", "src/index.ts", "src/c.ts"])
    expect(deps(g, "src/c.ts")).toEqual(["src/b.ts", "src/a.ts"])
  })

  test("export * is followed to the source", () => {
    expect(exportsOf(g, "src/index.ts")).toEqual(["useA", "TypeA", "spare"])
  })

  test("find matches paths and export names", () => {
    expect(find(g, "dee")).toEqual([{ path: "src/d.ts", names: ["Dee"] }])
  })

  test("unused: a star import counts as using everything", () => {
    expect(unused(g)).toEqual([])
    const noStar = buildGraph([...g.files.values()].filter((f) => f.path !== "src/index.ts"))
    expect(unused(noStar)).toEqual([{ path: "src/a.ts", names: ["spare"] }])
  })

  test("cycles finds a loop and nothing else", () => {
    expect(cycles(g)).toEqual([])
    const loop = buildGraph([
      file("x.ts", [use("y.ts")]),
      file("y.ts", [use("z.ts")]),
      file("z.ts", [use("x.ts")]),
      file("w.ts", [use("x.ts")]),
    ])
    expect(cycles(loop)).toEqual([["x.ts", "y.ts", "z.ts"]])
  })

  test("tree and packages", () => {
    expect(tree(g, 1)).toEqual([{ dir: "src", files: 6, hub: { name: "a.ts", count: 4 } }])
    expect(packages(g)).toEqual([
      { pkg: "react", files: 2 },
      { pkg: "zod", files: 1 },
    ])
  })
})

describe("run on a real folder (no git)", () => {
  let dir = ""
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "codemap-"))
    await mkdir(join(dir, "src/ui"), { recursive: true })
    await mkdir(join(dir, "node_modules/skip"), { recursive: true })
    await writeFile(join(dir, "src/ui/button.tsx"), "export function Button() { return null }\nexport const unusedThing = 1\n")
    await writeFile(join(dir, "src/ui/index.ts"), 'export * from "./button"\n')
    await writeFile(join(dir, "src/page.tsx"), 'import { Button } from "./ui"\nimport { z } from "zod"\nexport default () => Button\n')
    await writeFile(join(dir, "node_modules/skip/index.js"), "export const x = 1\n")
  })
  afterAll(() => rm(dir, { recursive: true, force: true }))

  test("maps files, resolves index re-exports, skips node_modules", async () => {
    const out = await run(["--json"], dir)
    expect(out.data).toMatchObject({ files: 3 })
    const page = await run(["src/page.tsx"], dir)
    expect(page.data).toMatchObject({ imports: ["src/ui/index.ts"], packages: ["zod"] })
    const index = await run(["src/ui/index.ts"], dir)
    expect(index.data).toMatchObject({ exports: ["Button", "unusedThing"] })
  })

  test("an unknown file says so instead of failing", async () => {
    const out = await run(["src/nope.ts"], dir)
    expect(out.text).toContain("not a mapped source file")
  })
})
