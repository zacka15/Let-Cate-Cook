import {contactOptions, canCheck} from './cook/plan'
import { Fragment, useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, supabase } from './supabase'
import { betaCode, cateCustomers, findRestaurants, lookupRestaurant, placesUsage, researchProspect, searchTerritory, verifyEmail, type CateCustomer, type PlaceMatch, type Usage } from './places'
import { matchCustomer } from '../server/customer-keys.mjs'
import { clearPreview, store, type Prospect, type Research, type Restaurant } from './store'
import { mergeResearch, verificationState, panelOnly } from './contactPolicy'
import { buildStrategy } from './strategy'
import { BUYERS, GROUPS, fitScore, groupOf, prospectBrief, prospectPlan } from './buyers'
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
    <div><a href="/cook/" style={{display:'inline-block',background:'#164839',color:'#fff',padding:'9px 14px',borderRadius:8,fontWeight:700,textDecoration:'none',marginRight:12}}>Try the new restaurant preview →</a> Preview mode. Changes stay in this browser.</div>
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
          <p className="hint">Calls stop at the configured monthly limit.</p></div>}
      </section>
      <section>{current ? <RestaurantDetail key={current.id} restaurant={current} refreshUsage={refreshUsage} onChanged={() => { void load(); refreshUsage() }} /> : <div className="card muted">Pick a restaurant to see its territory and strategy.</div>}</section>
    </div>
  </>
}

