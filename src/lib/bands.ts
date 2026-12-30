import { prisma, type BandRecord } from "./prisma"
import { getConcertsByBand } from "./concerts/read"
import type { TransformedConcert } from "./concerts/types"
import {
  getArtistGenres,
  getArtistImageUrl,
  getArtistWebsiteUrl,
} from "@/utils/musicbrainz"
import { BANDS_WITHOUT_GENRES } from "@/lib/bandFilters"
import { validateWebsiteUrl } from "@/utils/validation"
import { bandSlugs, isBandOfName } from "@/lib/bandSlug"
import { isSameArtistName, toKeyboardPunctuation } from "@/utils/artistName"
import { slugify } from "@/utils/helpers"

export interface TransformedBand {
  id: string
  name: string
  slug: string
  url: string
  imageUrl?: string | null
  imageEnrichedAt?: Date | null
  websiteUrl?: string | null
  genres: string[]
  concert?: TransformedConcert[]
}

function transformBand(band: BandRecord): Omit<TransformedBand, "concert"> {
  return {
    id: band.id,
    name: band.name,
    slug: band.slug,
    url: `/band/${band.slug}/`,
    imageUrl: band.imageUrl,
    imageEnrichedAt: band.imageEnrichedAt,
    websiteUrl: band.websiteUrl,
    // Typed as a list, but the column can hold null.
    genres: band.genres ?? [],
  }
}

// Get all bands
export async function getAllBands(): Promise<TransformedBand[]> {
  const bands = await prisma.band.findMany({
    orderBy: { name: "asc" },
  })

  // Get concerts for each band
  const bandsWithConcerts = await Promise.all(
    bands.map(async (band) => {
      const concerts = await getConcertsByBand(band.slug)
      return {
        ...transformBand(band),
        concert: concerts,
      }
    })
  )

  return bandsWithConcerts
}

/** Band metadata only; does not load concerts. Use for band page when list is loaded via getConcertsPaginated. */
export async function getBandBySlugLight(
  slug: string
): Promise<TransformedBand | null> {
  const band = await prisma.band.findUnique({
    where: { slug },
  })
  if (!band) return null
  return {
    ...transformBand(band),
    concert: undefined,
  }
}

// Get band by slug (includes all concerts; use getBandBySlugLight when only metadata is needed)
export async function getBandBySlug(
  slug: string
): Promise<TransformedBand | null> {
  const band = await prisma.band.findUnique({
    where: { slug },
  })

  if (!band) return null

  const concerts = await getConcertsByBand(slug)
  return {
    ...transformBand(band),
    concert: concerts,
  }
}

// Get band by ID
export async function getBandById(id: string): Promise<TransformedBand | null> {
  const band = await prisma.band.findUnique({
    where: { id },
  })

  if (!band) return null

  const concerts = await getConcertsByBand(band.slug)
  return {
    ...transformBand(band),
    concert: concerts,
  }
}

// Search bands by name (for autocomplete)
export async function searchBands(
  query: string,
  limit = 10
): Promise<Omit<TransformedBand, "concert">[]> {
  const bands = await prisma.band.findMany({
    where: {
      name: {
        contains: query,
        mode: "insensitive",
      },
    },
    take: limit,
    orderBy: { name: "asc" },
  })

  return bands.map(transformBand)
}

// Create a new band
export interface CreateBandInput {
  name: string
  slug: string
  websiteUrl?: string
  genres?: string[]
  createdById?: string
}

export async function createBand(
  input: CreateBandInput
): Promise<Omit<TransformedBand, "concert">> {
  const band = await prisma.band.create({
    data: {
      name: input.name,
      slug: input.slug,
      websiteUrl: input.websiteUrl,
      genres: input.genres || [],
      createdById: input.createdById,
    },
  })

  return transformBand(band)
}

// Typographic punctuation and what `toKeyboardPunctuation` makes of it.
const TYPOGRAPHIC =
  "\u2018\u2019\u02bc\u2032\u201c\u201d\u2033\u2010\u2011\u2012\u2013\u2014\u2015\u2212"
const KEYBOARD = `''''"""-------`
const ELLIPSIS = "\u2026"
// What `trim` removes.
const WHITESPACE =
  " \t\n\v\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"

/**
 * Finds a band by its name alone, whatever its slug. The SQL has to match
 * `artistNameKey`. It scans the table, so look for the slug first. The database
 * lowercases both sides, because it treats letters like "İ" unlike JavaScript.
 * It can also turn a final "Σ" into "σ" instead of "ς", so both count as "σ".
 */
async function findBandIdByNameKey(name: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string; name: string }[]>`
    SELECT "id", "name"
    FROM "band"
    WHERE replace(lower(btrim(
      translate(
        replace(normalize("name", NFC), ${ELLIPSIS}, '...'),
        ${TYPOGRAPHIC},
        ${KEYBOARD}
      ),
      ${WHITESPACE}
    )), 'ς', 'σ') = replace(lower(${toKeyboardPunctuation(name).trim()}), 'ς', 'σ')
    ORDER BY "createdAt" ASC
    LIMIT 5
  `
  return rows.find((band) => isSameArtistName(band.name, name))?.id ?? null
}

