// @vitest-environment node
import { describe, expect, test } from "vitest"
import { z } from "zod"
import { parseBody, parseQuery } from "./request"

const schema = z.object({ name: z.string().max(3) })
const request = (body?: string) =>
  new Request("http://localhost/x", { method: "POST", body })

async function errorOf(result: Awaited<ReturnType<typeof parseBody>>) {
  if (result.ok) throw new Error("expected a refusal")
  expect(result.response.status).toBe(400)
  return (await result.response.json()).error as string
}

describe("parseBody", () => {
  test("returns parsed data and drops unknown fields", async () => {
    const result = await parseBody(request('{"name":"ab","x":1}'), schema)
    expect(result).toEqual({ ok: true, data: { name: "ab" } })
  })

  test.each(["{", "[]", '"a"', "1", "null"])("refuses %s", async (body) => {
    expect(await errorOf(await parseBody(request(body), schema))).toMatch(
      /^body: /
    )
  })

  test("refuses an empty body unless the caller allows it", async () => {
    expect(await errorOf(await parseBody(request(), schema))).toMatch(/^body: /)
    const allowed = await parseBody(request(), z.object({}), {
      allowEmpty: true,
    })
    expect(allowed).toEqual({ ok: true, data: {} })
  })

  test("names the field and does not echo the value", async () => {
    const error = await errorOf(
      await parseBody(request('{"name":"secret"}'), schema)
    )
    expect(error).toMatch(/^name: /)
    expect(error).not.toContain("secret")
  })
})

describe("parseQuery", () => {
  test("uses the first value of a repeated key", () => {
    const result = parseQuery(new URLSearchParams("name=a&name=b"), schema)
    expect(result).toEqual({ ok: true, data: { name: "a" } })
  })

  test("keeps keys that every object already has", () => {
    const result = parseQuery(
      new URLSearchParams("toString=a&constructor=b"),
      z.object({ toString: z.string(), constructor: z.string() })
    )
    expect(result).toEqual({
      ok: true,
      data: { toString: "a", constructor: "b" },
    })
  })

  test("answers 400 for a bad value", () => {
    const result = parseQuery(new URLSearchParams("name=abcd"), schema)
    expect(result.ok).toBe(false)
  })
})
