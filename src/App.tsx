import { Fragment, useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, supabase } from './supabase'
import { betaCode, lookupRestaurant, placesUsage, researchProspect, searchTerritory, verifyEmail, type Usage } from './places'
import { clearPreview, store, type Prospect, type Research, type Restaurant } from './store'
import { buildStrategy } from './strategy'
import { BUYERS, fitScore, prospectPlan } from './buyers'
import { SAMPLE_RESTAURANT, sampleProspects } from './fixtures'

const TIERS: Record<string, string> = { under_20: 'Under $20', '20_to_45': '$20–45', over_45: 'Over $45' }
const SERVICES: Record<string, string> = { drop_off: 'Drop-off', buffet: 'Buffet', boxed: 'Boxed meals', full_service: 'Full service', group_dining: 'Group dining' }
const BANDS: Record<string, string> = { none_yet: 'Not doing catering yet', under_5k: 'Under $5k/mo', '5k_15k': '$5k–15k/mo', '15k_30k': '$15k–30k/mo', over_30k: '$30k+/mo' }
const SEGMENT_LABEL: Record<string, string> = { office: 'Office', medical: 'Medical', school: 'School & community', partner: 'Venue & partner' }
const STATUSES: Record<string, string> = { new: 'New', researching: 'Researching', contact_found: 'Contact found', queued: 'Queued', contacted: 'Contacted', won: 'Won', not_a_fit: 'Not a fit' }

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!configured)
  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true) })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  if (!ready) return <Shell><p role="status">Loading…</p></Shell>
  if (configured && !session) return <Shell><SignIn /></Shell>
  return <Shell signedIn={Boolean(session)}><Console /></Shell>
}

function Shell({ children, signedIn }: { children: ReactNode; signedIn?: boolean }) {
  return <div className="shell">
    <header><strong>Let Cate Cook</strong> <span className="beta">{configured ? 'Beta' : 'Preview'}</span>
      <span className="spacer" />
      <span className="muted small">Separate from the live Cate app</span>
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
    <p className="hint">Use your Cate login.</p>
    <label>Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
  </form>
}

function PreviewBar({ onSample, onCleared, onCode, needsCode }: { onSample: () => void; onCleared: () => void; onCode: () => void; needsCode: boolean }) {
  const [code, setCode] = useState(''); const hasCode = !needsCode
  return <div className="card preview">
    <div><strong>Preview mode.</strong> Everything you add is saved in this browser only. Nothing is sent to anyone, and nothing touches Cate's database.</div>
    <div className="row-inline">
      {hasCode ? null : <form className="row-inline" onSubmit={e => { e.preventDefault(); betaCode.set(code.trim()); setCode(''); onCode() }}>
        <input type="password" aria-label="Beta access code" placeholder="Beta access code" value={code} onChange={e => setCode(e.target.value)} required />
        <button>Unlock Google Places</button></form>}
      <button className="chip" onClick={onSample}>Load sample restaurant</button>
      <button className="link" onClick={() => { if (confirm('Clear everything saved in this browser?')) { clearPreview(); onCleared() } }}>Clear preview data</button>
    </div>
  </div>
}

