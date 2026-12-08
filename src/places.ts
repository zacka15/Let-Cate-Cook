import { supabase } from './supabase'

export type Segment = 'office' | 'medical' | 'school' | 'partner'
type Point = { latitude: number; longitude: number }
export type PlaceRestaurant = {
  placeId: string; name: string; address: string; location: Point; primaryType: string; types: string[]
  businessStatus: string; phone: string; website: string; mapsUrl: string; hours: string[]; priceLevel: string
  priceRange: { start: string | null; end: string | null; currency: string } | null
}
export type NearbyOrganization = {
  placeId: string; name: string; address: string; location: Point; segment: Segment
  primaryType: string; types: string[]; mapsUrl: string; distanceMiles: number
}
export type NearbyResult = { radiusMiles: number; segments: Segment[]; organizations: NearbyOrganization[]; requests: number; warnings: string[] }

async function call<T>(body: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sign in first.')
  const response = await fetch('/api/places', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Google Places search failed')
  return result as T
}

export const lookupRestaurant = (placeId: string) => call<{ restaurant: PlaceRestaurant }>({ action: 'restaurant', placeId })
export const searchNearby = (center: Point, radiusMiles: number) =>
  call<NearbyResult>({ action: 'nearby', latitude: center.latitude, longitude: center.longitude, radiusMiles })
