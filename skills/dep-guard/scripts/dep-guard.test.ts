import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, test } from "node:test"

import { audit, facts, replacementFor, run, score, validName, verdict } from "./dep-guard.ts"
import type { Facts, Fetcher } from "./dep-guard.ts"

const base: Facts = {
  name: "tiny",
  version: "1.0.0",
  peers: [],
  optionalPeers: [],
  transitive: [],
  installBytes: 10_000,
  installScripts: [],
  modified: "2026-10-01T00:00:00.000Z",
  deprecated: null,
  esm: true,
  types: true,
  provenance: true,
  maintainers: 3,
}
const now = new Date("2026-11-30T00:00:00Z")
const points = (f: Facts, label: string) => score(f, now).parts.find((p) => p.label === label)?.points

describe("score", () => {
  test("a tiny, peerless, maintained package scores 100", () => {
    assert.equal(score(base, now).total, 100)
  })

  test("peer deps cost the most: none > optional only > one required > more", () => {
    assert.equal(points(base, "peer deps"), 25)
    assert.equal(points({ ...base, peers: ["react"], optionalPeers: ["react"] }, "peer deps"), 20)
    assert.equal(points({ ...base, peers: ["react"] }, "peer deps"), 10)
    assert.equal(points({ ...base, peers: ["react", "react-dom"] }, "peer deps"), 5)
    assert.equal(points({ ...base, peers: ["a", "b", "c"] }, "peer deps"), 0)
  })

  test("trees, size, scripts and age step down", () => {
    assert.equal(points({ ...base, transitive: Array(40).fill("x") }, "transitive deps"), 0)
    assert.equal(points({ ...base, installBytes: 3e6 }, "install size"), 2)
    assert.equal(points({ ...base, installScripts: ["esbuild"] }, "install scripts"), 0)
    assert.equal(points({ ...base, modified: "2023-01-01T00:00:00Z" }, "maintenance"), 3)
    assert.equal(points({ ...base, deprecated: "use x" }, "maintenance"), 0)
    assert.equal(points({ ...base, provenance: false, maintainers: 1 }, "trust"), 2)
  })

  test("verdict bands", () => {
    assert.match(verdict(85), /acceptable/)
    assert.match(verdict(70), /written reason/)
    assert.match(verdict(40), /in-house/)
  })

  test("a known replacement outranks a high score", () => {
    assert.match(verdict(95, replacementFor("moment")), /^do not add: use Intl/)
    assert.match(verdict(95, replacementFor("classnames")), /^prefer clsx/)
  })
})

describe("names and replacements", () => {
  test("validName follows npm's rules and blocks URL tricks", () => {
    assert.ok(validName("dayjs"))
    assert.ok(validName("@scope/pkg.name"))
    assert.ok(!validName("../etc/passwd"))
    assert.ok(!validName("a b"))
    assert.ok(!validName("Upper"))
    assert.ok(!validName("x?y=1"))
  })

  test("replacementFor knows moment and every lodash.* method", () => {
    assert.match(replacementFor("moment")?.lighter ?? "", /dayjs/)
    assert.match(replacementFor("lodash.debounce")?.native ?? "", /debounce/)
    assert.equal(replacementFor("dayjs"), null)
  })
})

describe("audit", () => {
  const pkg = {
    dependencies: { moment: "^2", dayjs: "^1", react: "^19", "@me/kit": "workspace:*", private: "file:../p" },
    devDependencies: { rimraf: "^5", chalk: "^5" },
  }

  test("finds replacements, runtime first, and overlaps", () => {
    const a = audit(pkg)
    assert.deepEqual(a.findings.map((f) => [f.name, f.runtime]), [["moment", true], ["rimraf", false], ["chalk", false]])
    assert.deepEqual(a.overlaps, [{ job: "dates", names: ["moment", "dayjs"] }])
  })

  test("never sends workspace, file or git deps to the registry", () => {
    assert.deepEqual(audit(pkg).scorable, ["moment", "dayjs", "react"])
  })
})

// A fake registry: no network in tests.
const registry: Record<string, unknown> = {
  "https://registry.npmjs.org/widget/latest": {
    version: "2.0.0",
    type: "module",
    types: "./index.d.ts",
    dependencies: { a: "^1" },
    peerDependencies: { react: "*" },
    peerDependenciesMeta: { react: { optional: true } },
    dist: { unpackedSize: 20_000, attestations: { provenance: { predicateType: "x" } } },
    maintainers: [{ name: "one" }, { name: "two" }],
  },
  "https://registry.npmjs.org/widget": { modified: "2026-11-01T00:00:00Z" },
  "https://registry.npmjs.org/a": { "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": { dependencies: { b: "^1" }, dist: { unpackedSize: 5_000 } } } },
  "https://registry.npmjs.org/b": { "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": { hasInstallScript: true, dist: { unpackedSize: 5_000 } } } },
}
const fake: Fetcher = async (url) =>
  url in registry ? { data: registry[url], error: null } : { data: null, error: `404 ${url}` }

describe("facts from the registry", () => {
  test("walks the tree and reads peers, size, scripts and trust", async () => {
    const f = await facts("widget", fake)
    assert.equal(f.error, null)
    assert.partialDeepStrictEqual(f.data, {
      version: "2.0.0",
      peers: ["react"],
      optionalPeers: ["react"],
      transitive: ["a", "b"],
      installBytes: 30_000,
      installScripts: ["b"],
      esm: true,
      types: true,
      provenance: true,
      maintainers: 2,
    })
  })

  test("a missing package is an error, not an empty score", async () => {
    const f = await facts("nope", fake)
    assert.match(f.error ?? "", /404/)
  })

  test("an invalid name never reaches the network", async () => {
    let called = false
    const spy: Fetcher = async () => {
      called = true
      return { data: null, error: "x" }
    }
    assert.match((await facts("../x", spy)).error ?? "", /not a valid/)
    assert.equal(called, false)
  })
})

describe("run", () => {
  let dir = ""
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "dep-guard-"))
    await writeFile(join(dir, "package.json"), JSON.stringify({ dependencies: { moment: "^2", widget: "^2" } }))
  })
  after(() => rm(dir, { recursive: true, force: true }))

  test("audit --score prints replacements and a score per runtime dep", async () => {
    const out = await run(["audit", "--score", join(dir, "package.json")], fake)
    assert.match(out.text, /moment → Intl/)
    assert.match(out.text, /\d+ {2}widget/)
    assert.match(out.text, /\? {2}moment/)
  })

  test("score prints the parts; a bad file fails cleanly", async () => {
    assert.match((await run(["score", "widget"], fake)).text, /widget@2\.0\.0 {2}\d+\/100/)
    assert.equal((await run(["audit", join(dir, "missing.json")], fake)).failed, true)
  })
})