function Console() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [blocked, setBlocked] = useState(''); const [usage, setUsage] = useState<Usage | null>(null); const [needsCode, setNeedsCode] = useState(false)
  const load = useCallback(async () => {
    const ok = await store.ready(); if (!ok.ok) { setBlocked(ok.reason); return }
    setRestaurants(await store.restaurants())
  }, [])
  const refreshUsage = useCallback(() => { placesUsage().then(u => { setUsage(u); setNeedsCode(false) }).catch((e: Error) => { setUsage(null); setNeedsCode(/access code/i.test(e.message)) }) }, [])
  useEffect(() => { void load(); refreshUsage() }, [load, refreshUsage])
  async function loadSample() {
    const id = await store.addRestaurant(SAMPLE_RESTAURANT)
    await store.addProspects(sampleProspects(id)); await load(); setSelected(id)
  }
  if (blocked) return <p className="notice">{blocked}</p>
  const current = restaurants.find(r => r.id === selected)
  return <>
    {store.mode === 'preview' && <PreviewBar needsCode={needsCode} onSample={loadSample} onCleared={() => { setSelected(null); void load() }} onCode={refreshUsage} />}
    <div className="grid">
      <section>
        <AddRestaurant onAdded={id => { void load(); setSelected(id); refreshUsage() }} />
        <div className="card">
          <h2>Restaurants</h2>
          {!restaurants.length && <p className="muted">None yet. Add one by Google Place ID{store.mode === 'preview' ? ', or load the sample' : ''}.</p>}
          <ul className="list">{restaurants.map(r => <li key={r.id}>
            <button className={r.id === selected ? 'row active' : 'row'} onClick={() => setSelected(r.id)}>
              <span>{r.name}</span><span className="muted small">{r.price_tier ? TIERS[r.price_tier] : 'Tier not set'}</span>
            </button></li>)}</ul>
        </div>
        {usage && <div className="card small"><h3>Google Places this month</h3>
          <p>Restaurant lookups: {usage.usage.details_enterprise} of {usage.caps.details_enterprise}</p>
          <p>Territory searches: {usage.usage.text_pro ?? 0} of {usage.caps.text_pro ?? 4500}</p>
          <p>Email checks (Reoon): {usage.usage.reoon ?? 0} of {usage.caps.reoon ?? 300}</p>
          <p className="hint">Caps stay under Google's free tier. Calls stop at the cap.</p></div>}
      </section>
      <section>{current ? <RestaurantDetail key={current.id} restaurant={current} onChanged={() => { void load(); refreshUsage() }} /> : <div className="card muted">Pick a restaurant to see its territory and strategy.</div>}</section>
    </div>
  </>
}

function AddRestaurant({ onAdded }: { onAdded: (id: string) => void }) {
  const [placeId, setPlaceId] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { restaurant: p } = await lookupRestaurant(placeId.trim())
      const id = await store.addRestaurant({
        google_place_id: p.placeId, name: p.name, address: p.address || null, phone: p.phone || null, website: p.website || null,
        google_maps_uri: p.mapsUrl || null, google_price_level: p.priceLevel || null, google_types: p.types,
        latitude: p.location.latitude, longitude: p.location.longitude, location_fetched_at: new Date().toISOString(),
      })
      setPlaceId(''); onAdded(id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed') } finally { setBusy(false) }
  }
  return <form className="card" onSubmit={submit}>
    <h2>Add a restaurant</h2>
    <label>Google Place ID<input required placeholder="ChIJ…" value={placeId} onChange={e => setPlaceId(e.target.value)} /></label>
    <p className="hint">Find it with Google's <a href="https://developers.google.com/maps/documentation/places/web-service/place-id" target="_blank" rel="noreferrer">Place ID finder</a>. Name, address, phone, website and price level fill in.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={busy}>{busy ? 'Looking up…' : 'Add restaurant'}</button>
  </form>
}

