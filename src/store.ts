import { configured, supabase } from './supabase'

export type Restaurant = {
  balanced_menu?: boolean
  catering_tiers?: string[]
  id: string; org_id: string; google_place_id: string; name: string; address: string | null; phone: string | null
  website: string | null; google_maps_uri: string | null; google_price_level: string | null; google_types?: string[]
  price_tier: string | null; service_types: string[]; cate_offer: string | null; volume_band: string | null; sending_mode: string
  latitude: number | null; longitude: number | null; location_fetched_at: string | null; created_at: string
}
export type Prospect = {
  id: string; restaurant_id: string; google_place_id: string; name: string; address: string | null; google_maps_uri: string | null
  primary_type: string | null; segment: 'office' | 'medical' | 'school' | 'partner'; buyer_type: string | null; fit_score: number | null; distance_miles: number; radius_band: number; status: string
  latitude: number | null; longitude: number | null; location_fetched_at: string | null
  research?: Research | null
}
export type Person = { name: string; title: string; source: string; email: string | null; guesses: string[] }
export type Research = {
  website: string; phone: string; domain: string; pages: string[]; emails: { email: string; source: string; role: boolean; onDomain: boolean }[]
  phones: string[]; people: Person[]; pattern: string | null; note: string; checked_at?: string
  verified?: Record<string, { status: string; safe: boolean; score?: number | null }>
  assessment?: Assessment
}
export type Signal = { kind: string; label: string; weight: number; match: string; quote: string; source: string }
export type Measure = { value: number; what: string; quote: string; source: string }
// What the organization's own website shows (server/assessment.mjs). Restaurant-agnostic.
export type Assessment = {
  policy?: import('../server/venue-policy.mjs').Policy
  version: number; method: 'rules' | 'ai'; assessed_at: string
  buys_food: 'strong' | 'some' | 'none_found' | 'against' | 'unknown'; confidence: 'high' | 'medium' | 'low'
  score_adjust: number; signals: Signal[]; headcount: Measure | null; locations: Measure | null
  occasions: string[]; site_mismatch?: boolean; located_elsewhere?: string[]; booker: { name: string; title: string; email: string | null; source: string } | null; summary: string
}
export type NewRestaurant = Omit<Restaurant, 'id' | 'org_id' | 'created_at' | 'price_tier' | 'service_types' | 'cate_offer' | 'volume_band' | 'sending_mode'>
export type NewProspect = Omit<Prospect, 'id' | 'status'>

export interface Store {
  mode: 'team' | 'preview'
  ready(): Promise<{ ok: true } | { ok: false; reason: string }>
  restaurants(): Promise<Restaurant[]>
  addRestaurant(r: NewRestaurant): Promise<string>
  updateRestaurant(id: string, fields: Partial<Restaurant>): Promise<void>
  prospects(restaurantId: string): Promise<Prospect[]>
  addProspects(rows: NewProspect[]): Promise<void>
  updateProspect(id: string, fields: Partial<Prospect>): Promise<void>
}

