import { prisma } from "./prisma"
import type { Band as PrismaBand } from "@/generated/prisma/client"
import { getConcertsByBand } from "./concerts/read"
import type { TransformedConcert } from "./concerts/types"
import {
  getArtistGenres,
  getArtistImageUrl,
  getArtistWebsiteUrl,
} from "@/utils/musicbrainz"
import { BANDS_WITHOUT_GENRES } from "@/lib/bandFilters"
import { validateWebsiteUrl } from "@/utils/validation"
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

function transformBand(band: PrismaBand): Omit<TransformedBand, "concert"> {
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

// Get or create band by name
export async function getOrCreateBand(
  name: string,
  createdById?: string
): Promise<Omit<TransformedBand, "concert">> {
  const slug = slugify(name)

  let band = await prisma.band.findUnique({
    where: { slug },
  })

  if (!band) {
    band = await prisma.band.create({
      data: { name, slug, createdById },
    })
  }

  return transformBand(band)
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
