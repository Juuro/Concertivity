import { createHash } from "node:crypto"
import { MAX_SLUG_LENGTH } from "@/lib/validations/fields"
import { artistNameKey, isSameArtistName } from "@/utils/artistName"
import { slugify } from "@/utils/helpers"

const HASH_LENGTH = 12

/**
 * `slugify` drops letters it has no replacement for, so "日本語" would get an
 * empty slug and "Tőke" the slug of "Tűke". Such names need a hash.
 */
function needsHash(key: string): boolean {
  return (
    !slugify(key) ||
    [...key].some((char) => /\p{L}/u.test(char) && !slugify(char))
  )
}

function hashedSlug(key: string, suffix = ""): string {
  const hash = createHash("sha256")
    .update(key + suffix)
    .digest("hex")
    .slice(0, HASH_LENGTH)
  const prefix = slugify(key)
    .slice(0, MAX_SLUG_LENGTH - HASH_LENGTH - 1)
    .replace(/-$/, "")
  return `${prefix || "band"}-${hash}`
}

/** The slug a band usually gets from its name, the same for all its spellings. */
export function bandSlug(name: string): string {
  const key = artistNameKey(name)
  return needsHash(key) ? hashedSlug(key) : slugify(key)
}

/**
 * The slugs a new band of this name can get, in order of preference. The later
 * ones are for when a band with another name holds the earlier ones. Names that
 * share the usual slug share all of them.
 */
export function bandSlugs(name: string): [string, string, string] {
  const key = artistNameKey(name)
  const source = needsHash(key) ? key : slugify(key)
  return [bandSlug(name), hashedSlug(source), hashedSlug(source, "\n2")]
}

/**
 * Whether a stored band is the one that a name means. Names that differ only in
 * punctuation or spacing share a slug and count as one band. A band whose name
 * needs a hash can hold a readable slug from earlier, which says nothing.
 */
export function isBandOfName(
  band: { name: string; slug: string },
  name: string
): boolean {
  return (
    isSameArtistName(band.name, name) ||
    (bandSlugs(name).includes(band.slug) &&
      !needsHash(artistNameKey(band.name)))
  )
}
