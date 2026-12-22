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
  if (vercel) return counterAddress(vercel)
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  if (forwarded) return counterAddress(forwarded)
  const real = headers.get("x-real-ip")?.trim()
  return real ? counterAddress(real) : null
}

/**
 * The address to count against. A single IPv6 subscriber usually holds a whole
 * /64, so counting full IPv6 addresses would let one caller rotate through
 * billions of buckets. IPv6 is therefore reduced to its /64 prefix; an
 * IPv4-mapped IPv6 address counts as the IPv4 address; anything that is not a
 * recognisable IPv6 address is returned as it came.
 */
export function counterAddress(raw: string): string {
  const value = raw.replace(/^\[|\]$/g, "").split("%")[0]
  if (!value.includes(":")) return raw

  const mapped = /^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(
    value
  )
  if (mapped) return mapped[1]

  const halves = value.split("::")
  if (halves.length > 2) return raw
  const head = halves[0] ? halves[0].split(":") : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return raw
  const groups = [
    ...head,
    ...Array(halves.length === 2 ? missing : 0).fill("0"),
    ...tail,
  ]
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) {
    return raw
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().padStart(4, "0"))
    .join(":")}::/64`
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
