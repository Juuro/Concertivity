import { NextResponse } from "next/server"
import type { z } from "zod"

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse<{ error: string }> }

function refuse(error: string): ParseResult<never> {
  return { ok: false, response: NextResponse.json({ error }, { status: 400 }) }
}

function check<S extends z.ZodType>(
  value: unknown,
  schema: S
): ParseResult<z.output<S>> {
  const parsed = schema.safeParse(value)
  if (parsed.success) return { ok: true, data: parsed.data }

  const issue = parsed.error.issues[0]
  if (issue.code === "custom" && issue.params?.bare)
    return refuse(issue.message)
  return refuse(`${issue.path.join(".") || "body"}: ${issue.message}`)
}

/**
 * Reads and validates a JSON object body. With `allowEmpty`, no body at all
 * counts as `{}`; a body that cannot be read is always refused.
 */
export async function parseBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  { allowEmpty = false }: { allowEmpty?: boolean } = {}
): Promise<ParseResult<z.output<S>>> {
  const text = await request.text()
  if (!text.trim()) {
    return allowEmpty ? check({}, schema) : refuse("body: required")
  }

  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return refuse("body: not valid JSON")
  }

  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return refuse("body: expected an object")
  }

  return check(json, schema)
}

/** Validates query values. A repeated key counts once, with its first value. */
export function parseQuery<S extends z.ZodType>(
  searchParams: URLSearchParams,
  schema: S
): ParseResult<z.output<S>> {
  const values: Record<string, string> = {}
  for (const [key, value] of searchParams) {
    if (!(key in values)) values[key] = value
  }
  return check(values, schema)
}