/**
 * Finds the band that a name means (see `isBandOfName`). A band with the same
 * name wins over one that only shares the slug.
 */
export async function findBandByName(name: string): Promise<BandRecord | null> {
  const slugs = new Set([...bandSlugs(name), slugify(name)])
  const holders = await prisma.band.findMany({
    where: { slug: { in: [...slugs] } },
    orderBy: { createdAt: "asc" },
  })
  const sameName = holders.find((band) => isSameArtistName(band.name, name))
  if (sameName) return sameName

  // Older bands, and bands with a chosen slug, can have an unrelated one.
  const id = await findBandIdByNameKey(name)
  const byName = id && (await prisma.band.findUnique({ where: { id } }))
  return byName || (holders.find((band) => isBandOfName(band, name)) ?? null)
}

/**
 * The first slug for a new band of this name that no other band holds. If the
 * band itself was added since `findBandByName`, this returns its slug, so that
 * the unique index refuses a second one.
 */
export async function freeBandSlug(name: string): Promise<string> {
  const slugs = bandSlugs(name)
  const holders = await prisma.band.findMany({
    where: { slug: { in: slugs } },
    select: { name: true, slug: true },
  })
  const added = holders.find((band) => isBandOfName(band, name))
  if (added) return added.slug

  const taken = new Set(holders.map((band) => band.slug))
  // If all are taken, the unique index refuses the last one.
  return slugs.find((slug) => !taken.has(slug)) ?? slugs[2]
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "P2002"
}

// Get or create band by name
export async function getOrCreateBand(
  name: string,
  createdById?: string
): Promise<Omit<TransformedBand, "concert">> {
  const existing = await findBandByName(name)
  if (existing) return transformBand(existing)

  try {
    const slug = await freeBandSlug(name)
    return transformBand(
      await prisma.band.create({ data: { name, slug, createdById } })
    )
  } catch (error) {
    // Somebody else may have added the band since the first look.
    const added = isUniqueViolation(error) && (await findBandByName(name))
    if (added) return transformBand(added)
    throw error
  }
}

// Update a band's editable fields (admin-only)
export interface UpdateBandInput {
  name?: string
  websiteUrl?: string | null
  imageUrl?: string | null
  updatedById?: string
}

export async function updateBand(
  slug: string,
  data: UpdateBandInput
): Promise<Omit<TransformedBand, "concert"> | null> {
  const existing = await prisma.band.findUnique({ where: { slug } })
  if (!existing) return null

  const band = await prisma.band.update({
    where: { slug },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.websiteUrl !== undefined && { websiteUrl: data.websiteUrl }),
      ...(data.imageUrl !== undefined && { imageUrl: data.imageUrl }),
      ...(data.updatedById && { updatedById: data.updatedById }),
    },
  })
  return transformBand(band)
}

// Get all band slugs (for static generation)
export async function getAllBandSlugs(): Promise<string[]> {
  const bands = await prisma.band.findMany({
    select: { slug: true },
  })

  return bands.map((b) => b.slug)
}

export interface EnrichBandOptions {
  /** Refresh image and website only. */
  imageOnly?: boolean
}

/**
 * Fill a band's image, website and genres from MusicBrainz and Wikidata.
 * Returns whether anything was found; rejects when saving fails.
 */
export async function enrichBand(
  bandId: string,
  bandName: string,
  { imageOnly = false }: EnrichBandOptions = {}
): Promise<boolean> {
  // Fetch existing band data to preserve admin-set values
  const existingBand = await prisma.band.findUnique({
    where: { id: bandId },
    select: { websiteUrl: true, genres: true },
  })

  const [imageUrl, foundWebsiteUrl] = await Promise.all([
    getArtistImageUrl(bandName),
    getArtistWebsiteUrl(bandName),
  ])
  // Auto-populates new bands only; an admin-set website stays.
  const websiteUrl =
    foundWebsiteUrl && !existingBand?.websiteUrl
      ? validateWebsiteUrl(foundWebsiteUrl)
      : undefined

  await prisma.band.update({
    where: { id: bandId },
    data: {
      imageEnrichedAt: new Date(),
      ...(imageUrl && { imageUrl }),
      ...(websiteUrl && { websiteUrl }),
    },
  })

  // Last, so that a slow or failed genre lookup costs neither image nor website.
  let genres: string[] = []
  if (!imageOnly && !existingBand?.genres?.length) {
    genres = await getArtistGenres(bandName)
    if (genres.length > 0) {
      // Conditional, so a parallel run cannot replace genres saved meanwhile.
      await prisma.band.updateMany({
        where: { id: bandId, ...BANDS_WITHOUT_GENRES },
        data: { genres },
      })
    }
  }

  return Boolean(imageUrl || foundWebsiteUrl || genres.length > 0)
}

/** `enrichBand` for background use: logs errors instead of rejecting. */
export async function enrichBandData(
  bandId: string,
  bandName: string,
  options: EnrichBandOptions = {}
): Promise<void> {
  try {
    await enrichBand(bandId, bandName, options)
  } catch (err) {
    console.error(`Background enrichment failed for "${bandName}":`, err)
  }
}
