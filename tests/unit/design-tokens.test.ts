import { globSync, readFileSync } from "node:fs"
import { expect, it } from "vitest"

const globals = readFileSync("app/globals.css", "utf8")
const css = globSync("{app,components}/**/*.css").map((path) => readFileSync(path, "utf8"))

const matches = (text: string, pattern: RegExp): string[] =>
  [...text.matchAll(pattern)].map((match) => match[1] ?? "")

it("every design token is defined once, used, and resolvable", () => {
  const defined = matches(globals, /^ {2}(--hm-[\w-]+):/gmu)
  const used = new Set(matches(css.join("\n"), /var\((--hm-[\w-]+)/gu))

  expect(defined).toEqual([...new Set(defined)])
  expect(defined.filter((token) => !used.has(token))).toEqual([])
  expect([...used].filter((token) => !defined.includes(token))).toEqual([])
})

it("module styles take their colors from tokens", () => {
  const raw = globSync("components/**/*.module.css").flatMap((path) =>
    matches(readFileSync(path, "utf8"), /:[^;{}]*?(#[\da-f]{3,8}\b|\brgba?\()/giu).map(
      (value) => `${path}: ${value}`,
    ),
  )
  expect(raw).toEqual([])
})
