// @vitest-environment node
// Every API handler that changes data must take its session from the shared ban
// check. See docs/adr/0007-ban-check-on-changing-api-routes.md.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"

const API_DIR = path.join(process.cwd(), "app/api")

/** Routes without a signed-in caller, or run by Better Auth itself. */
const EXEMPT = [
  "auth/[...all]/route.ts",
  "dev/login/route.ts",
  "paddle/webhook/route.ts",
]
/** Reads by name, but changes data. */
const CHANGING_GETS = ["bands/[slug]/enrich/route.ts"]
/** Open to anonymous callers. */
const ANONYMOUS = ["feedback/route.ts"]

const HANDLER =
  /^export (?:async function|function|const) (GET|POST|PUT|PATCH|DELETE)\b/m
const OTHER_EXPORT = /^export (?:\{|\*|const \{)/m

const files = readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => path.basename(file) === "route.ts")

const changing = files
  .filter((file) => !EXEMPT.includes(file))
  .flatMap((file) =>
    readFileSync(path.join(API_DIR, file), "utf8")
      .split(/^(?=export )/m)
      .flatMap((source) => {
        const method = source.match(HANDLER)?.[1]
        if (!method) return []
        if (method === "GET" && !CHANGING_GETS.includes(file)) return []
        return [{ name: `${method} ${file}`, file, source }]
      })
  )

describe("ban check on changing API routes", () => {
  test("finds the handlers", () => {
    expect(changing.length).toBeGreaterThanOrEqual(29)
  })

  test.each(files.filter((file) => !EXEMPT.includes(file)))(
    "%s exports its handlers in a form this test can read",
    (file) => {
      const source = readFileSync(path.join(API_DIR, file), "utf8")
      expect(source).not.toMatch(OTHER_EXPORT)
    }
  )

  test.each(changing)("$name uses the shared check", ({ file, source }) => {
    const helper = ANONYMOUS.includes(file)
      ? "readActiveSession("
      : "requireActiveSession("
    expect(source).toContain(`await ${helper}`)
    expect(source).toContain("if (!caller.ok) return caller.response")
  })
})
