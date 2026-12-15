import { configured, supabase } from './supabase'
import { sequence, validateEntry, type Activity, type Entry } from './sales'

export type Restaurant = {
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
  prospects(restaurantId?: string): Promise<Prospect[]>
  addProspects(rows: NewProspect[]): Promise<void>
  updateProspect(id: string, fields: Partial<Prospect>, previousStatus: string): Promise<void>
  activities(): Promise<Activity[]>
  recordActivity(prospect: Prospect, history: Activity[], entry: Entry): Promise<void>
}

// Team mode: the lcc schema in Supabase, protected by row-level security.
function teamStore(): Store {
  let orgId: string | null = null
  const fail = (what: string) => { throw new Error(what) }
  return {
    mode: 'team',
    async ready() {
      orgId = null
      const { data: auth, error: authError } = await supabase.auth.getUser()
      if (authError || !auth.user) return { ok: false, reason: 'Sign in again to load your team.' }
      const { data, error } = await supabase.from('profiles').select('org_id').eq('auth_user_id', auth.user.id).in('role', ['owner', 'admin', 'member']).maybeSingle()
      if (error) return { ok: false, reason: 'Could not load your team access.' }
      if (!data) return { ok: false, reason: "Your login isn't on the beta team yet. Ask an owner to add your Cate login to lcc.profiles (see the README)." }
      orgId = data.org_id; return { ok: true }
    },
    async restaurants() { const { data, error } = await supabase.from('sales_restaurants').select('*').eq('org_id',orgId).order('created_at', { ascending: false }); if (error) fail('Could not load restaurants.'); return data as Restaurant[] },
    async addRestaurant(r) {
      const { data, error } = await supabase.from('sales_restaurants').upsert({ ...r, org_id: orgId }, { onConflict: 'org_id,google_place_id' }).select('id').single()
      if (error) fail('Found it on Google, but it could not be saved.'); return data!.id as string
    },
    async updateRestaurant(id, fields) { const { error } = await supabase.from('sales_restaurants').update(fields).eq('id', id); if (error) fail('Could not save that change.') },
    async prospects(restaurantId) {
      const rows: Prospect[] = []
      for (;;) {
        const { data, error, count } = await supabase.from('sales_prospects').select('*',{count:'exact'})
          .eq(restaurantId ? 'restaurant_id' : 'org_id', restaurantId || orgId).order('distance_miles').order('id').range(rows.length,rows.length + 249)
        if (error || count == null || !data || (!data.length && rows.length < count)) throw new Error('Could not load all prospects.')
        rows.push(...data as Prospect[])
        if (rows.length >= count) {
          if (rows.length !== count || new Set(rows.map(p => p.id)).size !== count) throw new Error('Prospect list changed. Refresh the desk.')
          return rows
        }
      }
    },
    async activities() {
      const rows: Activity[] = []
      let expected: number | undefined
      for (;;) {
        const { data, error, count } = await supabase.from('sales_activities').select('*',{count:'exact'})
          .eq('org_id',orgId).order('seq').range(rows.length,rows.length + 249)
        if (error || count == null || !data || (!data.length && rows.length < count)) throw new Error('Could not load team history. Check the sales history migration and retry.')
        expected ??= count
        if (count !== expected || rows.length + data.length > count) throw new Error('History changed. Refresh the desk.')
        rows.push(...data as Activity[])
        if (rows.length === count) {
          if (new Set(rows.map(a => a.id)).size !== count) throw new Error('History changed. Refresh the desk.')
          return rows
        }
      }
    },
    async recordActivity(p, history, entry) {
      validateEntry(p,history,entry)
      const { data, error } = await supabase.rpc('record_activity', {
        target: p.id, expected_status: p.status, expected_seq: sequence(history), entry,
      })
      if (error?.code === '23505') fail('Another kitchen owns this conversation, or this order or message is already recorded.')
      if (error?.code === '40001') fail('History changed. Refresh the desk before trying again.')
      if (error || !data) fail('Could not record the activity. Check its dates, buyer status and recipient, then refresh.')
    },
    async addProspects(rows) {
      if (!rows.length) return
      const { error } = await supabase.from('sales_prospects').upsert(rows.map(r => ({ ...r, org_id: orgId })), { onConflict: 'restaurant_id,google_place_id', ignoreDuplicates: true })
      if (error) fail('Found organizations, but they could not be saved.')
    },
    async updateProspect(id, fields, previousStatus) {
      const { data, error } = await supabase.from('sales_prospects').update(fields)
        .eq('id', id).eq('status', previousStatus).select('id').maybeSingle()
      if (error?.code === '23505') fail('Another restaurant has already queued or contacted this location.')
      if (error) fail('Could not save that change.')
      if (!data) fail('The prospect changed while you were working. Refresh before trying again.')
    },
  }
}