function RestaurantDetail({ restaurant: r, onChanged }: { restaurant: Restaurant; onChanged: () => void }) {
  const [prospects, setProspects] = useState<Prospect[]>([])
  const [radius, setRadius] = useState(10); const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(''); const [error, setError] = useState('')
  const [filter, setFilter] = useState<number>(30); const [open, setOpen] = useState<string | null>(null)
  const loadProspects = useCallback(async () => { setProspects(await store.prospects(r.id)) }, [r.id])
  useEffect(() => { void loadProspects() }, [loadProspects])

  async function update(fields: Partial<Restaurant>) {
    try { await store.updateRestaurant(r.id, fields); onChanged() } catch (e) { setError(e instanceof Error ? e.message : 'Could not save') }
  }
  async function setStatus(p: Prospect, status: string) {
    try { await store.updateProspect(p.id, { status }); await loadProspects() } catch (e) { setError(e instanceof Error ? e.message : 'Could not save') }
  }
  async function find() {
    if (r.latitude == null || r.longitude == null) { setError('No location on file (Google allows keeping it 30 days). Re-add the restaurant by its Place ID to refresh it.'); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await searchTerritory({ latitude: r.latitude, longitude: r.longitude }, radius)
      const now = new Date().toISOString()
      await store.addProspects(result.organizations.map(o => ({
        restaurant_id: r.id, google_place_id: o.placeId, name: o.name, address: o.address || null, google_maps_uri: o.mapsUrl || null,
        primary_type: o.primaryType || null, segment: o.segment, buyer_type: o.buyerType, fit_score: null, distance_miles: o.distanceMiles,
        radius_band: o.distanceMiles <= 10 ? 10 : o.distanceMiles <= 20 ? 20 : 30,
        latitude: o.location.latitude, longitude: o.location.longitude, location_fetched_at: now,
      })))
      setMessage(`Found ${result.organizations.length} within ${radius} mi using ${result.requests} Google searches (one per buyer type).${result.warnings.length ? ' Some buyer types failed: ' + result.warnings.join('; ') : ''}`)
      await loadProspects(); onChanged(); setFilter(Math.max(filter, radius))
    } catch (e) { setError(e instanceof Error ? e.message : 'Search failed') } finally { setBusy(false) }
  }
  const toggleService = (s: string) => update({ service_types: r.service_types.includes(s) ? r.service_types.filter(x => x !== s) : [...r.service_types, s] })
  const shown = prospects.filter(p => p.distance_miles <= filter).map(p => ({ ...p, fit: fitScore(r, p) })).sort((a, b) => b.fit.score - a.fit.score)
  const counts = [10, 20, 30].map(m => prospects.filter(p => p.distance_miles <= m).length)
  const plays = buildStrategy(r, prospects)
  const sample = r.google_place_id.startsWith('SAMPLE_')

  return <>
    <div className="card">
      <h2>{r.name}</h2>
      <p className="muted">{r.address}{r.phone ? ` · ${r.phone}` : ''}{r.google_price_level ? ` · Google price: ${r.google_price_level.replace('PRICE_LEVEL_', '').toLowerCase().replace('_', ' ')}` : ''}
        {r.website && <> · <a href={r.website} target="_blank" rel="noreferrer">website</a></>}{r.google_maps_uri && <> · <a href={r.google_maps_uri} target="_blank" rel="noreferrer">map</a></>}</p>
      <h3>Classification</h3>
      <div className="fields">
        <label>Price tier (per person)<select value={r.price_tier || ''} onChange={e => update({ price_tier: e.target.value || null })}>
          <option value="">Not set</option>{Object.entries(TIERS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label>Catering volume today<select value={r.volume_band || ''} onChange={e => update({ volume_band: e.target.value || null })}>
          <option value="">Not set</option>{Object.entries(BANDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label>Cate offer<select value={r.cate_offer || ''} onChange={e => update({ cate_offer: e.target.value || null })}>
          <option value="">Not set</option><option value="catering_partnership">Catering partnership ($995/mo)</option><option value="group_dining">Group Dining ($199/mo)</option></select></label>
        <label>Outreach sends from<select value={r.sending_mode} onChange={e => update({ sending_mode: e.target.value })}>
          <option value="cate_portfolio">Cate portfolio manager</option><option value="restaurant_inbox">Restaurant's inbox</option><option value="both">Both</option></select></label>
      </div>
      <div className="row-inline" role="group" aria-label="Service types">
        {Object.entries(SERVICES).map(([v, l]) => <button key={v} aria-pressed={r.service_types.includes(v)} className={r.service_types.includes(v) ? 'chip active' : 'chip'} onClick={() => toggleService(v)}>{l}</button>)}
      </div>
    </div>

    <div className="card">
      <h2>Strategy</h2>
      <div className="plays">{plays.map(play => <div key={play.key} className="play">
        <h3>{play.title} <span className="muted">({play.prospects.length})</span></h3>
        <p className="hint">{play.why}</p>
        <ul>{play.prospects.map(p => <li key={p.id}><button className="link" onClick={() => { setOpen(p.id); document.getElementById(`p-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }}>{p.name}</button> <span className="muted small">{BUYERS[p.buyer_type || '']?.label ?? ''} · {p.distance_miles} mi · fit {p.fit}</span></li>)}
          {!play.prospects.length && <li className="muted">Run a territory search to fill this in.</li>}</ul>
      </div>)}</div>
    </div>

    <div className="card">
      <h2>Territory</h2>
      {!sample && <><div className="row-inline">
        {[10, 20, 30].map(m => <button key={m} className={m === radius ? 'chip active' : 'chip'} onClick={() => setRadius(m)}>{m} mi</button>)}
        <button onClick={find} disabled={busy}>{busy ? 'Searching…' : 'Find organizations'}</button>
      </div>
      <p className="hint">Searches {Object.keys(BUYERS).length} buyer types that order catering (offices, law and accounting firms, practices, hospitals, schools, universities, churches, hotels, venues and more) across the whole radius: {Object.keys(BUYERS).length} Google requests, up to 20 best matches each.</p></>}
      {sample && <p className="hint">Sample data. Add a real restaurant by Place ID to search Google.</p>}
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row-inline" role="group" aria-label="Show within">
        {[10, 20, 30].map((m, i) => <button key={m} className={m === filter ? 'chip active' : 'chip'} onClick={() => setFilter(m)}>Within {m} mi · {counts[i]}</button>)}
      </div>
      <p className="hint">Ranked by fit. Click an organization for the reasoning and a plan for that prospect.</p>
      <table><thead><tr><th>Organization</th><th>Type</th><th>Miles</th><th>Fit</th><th>Status</th></tr></thead><tbody>
        {shown.map(p => <Fragment key={p.id}><tr id={`p-${p.id}`} className={open === p.id ? 'open' : ''}>
          <td><button className="link strong" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{p.name}</button><div className="muted small">{p.address}</div></td>
          <td>{BUYERS[p.buyer_type || '']?.label ?? SEGMENT_LABEL[p.segment]}</td><td>{p.distance_miles}</td>
          <td><span className={`fit fit-${p.fit.score >= 70 ? 'high' : p.fit.score >= 50 ? 'mid' : 'low'}`}>{p.fit.score}</span></td>
          <td><select aria-label={`Status for ${p.name}`} value={p.status} onChange={e => setStatus(p, e.target.value)}>{Object.entries(STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td></tr>
          {open === p.id && <tr className="plan-row"><td colSpan={5}><ProspectPanel restaurant={r} prospect={p} reasons={p.fit.reasons} onChanged={loadProspects} /></td></tr>}</Fragment>)}
        {!shown.length && <tr><td colSpan={5} className="muted">No organizations yet.</td></tr>}
      </tbody></table>
    </div>
  </>
}

function ProspectPanel({ restaurant, prospect, reasons, onChanged }: { restaurant: Restaurant; prospect: Prospect; reasons: string[]; onChanged: () => void }) {
  const plan = prospectPlan(restaurant, prospect)
  return <div className="plan">
    <div>
      <h4>Why this prospect</h4>
      <ul>{reasons.map(x => <li key={x}>{x}</li>)}</ul>
      <Evidence prospect={prospect} />
      <Contacts prospect={prospect} bookers={plan?.bookers ?? []} onChanged={onChanged} />
    </div>
    {plan ? <div>
      <h4>Best-guess plan</h4>
      <p><strong>{plan.offer}</strong></p>
      <p><strong>Likely occasions:</strong> {plan.occasions.join('; ')}.</p>
      <p><strong>Opening move:</strong> {plan.opener}</p>
      <p><strong>Sample:</strong> {plan.sample}</p>
      <p><strong>Timing:</strong> {plan.timing}</p>
      <h4>Sequence</h4>
      <ol>{plan.followUp.map(x => <li key={x}>{x}</li>)}</ol>
      <p className="hint">Based on what organizations of this type usually do. Nothing is sent from here.</p>
    </div> : <p className="muted">No plan yet for this kind of organization.</p>}
  </div>
}

const BUYS_LABEL: Record<string, string> = { strong: 'Buys food for groups', some: 'Runs gatherings', none_found: 'No evidence found', against: 'Evidence against', unknown: 'Not assessed' }

// Base assessment from their website (rules, no AI yet). Plain output; the UI is still to be designed.
function Evidence({ prospect }: { prospect: Prospect }) {
  const a = prospect.research?.assessment
  if (!a) return null
  return <div className="evidence">
    <h4>What their website shows</h4>
    <p><strong>{BUYS_LABEL[a.buys_food]}</strong> · {a.confidence} confidence · {a.score_adjust >= 0 ? '+' : ''}{a.score_adjust} to fit</p>
    <p>{a.summary}</p>
    {a.signals.length > 0 && <ul>{a.signals.map(s => <li key={s.kind + s.quote}>
      {s.weight < 0 ? 'Against: ' : ''}{s.label}: “{s.quote}” <a className="small" href={s.source} target="_blank" rel="noreferrer">source</a>
    </li>)}</ul>}
    {a.headcount && <p className="small">Size: {a.headcount.value.toLocaleString()} {a.headcount.what} (“{a.headcount.quote}”)</p>}
  </div>
}

const VERIFY_LABEL: Record<string, string> = { safe: 'Verified', invalid: 'Invalid', disabled: 'Disabled', disposable: 'Disposable', inbox_full: 'Inbox full', catch_all: 'Catch-all (unconfirmed)', role_account: 'Shared inbox', spamtrap: 'Spam trap: do not use', unknown: 'Unknown', pending: 'Still checking' }

function Contacts({ prospect: p, bookers, onChanged }: { prospect: Prospect; bookers: string[]; onChanged: () => void }) {
  const [busy, setBusy] = useState(''); const [error, setError] = useState('')
  const r = p.research
  async function save(research: Research, safeFound = false) {
    const status = ['new', 'researching'].includes(p.status) && (safeFound || research.people.length) ? 'contact_found' : p.status === 'new' ? 'researching' : p.status
    await store.updateProspect(p.id, { research, status }); onChanged()
  }
  async function find() {
    setBusy('find'); setError('')
    try { const found = await researchProspect(p.google_place_id); await save({ ...found, checked_at: new Date().toISOString(), verified: {} }) }
    catch (e) { setError(e instanceof Error ? e.message : 'Research failed') } finally { setBusy('') }
  }
  async function verify(email: string) {
    if (!r) return
    setBusy(email); setError('')
    try { const v = await verifyEmail(email); await save({ ...r, verified: { ...(r.verified || {}), [email]: { status: v.status, safe: v.safe, score: v.score } } }, v.safe) }
    catch (e) { setError(e instanceof Error ? e.message : 'Verification failed') } finally { setBusy('') }
  }
  const badge = (email: string) => { const v = r?.verified?.[email]; return v ? <span className={`fit ${v.safe ? 'fit-high' : v.status === 'catch_all' || v.status === 'pending' ? 'fit-mid' : 'fit-low'}`}>{VERIFY_LABEL[v.status] ?? v.status}</span> : <button className="chip small" disabled={!!busy} onClick={() => verify(email)}>{busy === email ? 'Checking…' : 'Verify'}</button> }
  return <>
    <h4>Who to reach</h4>
    {!r && <>
      <p className="hint">Usually: {bookers.join(', ')}.</p>
      <button disabled={!!busy || p.google_place_id.startsWith('SAMPLE_')} onClick={find}>{busy === 'find' ? 'Reading their website…' : 'Find contacts'}</button>
      <p className="hint">Gets their website from Google (1 lookup), reads their team and contact pages, and lists who books.</p>
    </>}
    {r && <div className="contacts">
      {r.website && <p><a href={r.website} target="_blank" rel="noreferrer">{r.domain || r.website}</a>{r.phone ? ` · ${r.phone}` : ''}</p>}
      {r.people.length > 0 && <ul className="people">{r.people.map(person => <li key={person.name}>
        <strong>{person.name}</strong>, {person.title} <a className="small" href={person.source} target="_blank" rel="noreferrer">source</a>
        {person.email && <div>{person.email} {badge(person.email)}</div>}
        {!person.email && person.guesses.length > 0 && <div className="small">Likely email (guessed{r.pattern ? ` from the ${r.pattern} format on their site` : ''}):
          {person.guesses.map(g => <div key={g}>{g} {badge(g)}</div>)}</div>}
      </li>)}</ul>}
      {r.emails.filter(e => e.onDomain || r.emails.length < 4).length > 0 && <><p className="small"><strong>Emails on their site</strong></p>
        <ul>{r.emails.filter(e => e.onDomain || r.emails.length < 4).slice(0, 6).map(e => <li key={e.email}>{e.email}{e.role ? ' (shared inbox)' : ''} {badge(e.email)}</li>)}</ul></>}
      {r.phones.length > 0 && <p className="small"><strong>Phone:</strong> {r.phones.slice(0, 3).join(' · ')}</p>}
      {r.note && <p className="hint">{r.note}</p>}
      <p className="hint">Checked {r.checked_at ? new Date(r.checked_at).toLocaleDateString() : ''} from {r.pages.length} page{r.pages.length === 1 ? '' : 's'}. <button className="link" disabled={!!busy} onClick={find}>Check again</button></p>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </>
}
