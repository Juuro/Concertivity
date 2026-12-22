// @vitest-environment node
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const root = process.cwd()
const rulePath = path.join(
  root,
  "specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json"
)

type Condition = { type: string; op: string; value: string; neg?: boolean }

const rule = JSON.parse(readFileSync(rulePath, "utf8")) as {
  conditionGroup: { conditions: Condition[] }[]
  action: {
    mitigate: {
      action: string
      rateLimit: {
        algo: string
        window: number
        limit: number
        keys: string[]
        action: string
      }
    }
  }
}

const conditions = rule.conditionGroup[0].conditions

describe("edge rate-limit rule (ADR 0004 baseline)", () => {
  it("has a single condition group, so no group goes unchecked", () => {
    expect(rule.conditionGroup).toHaveLength(1)
  })

  it("limits 300 requests per 60 seconds per IP", () => {
    const { action, rateLimit } = rule.action.mitigate
    expect(action).toBe("rate_limit")
    expect(rateLimit.limit).toBe(300)
    expect(rateLimit.window).toBe(60)
    expect(rateLimit.keys).toEqual(["ip"])
    expect(rateLimit.algo).toBe("fixed_window")
  })

  it("is scoped to /api/ paths only", () => {
    expect(conditions).toContainEqual({
      type: "path",
      op: "pre",
      value: "/api/",
    })
  })

  it("exempts exactly the crons in vercel.json, and their routes exist", () => {
    const vercel = JSON.parse(
      readFileSync(path.join(root, "vercel.json"), "utf8")
    ) as { crons: { path: string }[] }
    const cronPaths = vercel.crons.map((c) => c.path)
    expect(cronPaths.length).toBeGreaterThan(0)

    const exemptCrons = conditions
      .filter((c) => c.neg && c.op === "eq" && c.value.startsWith("/api/cron/"))
      .map((c) => c.value)
    expect([...exemptCrons].sort()).toEqual([...cronPaths].sort())

    for (const cronPath of cronPaths) {
      const route = path.join(root, "app", cronPath, "route.ts")
      expect(existsSync(route), route).toBe(true)
    }
  })

  it("does not exempt unknown paths under /api/cron/", () => {
    expect(
      conditions.some(
        (c) => c.neg && c.op === "pre" && c.value.startsWith("/api/cron")
      )
    ).toBe(false)
  })

  it("exempts the Paddle webhook path, and that route still exists", () => {
    const webhook = conditions.find(
      (c) => c.neg && c.op === "eq" && c.value === "/api/paddle/webhook"
    )
    expect(webhook?.value).toBe("/api/paddle/webhook")
    expect(existsSync(path.join(root, "app/api/paddle/webhook/route.ts"))).toBe(
      true
    )
  })

  it("matches the rule JSON copied into the runbook", () => {
    const runbook = readFileSync(
      path.join(root, "docs/runbooks/edge-rate-limit.md"),
      "utf8"
    )
    const block = /```json\n([\s\S]*?)```/.exec(runbook)
    expect(block).not.toBeNull()
    expect(JSON.parse(block![1])).toEqual(
      JSON.parse(readFileSync(rulePath, "utf8"))
    )
  })

  it("has exactly the cron and webhook exemptions, all exact path matches", () => {
    const vercel = JSON.parse(
      readFileSync(path.join(root, "vercel.json"), "utf8")
    ) as { crons: { path: string }[] }
    const negated = conditions.filter((c) => c.neg)
    expect(negated.every((c) => c.type === "path" && c.op === "eq")).toBe(true)
    expect(negated.map((c) => c.value).sort()).toEqual(
      [...vercel.crons.map((c) => c.path), "/api/paddle/webhook"].sort()
    )
  })

  it("leaves the on/off state to the CLI and answers over-limit requests with a 429", () => {
    expect(rule).not.toHaveProperty("active")
    // "rate_limit" is the platform's 429 response; "deny" would be a 403 block.
    expect(rule.action.mitigate.rateLimit.action).toBe("rate_limit")
  })

  it("does not exempt auth paths", () => {
    const exempt = conditions.filter((c) => c.neg).map((c) => c.value)
    expect(exempt.some((v) => v.startsWith("/api/auth"))).toBe(false)
  })
})