// Preview mode: saved in this browser only. Nothing reaches Cate's database.
const KEY = 'let-cate-cook-preview-v1'
type Saved = { restaurants: Restaurant[]; prospects: Prospect[]; activities?: Activity[] }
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

function optedOut(s: Saved, place: string) {
  return s.activities?.some(a => a.kind === 'opt_out' &&
    s.prospects.some(p => p.id === a.prospect_id && p.google_place_id === place))
}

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
    async prospects(restaurantId) { return load().prospects.filter(p => !restaurantId || p.restaurant_id === restaurantId).sort((a, b) => a.distance_miles - b.distance_miles) },
    async addProspects(rows) {
      const s = load()
      for (const row of rows) {
        const existing = s.prospects.find(p => p.restaurant_id === row.restaurant_id && p.google_place_id === row.google_place_id)
        if (!existing) s.prospects.push({ ...row, id: id(), status: optedOut(s,row.google_place_id) ? 'not_a_fit' : 'new' })
        else if (!existing.buyer_type) Object.assign(existing, { buyer_type: row.buyer_type, segment: row.segment, distance_miles: row.distance_miles })
      }
      // Drop untyped results from the earlier nearby search once a typed search has run.
      if (rows.length) s.prospects = s.prospects.filter(p => p.restaurant_id !== rows[0].restaurant_id || p.buyer_type || p.status !== 'new')
      save(s)
    },
    async updateProspect(pid, fields, previousStatus) {
      const s = load(), p = s.prospects.find(x => x.id === pid)
      if (!p || p.status !== previousStatus) throw new Error('Prospect changed. Refresh before trying again.')
      if (fields.status && fields.status !== 'not_a_fit' && optedOut(s,p.google_place_id)) throw new Error('This location opted out.')
      Object.assign(p,fields)
      save(s)
    },
    async activities() { return load().activities || [] },
    async recordActivity(prospect, history, entry) {
      const s = load()
      const p = s.prospects.find(x => x.id === prospect.id)
      if (!p?.google_place_id.startsWith('SAMPLE_')) throw new Error('Only sample accounts support activities in preview.')
      const rows = s.activities ||= []
      const current = rows.filter(a => a.prospect_id === p.id).reverse()
      if (p.status !== prospect.status || sequence(current) !== sequence(history)) throw new Error('History changed. Refresh before trying again.')
      validateEntry(p,current,entry)
      if (['approved','outbound','reply','hold','scheduled','drop'].includes(entry.kind) &&
          !['won','not_a_fit'].includes(p.status) && s.prospects.some(other => other.id !== p.id &&
            other.google_place_id === p.google_place_id && ['queued','contacted'].includes(other.status))) {
        throw new Error('Another kitchen is already working with this location.')
      }
      if (entry.order_ref && rows.some(a => a.order_ref?.trim().toLowerCase() === entry.order_ref?.trim().toLowerCase())) throw new Error('That order is already recorded.')
      if (entry.source_key && rows.some(a => a.source_key === entry.source_key)) throw new Error('This message is already recorded.')
      rows.push({ ...entry, id: id(), prospect_id: p.id, seq: sequence(rows) + 1 })
      if (entry.kind === 'opt_out') {
        for (const copy of s.prospects) if (copy.google_place_id === p.google_place_id) copy.status = 'not_a_fit'
      } else if (entry.kind === 'closed') p.status = 'not_a_fit'
      else if (!['not_a_fit','won'].includes(p.status)) {
        if (entry.kind === 'order') p.status = 'won'
        else if (entry.kind === 'approved' && p.status !== 'contacted') p.status = 'queued'
        else if (['outbound','reply','hold','scheduled','drop'].includes(entry.kind)) p.status = 'contacted'
      }
      save(s)
    },
  }
}

export function clearPreview() { localStorage.removeItem(KEY) }
export const store: Store = configured ? teamStore() : previewStore()
