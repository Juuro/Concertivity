/**
 * Transformed concert and band data types
 */

import type { GeocodingData } from "./geocoding"

export interface Band {
  id: string
  name: string
  slug: string
  url: string
  imageUrl?: string | null
  concert?: Concert[]
}

export interface Festival {
  fields: {
    name: string
    url?: string
  }
}

export interface Concert {
  id: string
  date: string
  city: {
    lat: number
    lon: number
  }
  venue?: string | null
  bands: Band[]
  isFestival: boolean
  festival: Festival | null
  fields: {
    geocoderAddressFields: GeocodingData
  }
}

export interface ConcertsFormatted {
  edges: Array<{
    node: Concert
  }>
  totalCount: number
}

export interface SiteMetadata {
  title: string
  description: string
  author: string
}
