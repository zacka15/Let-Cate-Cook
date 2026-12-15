import {useMemo,useRef,useState, type FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {findRestaurants,lookupRestaurant,searchTerritory,researchProspect,verifyEmail,betaCode,type PlaceMatch} from '../places'
import type {Research} from '../store'
import {audiences, budgets, contacts, inferProfile,isClosed, labels, mapsLink, message,miles,normalizeQuery, rank, safeURL, styles,trimAddress,type Candidate,type Lead,type Listing,type Profile} from './plan'
import './style.css'

const errorText=(e:unknown)=>e instanceof Error && e.name!=='TimeoutError'?e.message:'The search timed out. Try again.'
type Checks=Record<string,Awaited<ReturnType<typeof verifyEmail>>>
const phone=(s:string)=>s.replace(/[^+\d]/g,'')
function Pin(){return <svg width="19" height="22" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M18 9c0 6-8 13-8 13S2 15 2 9a8 8 0 0 1 16 0Z"/><circle cx="10" cy="9" r="2.8"/></svg>}
function Brand(){return <span className="brand"><svg viewBox="0 0 48 48" width="39" height="39" aria-hidden="true"><g fill="#e9623c">{Array.from({length:8},(_,i)=><ellipse key={i} cx="24" cy="12" rx="6" ry="11" transform={'rotate('+45*i+' 24 24)'}/>)}</g><circle cx="24" cy="24" r="6" fill="#fff4db"/></svg>Let Cate Cook</span>}
function ListingCard({p}:{p:Listing}) {
  return <div className="listing"><span className="pin"><Pin/></span><div><h2>{p.name}</h2><p>{trimAddress(p.address)}</p>
    <div className="links">{p.phone && <a href={'tel:'+phone(p.phone)}>{p.phone}</a>}{safeURL(p.website)&&<a target="_blank" rel="noreferrer" href={safeURL(p.website)}>Website ↗</a>}<a target="_blank" rel="noreferrer" href={mapsLink(p)}>Google Maps ↗</a></div></div></div>
}

function ProfileForm({listing,profile:p,onChange,radius,onRadius,onRun,busy}:{listing:Listing;profile:Profile;onChange:(v:Profile)=>void;radius:number;onRadius:(n:number)=>void;onRun:()=>void;busy:string}){
 const mix=audiences(p)
 return <><div className="headline"><div><div className="eyebrow">02 / Your restaurant</div><h1>Who fits your menu?</h1></div></div>
 <div className="columns"><section className="panel"><ListingCard p={listing}/>
 <p className="muted">Google Maps {listing.priceLevel && '· '+listing.priceLevel.replace('PRICE_LEVEL_','').toLowerCase().replace(/_/g,' ')}. Confirm the suggested style, catering price and options below.</p>
 <fieldset disabled={!!busy}><div className="fields">
 <label>Menu or cuisine<input value={p.cuisine} maxLength={45} placeholder="e.g. Mediterranean" onChange={e=>onChange({...p,cuisine:e.target.value})}/></label>
 <label>Restaurant style<select value={p.style} onChange={e=>onChange({...p,style:e.target.value as Profile['style']})}>{Object.entries(styles).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <label>Catering per person<select value={p.budget} onChange={e=>onChange({...p,budget:e.target.value as Profile['budget']})}>{Object.entries(budgets).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <label>Search radius<select value={radius} onChange={e=>onRadius(Number(e.target.value))}>{miles.map(n=><option key={n} value={n}>{n} miles</option>)}</select></label></div>
 <h3>What can your kitchen offer?</h3>
 {([['portable','Boxed meals or easy drop-off'],['balanced','Balanced meals with protein and sides'],['events','Catering for weddings and formal events']] as const).map(([k,l])=><label key={k} className="switch"><input type="checkbox" checked={p[k]} onChange={e=>onChange({...p,[k]:e.target.checked})}/>{l}</label>)}
 </fieldset></section>
 <section className="panel green"><div className="eyebrow">Your ideal buyers</div>{mix.map((a,i)=><div className="audience" key={a.group}><span>0{i+1}</span><div><h2>{labels[a.group]}</h2><b>{a.occasion}</b><p>{a.why}</p></div></div>)}
 <button className="primary" disabled={!!busy} onClick={onRun}>{busy||'Find nearby buyers'} <span>→</span></button>
 <small>Uses Google Places within {radius} miles and researches up to three top prospects. No messages are sent.</small>
 </section></div></>
}

function Detail({row,listing,profile,facts,working,problem,checks,verify,busy,look}:{row:Candidate;listing:Listing;profile:Profile;facts?:Research;working:boolean;problem?:string;checks:Checks;verify:(email:string)=>void;busy:string;look:()=>void}){
 const {lead:l,audience:a}=row
 const [copied,setCopied]=useState(''),[map,setMap]=useState(false)
 const emails=contacts(facts)
 const manager=facts?.people.find(p=>p.name && p.title && safeURL(p.source))
 const number=facts?.phone||facts?.phones[0]
 const signal=facts?.assessment?.signals?.find(s=>s.quote && safeURL(s.source))
 const size=facts?.assessment?.headcount
 const text=message(listing,profile,row)
 const [edit,setEdit]=useState<string|null>(null)
 return <article className="panel detail">
  <div className="eyebrow">{labels[a.group]} · {l.distanceMiles} mi</div>
  <h2>{l.name}</h2><p>{trimAddress(l.address)}</p>
  <div className="links"><button className="link" aria-expanded={map} onClick={()=>setMap(!map)}>{map?'Close map':'Show map'}</button>
    <a href={mapsLink(l)} target="_blank" rel="noreferrer">Google Maps ↗</a>
    {safeURL(facts?.website)&&<a href={safeURL(facts?.website)} target="_blank" rel="noreferrer">Official site ↗</a>}</div>
  {map&&<iframe title={'Map of '+l.name} loading="lazy" src={'https://www.google.com/maps?q='+encodeURIComponent(l.name+' '+l.address)+'&output=embed'} />}
  <div className="reason"><strong>{row.hold?'Review before contacting':a.occasion}</strong><p>{row.hold||a.why}</p>
    {!row.hold && <><b>{row.tasting?'Tasting candidate':a.group==='venue'||a.group==='hotel'?'Partnership approach':'First approach'}</b><p>{row.reason}</p></>}
    {signal && <a className="quote" target="_blank" rel="noreferrer" href={safeURL(signal.source)}>“{signal.quote}” ↗</a>}
    {size&&!row.hold&&safeURL(size.source)&&<p><a href={safeURL(size.source)} target="_blank" rel="noreferrer">Site mentions {size.value} {size.what} ↗</a> · Confirm local headcount.</p>}
  </div>
  <h3>Who to contact</h3>
  <p>Ask for the <strong>{a.role.toLowerCase()}</strong>.</p>
  {working?<p className="muted" role="status">Reading public contact pages…</p>:!facts?<><button className="secondary" onClick={look}>Find public contacts</button>{problem&&<p role="alert">{problem}</p>}</>:<>
   {manager&&!row.hold&&<p><a href={safeURL(manager.source)} target="_blank" rel="noreferrer">{manager.name} · {manager.title} ↗</a><br/><small>Listed on the website. Confirm purchasing responsibility.</small></p>}
   {number&&<p><a href={'tel:'+phone(number)}>{number}</a> · Main line</p>}
   {!row.hold&&emails.slice(0,4).map(e=>{
     const result=checks[e.email],ok=result?.safe===true&&result.status==='safe',pending=['pending','unknown'].includes(result?.status)
     return <div className="email" key={e.email}><div><strong>{e.email}</strong><br/><a href={safeURL(e.source)} target="_blank" rel="noreferrer">Published source ↗</a></div>
     {result&&!pending?<b className={ok?'pass':'fail'}>{ok?'Reoon verified':'Do not send · '+(result.status==='safe'?'unsafe flag':result.status)}</b>:
     <button disabled={!!busy} className="secondary" onClick={()=>verify(e.email)}>{busy===e.email?'Checking…':pending?'Retry Reoon':'Verify with Reoon'}</button>}</div>
   })}
   {!row.hold&&!emails.length&&<p className="muted">No published, on-domain email found. {number?'Call to confirm the organizer.':'Check the listing for a public contact.'}</p>}
   {!row.hold&&!!emails.length&&<small>One Reoon check per click. Deliverability does not confirm identity or permission.</small>}
  </>}
  {!row.hold&&<div className="draft"><h3>Suggested email</h3><textarea rows={9} aria-label="Suggested email" value={edit??text} onChange={e=>{setEdit(e.target.value);setCopied('')}}/>
  <div className="links"><button className="secondary" disabled={!(edit??text).trim()} onClick={async()=>{try{await navigator.clipboard.writeText(edit??text);setCopied('Copied')}catch{setCopied('Select the text and copy it manually.')}}}>Copy draft</button><span role="status">{copied}</span></div>
  <p className="muted">Check buyer history, opt-outs and the recipient before use. Draft only.</p>
  <h3>Follow-up plan</h3><p><b>After 3 business days</b> · Check for a reply. If appropriate, call to confirm the {a.role.toLowerCase()} and next date.</p><p><b>After a positive reply</b> · {a.group==='venue'?'Confirm vendor requirements and propose a planner tasting.':row.tasting?'Agree on portions, food cost and a delivery window. Check in the day after the tasting.':'Ask for the headcount, budget and timing. Quote a menu before offering a sample.'}</p></div>}
 </article>
}

export function Cook(){
 const [page,setPage]=useState(0),[query,setQuery]=useState(''),[hits,setHits]=useState<PlaceMatch[]>([])
 const [listing,setListing]=useState<Listing>(),[profile,setProfile]=useState<Profile>(),[radius,setRadius]=useState(10)
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [leads,setLeads]=useState<Lead[]>([]),[facts,setFacts]=useState<Record<string,Research>>({})
 const [waiting,setWaiting]=useState<string[]>([]),[failures,setFailures]=useState<Record<string,string>>({})
 const [checks,setChecks]=useState<Checks>({}),[verifying,setVerifying]=useState('')
 const [active,setActive]=useState(''),[filter,setFilter]=useState(''),[search,setSearch]=useState('')
 const [access,setAccess]=useState(false)
 const generation=useRef(0),detail=useRef<HTMLDivElement>(null)
 const rows=useMemo(()=>listing&&profile?rank(listing,profile,radius,leads,facts):[],[listing,profile,radius,leads,facts])
 const visible=rows.filter(r=>(!filter||r.audience.group===filter)&&r.lead.name.toLowerCase().includes(search.toLowerCase().trim()))
 const current=visible.find(x=>x.lead.placeId===active)||visible[0]
 function go(n:number){generation.current++;setBusy('');setPage(n);setError('');setNotice('');setWaiting([]);window.scrollTo(0,0)}
 function failed(e:unknown){const text=errorText(e);setError(text);if(/access code/i.test(text))setAccess(true)}
 async function find(e:FormEvent) {
   e.preventDefault();setError('');setBusy('Searching…');setHits([])
   try{
    const q=normalizeQuery(query)
    const result=await findRestaurants(q)
    if(!result.matches?.length)throw new Error('No matching listing. Try your restaurant name with the city.')
    setHits(result.matches);setAccess(false)
   }catch(e){failed(e)}finally{setBusy('')}
 }
 async function choose(hit:PlaceMatch){
   setBusy(hit.placeId);setError('')
   try{
     const {restaurant:p}=await lookupRestaurant(hit.placeId)
     if(!p?.name||!p.location||p.placeId!==hit.placeId)throw new Error('This listing changed. Please search again.')
     if(isClosed(p))throw new Error('Google lists this location as closed. Choose an operating location.')
     if(/^\+1 /.test(normalizeQuery(query))&&p.phone&&phone(p.phone).slice(-10)!==phone(query).slice(-10))throw new Error('The listed phone differs from your search. Confirm the restaurant by name and city.')
     setListing(p);setProfile(inferProfile(p));setFacts({});setFailures({});setChecks({});setLeads([]);setRadius(10);go(1)
   }catch(e){failed(e)}finally{setBusy('')}
 }
 async function research(id:string,revision:number){
   setWaiting(w=>[...w,id])
   try{
    const r=await researchProspect(id)
    if(!Array.isArray(r?.emails)||!Array.isArray(r?.people)||!Array.isArray(r?.phones))throw new Error('No public contact pages returned.')
    if(generation.current===revision)setFacts(prev=>({...prev,[id]:r}))
   }catch(e){if(generation.current===revision)setFailures(prev=>({...prev,[id]:errorText(e)}))}
   finally{if(generation.current===revision)setWaiting(w=>w.filter(k=>k!==id))}
 }
 async function run(){
   if(!listing||!profile)return
   const context=++generation.current
   setError('');setNotice('');setBusy('Searching nearby…')
   try{
     const mix=audiences(profile)
     const result=await searchTerritory(listing.location,radius,mix.flatMap(a=>a.kinds))
     if(generation.current!==context)return
     const ranked=rank(listing,profile,radius,result.organizations,facts)
     if(!ranked.length)throw new Error(result.warnings?.length?'The search was incomplete. Try again.':'No prospects found in this radius. Try a wider area.')
     setLeads(result.organizations);setSearch('');setFilter('');setActive(ranked[0].lead.placeId);go(2)
     if(result.warnings?.length)setNotice('Some searches were incomplete. The list contains confirmed results only. '+result.warnings[0])
     const next=generation.current
     await Promise.all(ranked.filter(t=>!t.hold&&!facts[t.lead.placeId]).slice(0,3).map(item=>research(item.lead.placeId,next)))
   }catch(e){if(context===generation.current)failed(e)}
   finally{if(context===generation.current)setBusy('')}
 }
 async function verify(email:string) {
   if(!current||current.hold||!contacts(facts[current.lead.placeId]).some(e=>e.email===email))return
   const revision=generation.current
   setVerifying(email);setError('')
   try{
     const check=await verifyEmail(email)
     if(check?.email?.toLowerCase()!==email||!check.status)throw new Error('Reoon returned a different address. Check again.')
     if(generation.current===revision)setChecks(prev=>({...prev,[email]:check}))
   }catch(e){if(generation.current===revision)failed(e)}finally{setVerifying('')}
 }
 return <div className={'cook step'+page}>
 <header><button className="plain" onClick={()=>{setHits([]);setQuery('');go(0)}} disabled={!!busy} aria-label="Start over"><Brand/></button>
 <nav>{['Find','Profile','Plan'].map((label,n)=><button className="plain" key={label} aria-current={page===n?'step':undefined} disabled={page<=n||!!busy} onClick={()=>go(n)}>{label}</button>)}</nav></header>
 <main>{page!==0&&<button className="link back" onClick={()=>go(page-1)} disabled={!!busy}>← {page===1?'Change restaurant':'Edit profile or radius'}</button>}
 {error&&<div role="alert">{error}</div>}
 {notice&&<div role="status" className="warn">{notice}</div>}
 {page===0&&<div className="hero"><div className="start"><div className="eyebrow">Catering by Cate</div><h1>Find your next<br/><em>catering customer.</em></h1>
 <p>Start with your Google listing. Get a local buyer list, a reason to reach out and a first email for each prospect.</p>
 <form onSubmit={find}>
 <label htmlFor="restaurant">Restaurant name and city, or US phone number</label>
 <div className="searchbox"><Pin/><input id="restaurant" value={query} onChange={e=>{setQuery(e.target.value);setHits([]);setError('')}} maxLength={120} placeholder="Enter a name or phone number" required disabled={!!busy}/>
 <button className="primary" disabled={!!busy}>{busy==='Searching…'?busy:'Find my restaurant'} <span>→</span></button></div>
 {access&&<label>Beta access code<input type="password" onChange={e=>betaCode.set(e.target.value.trim())}/></label>}
 </form>
 {hits.length>0&&<div className="matches"><h3>Choose your location</h3>{hits.map(h=><button disabled={!!busy} key={h.placeId} onClick={()=>choose(h)}><div><b>{h.name}</b><small>{trimAddress(h.address)}</small></div><span>{busy===h.placeId?'Loading…':'→'}</span></button>)}</div>}
 <small>Listing data from Google Maps</small></div><div className="art" aria-hidden="true"><img src="/cook/plate.svg" alt=""/></div></div>}
 {page===1&&listing&&profile&&<ProfileForm listing={listing} profile={profile} radius={radius} onRadius={setRadius} busy={busy} onChange={setProfile} onRun={run}/>}
 {page===2&&listing&&profile&&<><div className="headline"><div><div className="eyebrow">03 / Catering plan</div><h1>{listing.name}</h1>
 <p>{rows.length} locations within {radius} miles · {profile.cuisine} {styles[profile.style].toLowerCase()} · Google Maps</p></div></div>
 <div className="plan"><b>Start with {labels[(rows.find(t=>!t.hold)||rows[0]).audience.group].toLowerCase()}.</b> {(rows.find(t=>!t.hold)||rows[0]).audience.why} <span>One match per group first, then ranked by menu fit, distance and website evidence. No private order history is imported.</span></div>
 <div className="filters">{[{group:'',label:'All'},...audiences(profile).map(a=>({group:a.group,label:labels[a.group]}))].map(a=><button key={a.group} aria-pressed={filter===a.group} onClick={()=>{setFilter(a.group);setActive('');setSearch('')}}>{a.label} <span>{rows.filter(t=>!a.group||t.audience.group===a.group).length}</span></button>)}</div>
 <div className="results"><section className="list panel"><input aria-label="Filter prospects" type="search" placeholder="Find a business in this list" value={search} onChange={e=>setSearch(e.target.value)}/>
 <div className="scroll">{visible.map(t=><button key={t.lead.placeId} aria-pressed={current===t} onClick={()=>{setActive(t.lead.placeId);if(window.innerWidth<820)detail.current?.scrollIntoView({behavior:'smooth'})}}>
 <div><b>{t.lead.name}</b><small>{labels[t.audience.group]} · {t.lead.distanceMiles} mi</small>
 {t.hold?<i>Review first</i>:t.tasting?<i>Tasting candidate</i>:contacts(facts[t.lead.placeId]).length>0?<i>Published email</i>:waiting.includes(t.lead.placeId)?<small>Researching…</small>:null}</div><span>→</span></button>)}
 {!visible.length&&<p>No matches here. Try another group or edit the radius.</p>}</div></section>
 <div ref={detail}>{current&&<Detail key={current.lead.placeId} row={current} listing={listing} profile={profile} facts={facts[current.lead.placeId]} working={waiting.includes(current.lead.placeId)} problem={failures[current.lead.placeId]} checks={checks} verify={verify} busy={verifying} look={()=>research(current.lead.placeId,generation.current)}/>}</div></div></>}
 </main>
 <footer><span>Let Cate Cook</span><span>Restaurant preview · No outreach is sent</span></footer>
 </div>
}
createRoot(document.getElementById('root')!).render(<Cook/>)
