import { supabase, configured } from './supabase'
import type { Research } from './store'

export type Segment = 'office' | 'medical' | 'school' | 'partner'
type Point = { latitude: number; longitude: number }
export type PlaceRestaurant = {
  kitchen?:{perPerson?:number;minimum?:number;radius?:number;portable?:boolean;events?:boolean;sources:string[]}
  placeId: string; name: string; address: string; location: Point; primaryType: string; types: string[]
  businessStatus: string; phone: string; website: string; mapsUrl: string; hours: string[]; priceLevel: string
  priceRange: { start: string | null; end: string | null; currency: string } | null
}
export type NearbyOrganization = {
  placeId: string; name: string; address: string; location: Point; segment: Segment
  primaryType: string; types: string[]; mapsUrl: string; distanceMiles: number
}
export type TerritoryOrganization = NearbyOrganization & { buyerType: string }
export type TerritoryResult = { radiusMiles: number; organizations: TerritoryOrganization[]; requests: number; warnings: string[] }
export type NearbyResult = { radiusMiles: number; segments: Segment[]; organizations: NearbyOrganization[]; requests: number; warnings: string[] }
type Sku = 'nearby_pro' | 'details_enterprise' | 'text_pro' | 'reoon'
export type Usage = { usage: Record<Sku, number>; caps: Record<Sku, number> }

const CODE_KEY = 'let-cate-cook-beta-code'
export const betaCode = {
  get: () => sessionStorage.getItem(CODE_KEY) || '',
  set: (code: string) => sessionStorage.setItem(CODE_KEY, code),
  clear: () => sessionStorage.removeItem(CODE_KEY),
}

async function call<T>(body: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (configured) {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) throw new Error('Sign in first.')
    headers.Authorization = `Bearer ${token}`
  } else {
    if (betaCode.get()) headers['X-Beta-Code'] = betaCode.get()
  }
  const response = await fetch('/api/places', { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) })
  const result = await response.json().catch(() => null)
  if (!result || typeof result !== 'object') throw new Error('The search service could not respond. Please try again.')
  if (response.status === 401 && !configured) betaCode.clear()
  if (!response.ok) throw new Error(result.error || 'Google Places search failed')
  return result as T
}

export type PlaceMatch = { placeId: string; name: string; address: string; primaryType: string }
export const findRestaurants = (query: string) => call<{ matches: PlaceMatch[] }>({ action: 'find', query })
export const lookupRestaurant = (placeId: string) => call<{ restaurant: PlaceRestaurant }>({ action: 'restaurant', placeId })
export const searchNearby = (center: Point, radiusMiles: number) =>
  call<NearbyResult>({ action: 'nearby', latitude: center.latitude, longitude: center.longitude, radiusMiles })
export const searchTerritory = (center: Point, radiusMiles: number, buyerTypes?: string[]) =>
  call<TerritoryResult>({ action: 'territory', latitude: center.latitude, longitude: center.longitude, radiusMiles, buyerTypes })
export const placesUsage = () => call<Usage>({ action: 'usage' })
export const researchProspect = (placeId: string) => call<Research>({ action: 'research', placeId })
export const verifyEmail = (email: string) => call<{ email: string; status: string; safe: boolean; score?: number | null; note?: string }>({ action: 'verify', email })

export type CateCustomer = { placeId?:string; key: string; domain: string; restaurant: string; orders: number; last: string | null }
export const cateCustomers = () => call<{ customers: CateCustomer[]; preview?: boolean }>({ action: 'customers' })
