import { createHmac } from "node:crypto"

const MIN_SECRET_LENGTH = 32

/**
 * Client address from headers the platform sets. On Vercel, x-vercel-forwarded-for,
 * x-forwarded-for and x-real-ip are overwritten with the client's public IP, so a
 * caller cannot choose their own. x-vercel-forwarded-for comes first because,
 * unlike x-forwarded-for, it is not replaced by a proxy placed in front of
 * Vercel, and it is read only when running on Vercel (VERCEL is set), so it is
 * not one more header a caller can invent elsewhere.
 *
 * Outside Vercel the other two headers are whatever the proxy in front of the
 * app sends. A self-hosted deployment must put a proxy in front that
 * overwrites x-forwarded-for; without one a caller can choose their own
 * address. There is no trusted-proxy setting.
 *
 * Returns null when no header carries a value. Never returns a shared
 * placeholder such as "anonymous", so unknown callers cannot share a bucket.
 */
export function getClientAddress(headers: Headers): string | null {
  const vercel = process.env.VERCEL
    ? headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    : undefined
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
  const value = raw
    .replace(/^\[([^\]]*)\](?::\d{1,5})?$/, "$1")
    .replace(/^\[|\]$/g, "")
    .split("%")[0]
  if (!value.includes(":")) return raw

  // "1.2.3.4:5678": an IPv4 address with a port counts as the address alone.
  const withPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(value)
  if (withPort && withPort[1].split(".").every((o) => Number(o) <= 255)) {
    return withPort[1]
  }

  const mapped = /^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(
    value
  )
  if (mapped && mapped[1].split(".").every((octet) => Number(octet) <= 255)) {
    return mapped[1]
  }
  const mappedHex =
    /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(value)
  if (mappedHex) {
    const high = parseInt(mappedHex[1], 16)
    const low = parseInt(mappedHex[2], 16)
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`
  }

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
