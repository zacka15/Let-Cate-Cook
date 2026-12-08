import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, supabase } from './supabase'
import { lookupRestaurant, searchNearby } from './places'

type Restaurant = {
  id: string; org_id: string; google_place_id: string; name: string; address: string | null; phone: string | null
  website: string | null; google_maps_uri: string | null; google_price_level: string | null
  price_tier: string | null; cate_offer: string | null; sending_mode: string
  latitude: number | null; longitude: number | null
}
type Prospect = { id: string; name: string; address: string | null; segment: string; distance_miles: number; radius_band: number; status: string; google_maps_uri: string | null }

const TIERS: Record<string, string> = { under_20: 'Under $20', '20_to_45': '$20–45', over_45: 'Over $45' }
const SEGMENT_LABEL: Record<string, string> = { office: 'Office', medical: 'Medical', school: 'School & community', partner: 'Venue & partner' }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  if (!configured) return <Shell><p className="notice">Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (Cate's Supabase project; the beta uses its own lcc schema). See the README.</p></Shell>
  if (!ready) return <Shell><p role="status">Loading…</p></Shell>
  return <Shell signedIn={Boolean(session)}>{session ? <Console /> : <SignIn />}</Shell>
}

function Shell({ children, signedIn }: { children: React.ReactNode; signedIn?: boolean }) {
  return <div className="shell">
    <header><strong>Let Cate Cook</strong> <span className="beta">Beta</span>
      <span className="spacer" />
      <span className="muted">Not connected to the live Cate app</span>
      {signedIn && <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>}
    </header>
    <main>{children}</main>
  </div>
}

function SignIn() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('')
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false); if (error) setError(error.message)
  }
  return <form className="card narrow" onSubmit={submit}>
    <h1>Sign in</h1>
    <label>Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form>
}

function Console() {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const [profile, list] = await Promise.all([
      supabase.from('profiles').select('org_id').in('role', ['owner', 'admin', 'member']).limit(1).maybeSingle(),
      supabase.from('sales_restaurants').select('*').order('created_at', { ascending: false }),
    ])
    if (profile.error || list.error) { setError('Could not load your restaurants.'); return }
    setOrgId(profile.data?.org_id ?? null); setRestaurants(list.data as Restaurant[])
  }, [])
  useEffect(() => { void load() }, [load])
  if (error) return <p className="error" role="alert">{error}</p>
  if (!orgId) return <p className="notice">Your login isn't on the beta team yet. Ask an owner to add your Cate login to <code>lcc.profiles</code> (see the README).</p>
  const current = restaurants.find(r => r.id === selected)
  return <div className="grid">
    <section>
      <AddRestaurant orgId={orgId} onAdded={id => { void load(); setSelected(id) }} />
      <div className="card">
        <h2>Restaurants</h2>
        {!restaurants.length && <p className="muted">None yet. Add one by Google Place ID.</p>}
        <ul className="list">{restaurants.map(r => <li key={r.id}>
          <button className={r.id === selected ? 'row active' : 'row'} onClick={() => setSelected(r.id)}>
            <span>{r.name}</span><span className="muted">{r.price_tier ? TIERS[r.price_tier] : 'Tier not set'}</span>
          </button></li>)}</ul>
      </div>
    </section>
    <section>{current ? <RestaurantDetail key={current.id} restaurant={current} onChanged={load} /> : <div className="card muted">Pick a restaurant to see its territory.</div>}</section>
  </div>
}

function AddRestaurant({ orgId, onAdded }: { orgId: string; onAdded: (id: string) => void }) {
  const [placeId, setPlaceId] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { restaurant: p } = await lookupRestaurant(placeId.trim())
      const { data, error } = await supabase.from('sales_restaurants').upsert({
        org_id: orgId, google_place_id: p.placeId, name: p.name, address: p.address || null, phone: p.phone || null,
        website: p.website || null, google_maps_uri: p.mapsUrl || null, google_types: p.types, google_price_level: p.priceLevel || null,
        latitude: p.location.latitude, longitude: p.location.longitude, location_fetched_at: new Date().toISOString(),
      }, { onConflict: 'org_id,google_place_id' }).select('id').single()
      if (error) throw new Error('Found it on Google, but it could not be saved.')
      setPlaceId(''); onAdded(data.id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed') } finally { setBusy(false) }
  }
  return <form className="card" onSubmit={submit}>
    <h2>Add a restaurant</h2>
    <label>Google Place ID<input required placeholder="ChIJ…" value={placeId} onChange={e => setPlaceId(e.target.value)} /></label>
    <p className="hint">Find it with Google's <a href="https://developers.google.com/maps/documentation/places/web-service/place-id" target="_blank" rel="noreferrer">Place ID finder</a>. Each lookup uses 1 of 900 free monthly lookups.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Looking up…' : 'Add restaurant'}</button>
  </form>
}

