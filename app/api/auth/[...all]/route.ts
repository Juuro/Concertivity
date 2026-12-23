import { auth } from "@/lib/auth"
import { enforceRateLimit } from "@/lib/rate-limit"
import { authLimitFor } from "@/lib/rate-limit/authRules"
import { toNextJsHandler } from "better-auth/next-js"

const handlers = toNextJsHandler(auth)

export const GET = handlers.GET

export async function POST(request: Request) {
  const options = authLimitFor(new URL(request.url).pathname)
  if (options) {
    const limited = await enforceRateLimit(request, options)
    if (limited) return limited
  }
  return handlers.POST(request)
}
