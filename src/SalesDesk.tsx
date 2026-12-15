import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BUYERS } from './buyers'
import { checkInbox, type InboxCheck } from './places'
import { store, type Restaurant } from './store'
import { canResearch, loadDesk, researchBatch, saveActivity } from './deskData'
import { cents, draftFor, eligibleRecipients, kinds, outcomes, paused, sequence, today, type Entry, type Kind, type Task } from './sales'
import './sales.css'

const lanes = {all:'All',due:'Due now',acquire:'New business',retain:'Repeat buyers',later:'Upcoming',review:'Review',paused:'Paused'}
type Filter = keyof typeof lanes
const money = (v: number) => (v / 100).toLocaleString('en-US',{style:'currency',currency:'USD'})
const short = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
const message = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Refresh and try again.'

function Results({rows, day}: {rows: Task[]; day: string}) {
  const m = outcomes(rows.flatMap(t => t.history))
  return <div className="sales-summary">
    <div><span>Due now</span><strong>{rows.filter(t => t.lane === 'due').length}</strong><small>{rows.filter(t => t.lane === 'due' && t.due && t.due < day).length} overdue</small></div>
    <div><span>Tastings converted</span><strong>{m.converted} / {m.drops}</strong><small>{m.rate == null ? 'No deliveries logged' : (m.rate * 100).toFixed(1) + '% of deliveries'}</small></div>
    <div><span>Sales from tastings</span><strong>{money(m.credited)}</strong><small>{money(m.sales)} across all paid orders</small></div>
    <div><span>Recorded tasting costs</span><strong>{m.drops === m.missing ? '—' : money(m.cost)}</strong><small>{!m.drops ? 'No deliveries logged' : m.missing ? m.missing + ' of ' + m.drops + ' costs unknown' : 'All delivered costs recorded'}</small></div>
  </div>
}