function RestaurantDetail({ restaurant: r, onChanged }: { restaurant: Restaurant; onChanged: () => void }) {
  const [prospects, setProspects] = useState<Prospect[]>([])
  const [radius, setRadius] = useState(10); const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(''); const [error, setError] = useState('')
  const loadProspects = useCallback(async () => {
    const { data } = await supabase.from('sales_prospects').select('id,name,address,segment,distance_miles,radius_band,status,google_maps_uri').eq('restaurant_id', r.id).order('distance_miles')
    setProspects((data || []) as Prospect[])
  }, [r.id])
  useEffect(() => { void loadProspects() }, [loadProspects])

  async function update(fields: Partial<Restaurant>) {
    const { error } = await supabase.from('sales_restaurants').update(fields).eq('id', r.id)
    if (error) setError('Could not save that change.'); else onChanged()
  }
  async function find() {
    if (r.latitude == null || r.longitude == null) { setError('Location expired (Google allows 30 days). Re-add the restaurant by its Place ID to refresh it.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await searchNearby({ latitude: r.latitude, longitude: r.longitude }, radius)
      const now = new Date().toISOString()
      const rows = result.organizations.map(o => ({
        org_id: r.org_id, restaurant_id: r.id, google_place_id: o.placeId, name: o.name, address: o.address || null,
        google_maps_uri: o.mapsUrl || null, primary_type: o.primaryType || null, segment: o.segment, distance_miles: o.distanceMiles,
        radius_band: o.distanceMiles <= 10 ? 10 : o.distanceMiles <= 20 ? 20 : 30,
        latitude: o.location.latitude, longitude: o.location.longitude, location_fetched_at: now,
      }))
      if (rows.length) {
        const { error } = await supabase.from('sales_prospects').upsert(rows, { onConflict: 'restaurant_id,google_place_id', ignoreDuplicates: true })
        if (error) throw new Error('Found organizations, but they could not be saved.')
      }
      setMessage(`Found ${rows.length} within ${radius} mi using ${result.requests} searches.${result.warnings.length ? ' Some segments failed: ' + result.warnings.join('; ') : ''}`)
      await loadProspects()
    } catch (e) { setError(e instanceof Error ? e.message : 'Search failed') } finally { setBusy(false) }
  }

  return <div className="card">
    <h2>{r.name}</h2>
    <p className="muted">{r.address}{r.phone ? ` · ${r.phone}` : ''}{r.google_price_level ? ` · Google: ${r.google_price_level.replace('PRICE_LEVEL_', '').toLowerCase()}` : ''}</p>
    <div className="fields">
      <label>Price tier<select value={r.price_tier || ''} onChange={e => update({ price_tier: e.target.value || null })}>
        <option value="">Not set</option>{Object.entries(TIERS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label>Cate offer<select value={r.cate_offer || ''} onChange={e => update({ cate_offer: e.target.value || null })}>
        <option value="">Not set</option><option value="catering_partnership">Catering partnership ($995/mo)</option><option value="group_dining">Group Dining ($199/mo)</option></select></label>
      <label>Sends from<select value={r.sending_mode} onChange={e => update({ sending_mode: e.target.value })}>
        <option value="cate_portfolio">Cate portfolio manager</option><option value="restaurant_inbox">Restaurant's inbox</option><option value="both">Both</option></select></label>
    </div>
    <h3>Territory</h3>
    <div className="row-inline">
      {[10, 20, 30].map(m => <button key={m} className={m === radius ? 'chip active' : 'chip'} onClick={() => setRadius(m)}>{m} mi</button>)}
      <button onClick={find} disabled={busy}>{busy ? 'Searching…' : 'Find organizations'}</button>
    </div>
    <p className="hint">Each search uses 4 of 4,500 free monthly searches (offices, medical, schools and community, venues). Nothing is sent to anyone.</p>
    {message && <p role="status">{message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <table><thead><tr><th>Organization</th><th>Segment</th><th>Miles</th><th>Status</th></tr></thead><tbody>
      {prospects.map(p => <tr key={p.id}><td>{p.google_maps_uri ? <a href={p.google_maps_uri} target="_blank" rel="noreferrer">{p.name}</a> : p.name}<div className="muted small">{p.address}</div></td>
        <td>{SEGMENT_LABEL[p.segment]}</td><td>{p.distance_miles}</td><td>{p.status.replace('_', ' ')}</td></tr>)}
      {!prospects.length && <tr><td colSpan={4} className="muted">No organizations yet.</td></tr>}
    </tbody></table>
  </div>
}