function AddRestaurant({ onAdded }: { onAdded: (id: string) => void }) {
  const [query, setQuery] = useState(''); const [matches, setMatches] = useState<PlaceMatch[] | null>(null)
  const [busy, setBusy] = useState(''); const [error, setError] = useState('')
  async function search(event: FormEvent) {
    event.preventDefault(); setBusy('search'); setError(''); setMatches(null)
    const q = query.trim()
    try {
      // A pasted Place ID still works.
      if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(q)) return await add(q)
      const { matches } = await findRestaurants(q); setMatches(matches)
      if (!matches.length) setError('No matches on Google. Try the name with the neighborhood or city.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Search failed') } finally { setBusy(b => b === 'search' ? '' : b) }
  }
  async function add(placeId: string) {
    setBusy(placeId); setError('')
    try {
      const { restaurant: p } = await lookupRestaurant(placeId)
      const id = await store.addRestaurant({
        google_place_id: p.placeId, name: p.name, address: p.address || null, phone: p.phone || null, website: p.website || null,
        google_maps_uri: p.mapsUrl || null, google_price_level: p.priceLevel || null, google_types: p.types,
        latitude: p.location.latitude, longitude: p.location.longitude, location_fetched_at: new Date().toISOString(),
      })
      setQuery(''); setMatches(null); onAdded(id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed') } finally { setBusy('') }
  }
  return <form className="card" onSubmit={search}>
    <h2>Add a restaurant</h2>
    <label>Restaurant name<input required placeholder="e.g. Salento Italia Nashville" value={query} onChange={e => setQuery(e.target.value)} /></label>
    <button disabled={!!busy}>{busy === 'search' ? 'Searching…' : 'Find on Google'}</button>
    {matches && matches.length > 0 && <ul className="list matches">{matches.map(m => <li key={m.placeId}>
      <button type="button" className="row" disabled={!!busy} onClick={() => add(m.placeId)}>
        <span><strong>{m.name}</strong><br /><span className="small muted">{m.address}</span></span>
        <span className="small">{busy === m.placeId ? 'Adding…' : 'Add'}</span>
      </button></li>)}</ul>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>
}

function RestaurantDetail({ restaurant: r, onChanged, refreshUsage }: { refreshUsage: () => void; restaurant: Restaurant; onChanged: () => void }) {
  const [prospects, setProspects] = useState<Prospect[]>([])
  const [radius, setRadius] = useState(10); const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(''); const [error, setError] = useState('')
  const [filter, setFilter] = useState<number>(30); const [group, setGroup] = useState('all'); const [open, setOpen] = useState<string | null>(null)
  const loadProspects = useCallback(async () => { setProspects(await store.prospects(r.id)) }, [r.id])
  // Organizations that already order from a Cate restaurant (team mode only; empty in preview).
  const [customers, setCustomers] = useState<CateCustomer[]|null>(null)
  const [historyFailed,setHistoryFailed]=useState(false)
  useEffect(() => { cateCustomers().then(x => {if(!Array.isArray(x.customers))throw Error();setCustomers(x.customers)}).catch(() => setHistoryFailed(true)) }, [])
  const customerOf = useCallback((p: Prospect) => customers?.length ? matchCustomer({ name: p.name, website: p.research?.website }, customers) : null, [customers])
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
  const inRange = prospects.filter(p => p.distance_miles <= filter)
  const groupCounts = Object.fromEntries(GROUPS.map(g => [g.key, inRange.filter(p => groupOf(p.buyer_type) === g.key).length]))
  const shown = inRange.filter(p => group === 'all' || groupOf(p.buyer_type) === group).map(p => ({ ...p, fit: fitScore(r, p) })).sort((a, b) => b.fit.score - a.fit.score)
  const counts = [10, 20, 30].map(m => prospects.filter(p => p.distance_miles <= m).length)
  const plays = customers ? buildStrategy(r, prospects, customerOf) : []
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
      {!customers&&<p role="status">{historyFailed?'Customer history unavailable. Outreach recommendations paused. Reload to retry.':'Checking buyer history…'}</p>}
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
      <div className="row-inline" role="group" aria-label="Prospect type">
        <button className={group === 'all' ? 'chip active' : 'chip'} onClick={() => setGroup('all')}>All types · {inRange.length}</button>
        {GROUPS.map(g => <button key={g.key} className={group === g.key ? 'chip active' : 'chip'} onClick={() => setGroup(g.key)}>{g.label} · {groupCounts[g.key]}</button>)}
      </div>
      <p className="hint">Ranked by fit. Click an organization for the reasoning and a plan for that prospect.</p>
      <table><thead><tr><th>Organization</th><th>Type</th><th>Miles</th><th>Fit</th><th>Status</th></tr></thead><tbody>
        {shown.map(p => <Fragment key={p.id}><tr id={`p-${p.id}`} className={open === p.id ? 'open' : ''}>
          <td><button className="link strong" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{p.name}</button>{(() => { const c = customerOf(p); return c ? <span className="tag cust" title={`Last order ${c.last ?? 'unknown'}`}> Orders from {c.restaurant} · {c.orders}×</span> : null })()}<div className="muted small">{p.address}</div></td>
          <td>{BUYERS[p.buyer_type || '']?.label ?? SEGMENT_LABEL[p.segment]}</td><td>{p.distance_miles}</td>
          <td><span className={`fit fit-${p.fit.score >= 70 ? 'high' : p.fit.score >= 50 ? 'mid' : 'low'}`}>{p.fit.score}</span></td>
          <td><select aria-label={`Status for ${p.name}`} value={p.status} onChange={e => setStatus(p, e.target.value)}>{Object.entries(STATUSES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td></tr>
          {open === p.id && customers && <tr className="plan-row"><td colSpan={5}><ProspectPanel restaurant={r} refreshUsage={refreshUsage} prospect={p} customer={customerOf(p)} onChanged={loadProspects} /></td></tr>}</Fragment>)}
        {!shown.length && <tr><td colSpan={5} className="muted">No organizations yet.</td></tr>}
      </tbody></table>
    </div>
  </>
}

function ProspectPanel({ restaurant, prospect, customer, onChanged, refreshUsage }: { refreshUsage: () => void; restaurant: Restaurant; prospect: Prospect; customer?: CateCustomer | null; onChanged: () => void }) {
  const brief = prospectBrief(restaurant, prospect), plan = prospectPlan(restaurant, prospect)
  if (!brief || !plan) return <p className="muted">No plan yet for this kind of organization.</p>
  const a = prospect.research?.assessment
  if(restaurant.cate_offer==='group_dining'||['not_a_fit','do_not_contact','blocked','opted_out'].includes(prospect.status)||a?.site_mismatch||a?.located_elsewhere?.length||a?.buys_food==='against')return <p>Hold catering outreach. Check service, restrictions and location.</p>
  return <div className="brief">
    <p className="brief-offer"><strong>{brief.offer}</strong> · aim for {brief.goal}</p>
    <ul className="brief-why">{brief.reasons.map(x => <li key={x}>{x}</li>)}</ul>
    <p className="brief-facts">{brief.facts.map(f => <span key={f} className="tag">{f}</span>)}{brief.warnings.map(w => <span key={w} className="tag warn">{w}</span>)}</p>
    {customer
      ? <p className="cust-note"><strong>Already a Cate customer:</strong> orders from {customer.restaurant} ({customer.orders} orders{customer.last ? `, last ${customer.last}` : ''}). No cold outreach or sample drop: offer {restaurant.name} only through an opt-in suggestion or the rotation program.</p>
      : <p><strong>Next:</strong> {brief.move}</p>}
    <Contacts key={prospect.id} refreshUsage={refreshUsage} prospect={prospect} askFor={brief.askFor} onChanged={onChanged} />
    <details className="more"><summary>More</summary>
      {a && a.signals.length > 0 && <><h4>From their website</h4>
        <ul>{a.signals.map(s => <li key={s.kind + s.quote}>{s.weight < 0 ? 'Against: ' : ''}“{s.quote}” <a className="small" href={s.source} target="_blank" rel="noreferrer">source</a></li>)}</ul></>}
      <h4>Occasions</h4><p>{plan.occasions.join('; ')}.</p>
      <h4>Opening</h4><p>{plan.opener}</p>
      <h4>Timing</h4><p>{plan.timing}</p>
    </details>
  </div>
}

const VERIFY_LABEL: Record<string, string> = { safe: 'Verified', invalid: 'Invalid', disabled: 'Disabled', disposable: 'Disposable', inbox_full: 'Inbox full', catch_all: 'Catch-all (unconfirmed)', role_account: 'Shared inbox', spamtrap: 'Spam trap: do not use', unknown: 'Unknown', pending: 'Still checking' }

function Contacts({ prospect: p, askFor, onChanged, refreshUsage }: { refreshUsage: () => void; prospect: Prospect; askFor: string[]; onChanged: () => void }) {
  const [busy, setBusy] = useState(''); const [error, setError] = useState('')
  const [temporary, setTemporary] = useState<Research | null>(null)
  const r = temporary || p.research, sample = p.google_place_id.startsWith('SAMPLE_')
  async function save(research: Research, safeFound = false) {
    // On the original Team schema select('*') omits the research column.
    // Keep results in this panel only until the persistence release.
    if (panelOnly(store.mode, p)) { setTemporary(research); return }
    const status = ['new', 'researching'].includes(p.status) && (safeFound || research.people.length) ? 'contact_found' : p.status === 'new' ? 'researching' : p.status
    await store.updateProspect(p.id, { research, status }); onChanged()
  }
  async function find() {
    setBusy('find'); setError('')
    try { const found = await researchProspect(p.google_place_id); await save(mergeResearch(found, r)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Research failed') } finally { setBusy(''); refreshUsage() }
  }
  async function verify(email: string) {
    if (!r || !canCheck(r,email)) return
    setBusy(email); setError('')
    try {
      const v = await verifyEmail(email)
      if (v.email.toLowerCase() !== email.toLowerCase()) throw new Error('The verifier returned another address. Check again.')
      await save({ ...r, verified: { ...(r.verified || {}), [email]: { status: v.status, safe: v.safe, score: v.score } } }, verificationState(v) === 'safe')
    } catch (e) { setError(e instanceof Error ? e.message : 'Verification failed') } finally { setBusy(''); refreshUsage() }
  }
  const badge = (email: string) => {
    const check = r?.verified?.[email], state = verificationState(check)
    const retry = state === 'retry'
    return <>
      {check && <span className={'fit ' + (state === 'safe' ? 'fit-high' : retry ? 'fit-mid' : 'fit-low')}>
        {state === 'safe' ? 'Mailbox verified' : check.status === 'safe' ? 'Do not send' : VERIFY_LABEL[check.status] ?? 'Unconfirmed'}
      </span>}
      {(!check || retry) && <button className="chip small" disabled={!!busy || sample} onClick={() => verify(email)}>
        {busy === email ? 'Checking…' : retry ? 'Check again' : 'Verify'}</button>}
    </>
  }
  if (!r) return <p className="brief-who"><strong>Contact:</strong> ask for the {askFor.join(' or ')}.{' '}
    <button className="chip small" disabled={!!busy || sample} onClick={find}>{busy === 'find' ? 'Reading their website…' : 'Find contacts'}</button>
    {error && <span className="error" role="alert"> {error}</span>}</p>
  const [top,...others] = contactOptions(r).people
  const email = top?.options[0]?.email
  return <div className="brief-who">
    {temporary && <p role="status" className="notice">Team saving is unavailable. These results last only while this contact panel is open.</p>}
    <p><strong>Contact:</strong> {top ? <>{top.name}, {top.title}</> : <>ask for the {askFor.join(' or ')}</>}
      {email && <> · {email}{top?.options[0]?.kind === 'Guessed' ? ' (inferred, unconfirmed)' : ''} {badge(email)}</>}
      {!email && r.phones[0] && <> · {r.phones[0]}</>}</p>
    {(others.length > 0 || r.phones.length > 0) && <details className="more"><summary>{others.length ? `${others.length} more contact${others.length === 1 ? '' : 's'}` : 'Phone numbers'}</summary>
      <ul>{others.map(o => <li key={o.name}>{o.name}, {o.title}{o.options.map(e=><span key={e.email}> · {e.email}{e.kind==='Guessed'?' (inferred, unconfirmed)':''} {badge(e.email)}</span>)}</li>)}
        {r.phones.length > 0 && <li>{r.phones.slice(0, 3).join(' · ')}</li>}</ul></details>}
    <p className="hint">{r.website && <><a href={r.website} target="_blank" rel="noreferrer">{r.domain || 'website'}</a> · </>}checked {r.checked_at ? new Date(r.checked_at).toLocaleDateString() : ''}{!sample && <> · <button className="link" disabled={!!busy} onClick={find}>{busy === 'find' ? 'Reading…' : 'check again'}</button></>}</p>
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}