function LogForm({t,day,save,busy}: {t: Task;day: string;save: (entry: Entry)=>void;busy: boolean}) {
  const stopped = t.decision?.route === 'blocked' || t.history.some(a => a.kind === 'opt_out')
  const locked = t.prospect.status === 'not_a_fit' || stopped
  const waiting = paused(t.history,day)
  const outreach = !locked && !waiting && t.lane !== 'review' && (!t.decision || t.decision.route === 'new')
  const options: Kind[] = ['note','reply','order']
  if (outreach) options.push('outbound','scheduled')
  else if (!locked && !waiting && t.lane === 'review' && t.recommendation?.kind === 'progress') options.push('outbound')
  if (!locked) {
    if (!waiting) options.push('drop')
    options.push(waiting ? 'resume' : 'hold','closed')
  }
  if (!stopped) options.push('opt_out')
  const [kind,setKind] = useState<Kind>('note')
  const [error,setError] = useState('')
  const [date,setDate] = useState(day)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const fields = new FormData(e.currentTarget)
    const field = (key: string) => String(fields.get(key) || '').trim()
    try {
      const entry: Entry = {kind,happened_on:date,note:field('note'),contact_name:field('contact') || null,
        next_on:field('next') || null,amount_cents:cents(field('amount')),order_ref:field('ref') || null,sample_id:field('sample') || null}
      if (kind === 'opt_out' && !confirm('Stop outreach to this location across the whole team? This cannot be undone from the sales desk.')) return
      save(entry)
    } catch(e) { setError(message(e)) }
  }
  return <form className="sales-form" onSubmit={submit}>
    <h3>Record activity</h3>
    <div className="fields">
      <label>Activity<select value={kind} onChange={e => {setKind(e.target.value as Kind);setError('')}}>
        {options.map(k => <option key={k} value={k}>{kinds[k]}</option>)}</select></label>
      <label>Occurred on<input type="date" max={day} value={date} onChange={e => setDate(e.target.value)} required /></label>
    </div>
    <div key={kind}>
      {kind === 'order' && <>
        <div className="fields"><label>Paid order ID<input name="ref" placeholder="Unique across kitchens" required maxLength={150}/></label>
          <label>Food sales ($)<input name="amount" type="number" min="0.01" step="0.01" required /></label></div>
        <label>Which tasting led to this order?
          <select name="sample" key={date}><option value="">No confirmed link</option>
            {t.history.filter(a => a.kind === 'drop' && a.happened_on <= date).map(a =>
              <option value={a.id} key={a.id}>{a.happened_on} · {a.contact_name || t.prospect.name} · #{a.seq}</option>)}</select>
        </label><p className="hint">For a referral, log the order under the tasting host and enter the actual payer below. The two identities stay separate.</p>
      </>}
      {kind === 'drop' && <label>Actual tasting cost ($)<input name="amount" type="number" min="0" step="0.01" placeholder="Leave blank if unknown" />
        <span className="hint">Use actual costs. Menu price can overstate what was delivered.</span></label>}
      {kind === 'closed' && <p className="hint">Release this restaurant’s claim on this location. If the buyer opted out, choose Do not contact instead.</p>}
      {!['hold','resume','opt_out','closed'].includes(kind) && <label>{kind === 'order' ? 'Paying organizer or company' : 'Contact or department'}
        <input name="contact" maxLength={200} required={kind === 'order'}/></label>}
      {!['note','resume','opt_out','closed'].includes(kind) && <label>{kind === 'scheduled' ? 'Tasting date' : kind === 'hold' ? 'Review after (blank to wait indefinitely)' : 'Next review (optional)'}
        <input type="date" name="next" min={date} required={kind === 'scheduled'}/></label>}
      {kind === 'outbound' && <p className="hint">Record a call or email you already made. This form cannot send messages.</p>}
      <label>Notes<textarea name="note" rows={2} maxLength={4000} required={kind === 'note' || kind === 'reply'} placeholder="What did the organizer say?"/></label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={busy}>Save activity</button>
  </form>
}

function Detail({t,day,busy,record}: {t: Task;day: string;busy: boolean;record:(entry:Entry)=>void}) {
  const p=t.prospect
  const addresses = eligibleRecipients(p)
  const [recipient,setRecipient] = useState(addresses[0] || '')
  const [copy,setCopy] = useState(() => draftFor(t,addresses[0] || ''))
  const [mail,setMail] = useState<InboxCheck | null>(null)
  const [checking,setChecking] = useState(false)
  const [mailError,setMailError] = useState('')
  const pending = mail?.matches.filter(m => !t.history.some(a => a.source_key === m.key)) || []
  async function reviewMail() {
    setChecking(true);setMailError('')
    try { setMail(await checkInbox(t.restaurant.id,p.id)) }
    catch (e) { setMailError(message(e)) }
    finally { setChecking(false) }
  }
  const person = p.research?.people.find(x => x.email === recipient)
  const category = t.decision?.category || p.buyer_type
  const allowed = store.mode === 'team' || p.google_place_id.startsWith('SAMPLE_')
  const credited = new Map(t.history.filter(a => a.kind === 'drop').map(a => [a.id,a.seq]))
  return <section className="card sales-detail" aria-label="Relationship details">
    <div className="sales-kicker">{t.restaurant.name}</div>
    <h2>{p.name}</h2>
    <p className="muted small">{category && BUYERS[category]?.label} · {p.distance_miles} mi · {p.address}</p>
    <div className="sales-next"><strong>{t.label}{t.due ? ' · ' + short(t.due) : ''}</strong>
      <p>{t.detail}</p>
      {t.lane === 'acquire' && t.recommendation?.sampleReason && <p className="small">{t.recommendation.sampleReason}</p>}
    </div>
    {!allowed && <p className="notice">Team sign-in is required for real accounts. Load the sample restaurant to test activity logging.</p>}
    {store.mode === 'team' && addresses.length > 0 && <div className="sales-form">
      <h3>Incoming mail</h3>
      <button disabled={busy || checking} onClick={reviewMail}>{checking?'Checking…':'Check Cate inbox'}</button>
      {mailError && <p role="alert" className="error">{mailError}</p>}
      {mail && <p className="hint">Checked {mail.checked} verified address(es) for this branch. {pending.length} possible incoming conversation(s). {mail.partial && 'Limited results. Review the full inbox in Cate.'}</p>}
      {pending.map(m => <p key={m.key} className="small">
        {new Date(m.receivedAt).toLocaleString('en-US',{timeZone:'America/Chicago'})} CT · Confirm the sender and message in Cate.{' '}
        <button disabled={busy || checking} className="link" onClick={() => record({kind:'reply',source_key:m.key,note:'Incoming conversation confirmed in Cate.',
          happened_on:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date(m.receivedAt))})}>Log confirmed reply</button>
      </p>)}
    </div>}
    {allowed && t.draft && (addresses.length ? <div className="sales-form">
      <h3>Review draft</h3>
      <label>Published and verified address<select value={recipient} onChange={e => {setRecipient(e.target.value);setCopy(draftFor(t,e.target.value))}}>
        {addresses.map(a => <option key={a}>{a}</option>)}</select></label>
      {person && <p className="small">{person.name} · {person.title}</p>}
      <label>Message<textarea value={copy} rows={7} maxLength={4000} onChange={e => setCopy(e.target.value)}/></label>
      <button disabled={busy || checking || !copy.trim() || !!pending.length || !!mailError || mail?.partial || mail?.checked === 0} onClick={() => record({kind:'approved',recipient,note:copy,happened_on:day})}>Approve draft</button>
      <p className="hint">{store.mode === 'team' && 'Approval checks the linked inbox and buyer status again. '}Saves this version for manual sending. No email goes out.</p>
    </div> : <p className="hint">A draft becomes available after a published address passes verification. Guessed addresses stay out of the approval queue.</p>)}
    {allowed && <LogForm t={t} day={day} save={record} busy={busy}/>}
    <h3>Relationship history</h3>
    {!t.history.length && <p className="muted small">No activities recorded yet.</p>}
    <ol className="sales-history">{t.history.map(a => <li key={a.id}>
      <div><strong>{kinds[a.kind]}</strong> · {a.happened_on} {a.kind === 'drop' && '· #' + a.seq}</div>
      {(a.contact_name || a.recipient) && <div>{a.contact_name || a.recipient}</div>}
      {a.kind === 'drop' && <div>{a.amount_cents == null ? 'Cost unknown' : 'Actual cost ' + money(a.amount_cents)}</div>}
      {a.kind === 'order' && <div>{a.order_ref} · {money(a.amount_cents!)} · {a.sample_id ? 'Tasting #' + credited.get(a.sample_id) : 'No tasting linked'}</div>}
      {a.next_on && <div>{a.kind === 'scheduled' ? 'Tasting' : 'Review'} on {a.next_on}</div>}
      {a.note && <p>{a.note}</p>}
    </li>)}</ol>
  </section>
}