// Team mode: the lcc schema in Supabase, protected by row-level security.
function teamStore(): Store {
  let orgId: string | null = null
  const fail = (what: string) => { throw new Error(what) }
  return {
    mode: 'team',
    async ready() {
      const { data, error } = await supabase.from('profiles').select('org_id').in('role', ['owner', 'admin', 'member']).limit(1).maybeSingle()
      if (error) return { ok: false, reason: 'Could not load your team access.' }
      if (!data) return { ok: false, reason: "Your login isn't on the beta team yet. Ask an owner to add your Cate login to lcc.profiles (see the README)." }
      orgId = data.org_id; return { ok: true }
    },
    async restaurants() { const { data, error } = await supabase.from('sales_restaurants').select('*').order('created_at', { ascending: false }); if (error) fail('Could not load restaurants.'); return data as Restaurant[] },
    async addRestaurant(r) {
      const { data, error } = await supabase.from('sales_restaurants').upsert({ ...r, org_id: orgId }, { onConflict: 'org_id,google_place_id' }).select('id').single()
      if (error) fail('Found it on Google, but it could not be saved.'); return data!.id as string
    },
    async updateRestaurant(id, fields) { const { error } = await supabase.from('sales_restaurants').update(fields).eq('id', id); if (error) fail('Could not save that change.') },
    async prospects(restaurantId) { const { data, error } = await supabase.from('sales_prospects').select('*').eq('restaurant_id', restaurantId).order('distance_miles'); if (error) fail('Could not load prospects.'); return data as Prospect[] },
    async addProspects(rows) {
      if (!rows.length) return
      const { error } = await supabase.from('sales_prospects').upsert(rows.map(r => ({ ...r, org_id: orgId })), { onConflict: 'restaurant_id,google_place_id', ignoreDuplicates: true })
      if (error) fail('Found organizations, but they could not be saved.')
    },
    async updateProspect(id, fields) { const { error } = await supabase.from('sales_prospects').update(fields).eq('id', id); if (error) fail('Could not save that change.') },
  }
}

// Preview mode: saved in this browser only. Nothing reaches Cate's database.
const KEY = 'let-cate-cook-preview-v1'
type Saved = { restaurants: Restaurant[]; prospects: Prospect[] }
const THIRTY_DAYS = 30 * 24 * 3600 * 1000
function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '') as Saved
    // Google allows coordinates to be kept for 30 days.
    const stale = (t: string | null) => !t || Date.now() - Date.parse(t) > THIRTY_DAYS
    for (const row of [...saved.restaurants, ...saved.prospects]) if (row.latitude != null && stale(row.location_fetched_at)) Object.assign(row, { latitude: null, longitude: null, location_fetched_at: null })
    return saved
  } catch { return { restaurants: [], prospects: [] } }
}
const save = (s: Saved) => localStorage.setItem(KEY, JSON.stringify(s))
const id = () => crypto.randomUUID()

export function previewStore(): Store {
  return {
    mode: 'preview',
    async ready() { return { ok: true } },
    async restaurants() { return load().restaurants.sort((a, b) => b.created_at.localeCompare(a.created_at)) },
    async addRestaurant(r) {
      const s = load(); const existing = s.restaurants.find(x => x.google_place_id === r.google_place_id)
      if (existing) { Object.assign(existing, r); save(s); return existing.id }
      const row: Restaurant = { ...r, id: id(), org_id: 'preview', created_at: new Date().toISOString(), price_tier: null, service_types: [], cate_offer: null, volume_band: null, sending_mode: 'cate_portfolio' }
      s.restaurants.push(row); save(s); return row.id
    },
    async updateRestaurant(rid, fields) { const s = load(); const r = s.restaurants.find(x => x.id === rid); if (r) Object.assign(r, fields); save(s) },
    async prospects(restaurantId) { return load().prospects.filter(p => p.restaurant_id === restaurantId).sort((a, b) => a.distance_miles - b.distance_miles) },
    async addProspects(rows) {
      const s = load()
      for (const row of rows) {
        const existing = s.prospects.find(p => p.restaurant_id === row.restaurant_id && p.google_place_id === row.google_place_id)
        if (!existing) s.prospects.push({ ...row, id: id(), status: 'new' })
        else if (!existing.buyer_type) Object.assign(existing, { buyer_type: row.buyer_type, segment: row.segment, distance_miles: row.distance_miles })
      }
      // Drop untyped results from the earlier nearby search once a typed search has run.
      if (rows.length) s.prospects = s.prospects.filter(p => p.restaurant_id !== rows[0].restaurant_id || p.buyer_type || p.status !== 'new')
      save(s)
    },
    async updateProspect(pid, fields) { const s = load(); const p = s.prospects.find(x => x.id === pid); if (p) Object.assign(p, fields); save(s) },
  }
}

export function clearPreview() { localStorage.removeItem(KEY) }
export const store: Store = configured ? teamStore() : previewStore()
