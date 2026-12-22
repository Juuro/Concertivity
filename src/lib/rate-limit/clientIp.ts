import { createHmac } from "node:crypto"

const MIN_SECRET_LENGTH = 32

/**
 * Client address from headers the platform sets. On Vercel, x-vercel-forwarded-for,
 * x-forwarded-for and x-real-ip are overwritten with the client's public IP, so a
 * caller cannot choose their own. x-vercel-forwarded-for comes first because,
 * unlike x-forwarded-for, it is not replaced by a proxy placed in front of
 * Vercel. Outside Vercel (local development) these headers are caller-controlled.
 *
 * Returns null when no header carries a value. Never returns a shared
 * placeholder such as "anonymous", so unknown callers cannot share a bucket.
 */
export function getClientAddress(headers: Headers): string | null {
  const vercel = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
  if (vercel) return vercel
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  if (forwarded) return forwarded
  const real = headers.get("x-real-ip")?.trim()
  return real || null
}

/**
 * Keyed hash of a client address for use in counter keys. A plain hash of an
 * IPv4 address can be reversed by enumeration, so the hash is keyed with a
 * server secret. Throws when the secret is missing or too short instead of
 * hashing with an empty key.
 */
export function hashAddress(ip: string): string {
  const secret = process.env.RATE_LIMIT_HASH_SECRET
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `RATE_LIMIT_HASH_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters`
    )
  }
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32)
}

/** True when the hash secret is present and long enough. */
export function hasHashSecret(): boolean {
  const secret = process.env.RATE_LIMIT_HASH_SECRET
  return Boolean(secret && secret.length >= MIN_SECRET_LENGTH)
}