export function SalesDesk({restaurants,focus}: {restaurants:Restaurant[];focus:string | null}) {
  const [data,setData] = useState<Awaited<ReturnType<typeof loadDesk>> | null>(null)
  const [active,setActive] = useState(focus)
  const [filter,setFilter] = useState<Filter>('all')
  const [kitchen,setKitchen] = useState('')
  const [search,setSearch] = useState('')
  const [day,setDay] = useState(today)
  const [version,setVersion] = useState(0)
  const [error,setError] = useState('')
  const [progress,setProgress] = useState('')
  const [busy,setBusy] = useState(false)
  const [limit,setLimit] = useState(10)
  const run = useRef<AbortController | null>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setDay(today()),60000)
    return () => {window.clearInterval(timer);run.current?.abort()}
  },[])
  useEffect(() => {
    const ctrl = new AbortController()
    setData(null)
    loadDesk(restaurants,day,ctrl.signal).then(d => { if (!ctrl.signal.aborted) setData(d) })
      .catch(e => { if (!ctrl.signal.aborted) setError(message(e)) })
    return () => ctrl.abort()
  },[version,restaurants,day])
  const rows = useMemo(() => data?.rows.filter(t => !kitchen || t.restaurant.id === kitchen) || [],[data,kitchen])
  const matches = rows.filter(t => (t.prospect.name + ' ' + t.restaurant.name).toLowerCase().includes(search.trim().toLowerCase()))
  const visible = matches.filter(t => filter === 'all' || filter === t.lane)
  const current = visible.find(t => t.prospect.id === active) || visible[0]
  const batch = visible.filter(canResearch).slice(0,limit)
  async function research() {
    const ctrl = new AbortController()
    run.current = ctrl
    setBusy(true);setError('')
    try {
      const {checked,verified} = await researchBatch(batch,ctrl.signal,setProgress)
      setProgress((ctrl.signal.aborted ? 'Stopped. ' : '') + checked + ' researched · ' + verified + ' safe addresses. No messages sent.')
    } catch(e) {setError(message(e));setProgress('Research stopped. Saved results are retained.')}
    finally {run.current=null;setBusy(false);setVersion(v => v+1)}
  }
  async function record(t:Task,entry: Entry) {
    setBusy(true);setError('');setProgress('')
    try {
      await saveActivity(t,entry)
      setActive(t.prospect.id);setFilter('all');setVersion(v => v+1)
      setProgress(kinds[entry.kind] + ' saved for ' + t.prospect.name + '.')
    } catch(e) {setError(message(e))}
    finally {setBusy(false)}
  }
  return <div className="sales">
    <div className="sales-title">
      <div><div className="sales-kicker">Cate team · {short(day)} CT</div><h2>Sales desk</h2></div>
      <div className="row-inline">
        <select aria-label="Restaurant filter" value={kitchen} onChange={e => {setKitchen(e.target.value);setActive(null)}}>
          <option value="">All restaurants</option>{restaurants.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button className="chip" disabled={busy} onClick={() => {setVersion(v => v+1);setError('');setProgress('')}}>Refresh</button>
      </div>
    </div>
    {error && <div role="alert" className="notice error">{error}</div>}
    {progress && <p role="status" className="notice">{progress}</p>}
    {!data && !error && <p role="status">Checking relationships…</p>}
    {data && <>
      {data.warnings.length > 0 && <p className="notice" role="alert">Buyer checks failed for {data.warnings.join(', ')}. Outreach is paused there.</p>}
      <Results rows={rows} day={day}/>
      {store.mode === 'preview' && !kitchen && restaurants.some(r => r.google_place_id === 'SAMPLE_millbrook_olive') &&
        <p className="notice">Harbor Logistics already orders from one kitchen.{' '}
          <button className="link" onClick={() => {setSearch(search === 'Harbor Logistics' ? '' : 'Harbor Logistics');setFilter('all');setActive(null)}}>
            {search === 'Harbor Logistics' ? 'See the full queue' : 'Compare both recommendations'}
          </button>
        </p>}
      <p className="hint">{store.mode === 'preview' ? 'Practice data in this browser. ' : ''}All logged activity for the selected restaurants. Each delivered tasting counts once. Only explicitly linked orders count toward sales from tastings.</p>
      <div className="sales-filter">
        {(Object.keys(lanes) as Filter[]).map(k => <button className={'chip' + (k===filter?' active':'')} key={k} aria-pressed={k===filter} onClick={() => {setFilter(k);setActive(null)}}>
          {lanes[k]} <b>{k==='all'?matches.length:matches.filter(t=>t.lane===k).length}</b></button>)}
      </div>
      <div className="sales-columns">
        <section className="card sales-list" aria-label="Task queue">
          <input type="search" aria-label="Search the queue" placeholder="Find an organization or restaurant" value={search} onChange={e=>setSearch(e.target.value)}/>
          {store.mode === 'team' && <details><summary>Research new buyers</summary>
            <p className="hint">Work down this filtered list. Each prospect uses at most one lookup and one verification. Existing monthly budgets apply.</p>
            <div className="row-inline"><select aria-label="Batch size" value={limit} disabled={busy} onChange={e=>setLimit(Number(e.target.value))}>
              {[1,5,10,25,50,100].map(n=><option key={n} value={n}>Up to {n}</option>)}</select>
              {run.current ? <button onClick={()=>run.current?.abort()}>Stop</button> :
                <button disabled={busy || !batch.length} onClick={research}>Research {batch.length}</button>}</div>
          </details>}
          <div className="sales-scroll">
            {visible.map(t => <button key={t.prospect.id} aria-pressed={current === t} className="sales-row" onClick={() => setActive(t.prospect.id)}>
              <span><strong>{t.prospect.name}</strong><small>{t.restaurant.name}</small></span>
              <span className={'sales-flag ' + t.lane}>{t.label}{t.due ? ' · ' + short(t.due) : ''}</span>
            </button>)}
            {!visible.length && <p className="muted">{data.rows.length?'No tasks match these filters.':'Add a restaurant and discover prospects to fill your queue.'}</p>}
          </div>
        </section>
        {current && <Detail key={current.prospect.id + ':' + sequence(current.history)} t={current} day={day} busy={busy} record={entry => void record(current,entry)}/>}
      </div>
    </>}
  </div>
}
