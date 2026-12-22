import {VenuePolicy,PolicyPractice} from './VenuePolicy'
import {guidance} from './channels'
import {draftEmail,staffLabel,download} from './actions'
import {teamMode,connected,exclusions,handoff} from './team'
import type {CateCustomer} from '../places'
import {safeBuyer} from './plan'
import {Picks,TerritoryView,Handoff} from './Board'
import {territory} from './territory'
import {useEffect,useMemo,useRef,useState, type FormEvent} from 'react'
import {loadCustomers,parseCustomers,saveCustomers,type OwnCustomer} from './customers'
import {LANE_LABEL} from '../strategy'
import {createRoot} from 'react-dom/client'
import {findRestaurants,lookupRestaurant,researchProspect,verifyEmail,betaCode,type PlaceMatch} from '../places'
import type {Research} from '../store'
import {webMatch,type WebContact,budgets, contactOptions, canCheck, type ContactOption, inferProfile,isClosed, mapsLink,miles,normalizeQuery, safeURL, styles,trimAddress,type Lead,type Listing,type Profile} from './plan'
import {BUYERS} from '../buyers'
import type {Restaurant} from '../store'
import {searchTypes,buyerCounts,inVertical,VERTICALS, brief, scoreLeads, verticalFits, type Scored} from './engine'
import './style.css'
import {classify,account,saveFile,type Role} from './channels'
import {Channels} from './RelationshipBoard'

const errorText=(e:unknown)=>e instanceof Error && e.name!=='TimeoutError'?e.message:'The search timed out. Try again.'
type Checks=Record<string,Awaited<ReturnType<typeof verifyEmail>>>
const phone=(s:string)=>s.replace(/[^+\d]/g,'')
function Pin(){return <svg width="19" height="22" viewBox="0 0 20 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M18 9c0 6-8 13-8 13S2 15 2 9a8 8 0 0 1 16 0Z"/><circle cx="10" cy="9" r="2.8"/></svg>}
function Brand(){return <span className="brand"><svg viewBox="0 0 48 48" width="39" height="39" aria-hidden="true"><g fill="#e9623c">{Array.from({length:8},(_,i)=><ellipse key={i} cx="24" cy="12" rx="6" ry="11" transform={'rotate('+45*i+' 24 24)'}/>)}</g><circle cx="24" cy="24" r="6" fill="#fff4db"/></svg>Let Cate Cook</span>}
function ListingCard({p}:{p:Listing}) {
  return <div className="listing"><span className="pin"><Pin/></span><div><h2>{p.name}</h2><p>{trimAddress(p.address)}</p>
    <div className="links">{p.phone && <a href={'tel:'+phone(p.phone)}>{p.phone}</a>}{safeURL(p.website)&&<a target="_blank" rel="noreferrer" href={safeURL(p.website)}>Website ↗</a>}<a target="_blank" rel="noreferrer" href={mapsLink(p)}>Google Maps ↗</a></div></div></div>
}

function ProfileForm({listing,profile:p,onChange,radius,onRun,busy,chosen,onChoose}:{listing:Listing;profile:Profile;onChange:(v:Profile)=>void;radius:number;onRun:()=>void;busy:string;chosen:string[];onChoose:(v:string[])=>void}){
 const fits=verticalFits(listing,p)
 const searches=searchTypes(chosen).length
 return <><div className="headline"><div><div className="eyebrow">02 / Your restaurant</div><h1>Who fits your menu?</h1></div></div>
 <div className="columns"><section className="panel"><ListingCard p={listing}/>
 <p className="muted">Google Maps {listing.priceLevel && '· '+listing.priceLevel.replace('PRICE_LEVEL_','').toLowerCase().replace(/_/g,' ')}. Confirm the suggested style, catering price and options below.</p>
 {listing.kitchen?.sources.length?<div className="plan"><b>Website clues · confirm below</b>
 <small>{[listing.kitchen.perPerson&&'$'+listing.kitchen.perPerson+' per person',listing.kitchen.minimum&&'$'+listing.kitchen.minimum+' minimum',listing.kitchen.radius&&listing.kitchen.radius+' mi delivery',listing.kitchen.portable&&'Drop-off',listing.kitchen.events&&'Events'].filter(Boolean).join(' · ')}</small>
 {listing.kitchen.sources.map((url,i)=><a key={url} href={safeURL(url)} target="_blank" rel="noreferrer">Source {i+1} ↗ </a>)}</div>:<small>No explicit website terms found. Confirm your actual catering prices.</small>}
 <fieldset disabled={!!busy}><div className="fields">
 <label>Menu or cuisine<input value={p.cuisine} maxLength={45} placeholder="e.g. Mediterranean" onChange={e=>onChange({...p,cuisine:e.target.value})}/></label>
 <label>Restaurant style<select value={p.style} onChange={e=>onChange({...p,style:e.target.value as Profile['style']})}>{Object.entries(styles).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <label>Typical price per guest<select value={p.budget} onChange={e=>onChange({...p,additional:[],budget:e.target.value as Profile['budget']})}>{Object.entries(budgets).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
</div>
 <h3>Other prices you can serve</h3>
 {(['value','mid','premium'] as const).filter(t=>t!==p.budget).map(t=><label key={t} className="switch"><input type="checkbox" checked={!!p.additional?.includes(t)} onChange={e=>onChange({...p,additional:e.target.checked?[...(p.additional||[]),t]:(p.additional||[]).filter(k=>k!==t)})}/>{budgets[t]}</label>)}
 <h3>What can your kitchen offer?</h3>
 {([['portable','Boxed meals or easy drop-off'],['balanced','Balanced meals with protein and sides'],['events','Catering for weddings and formal events']] as const).map(([k,l])=><label key={k} className="switch"><input type="checkbox" checked={p[k]} onChange={e=>onChange({...p,[k]:e.target.checked})}/>{l}</label>)}
 </fieldset></section>
 <section className="panel green"><div className="eyebrow">Buyers that fit your restaurant</div>
 <p className="lede">Pick the verticals to search. Strong fits are on by default.</p>
 <button type="button" className="link" disabled={!!busy} onClick={()=>onChoose(fits.filter(f=>f.level==='strong').map(f=>f.vertical.key))}>Use current strong fits</button>
 {fits.map(f=><label className={'vertical '+f.level} key={f.vertical.key}><input type="checkbox" checked={chosen.includes(f.vertical.key)} disabled={!!busy} onChange={e=>onChoose(e.target.checked?[...chosen,f.vertical.key]:chosen.filter(k=>k!==f.vertical.key))}/>
  <div><h2>{f.vertical.label} <i>{f.level==='strong'?'Strong fit':f.level==='good'?'Good fit':'Weak fit'}</i></h2><p>{f.why}</p>{f.occasions.length>0&&<small>Typical orders: {f.occasions.join(' · ')}</small>}</div></label>)}
 <button className="primary" disabled={!!busy||!chosen.length||(!p.portable&&!p.events)} onClick={onRun}>{busy||'Find nearby buyers'} <span>→</span></button>
 <small>{!p.portable&&!p.events?'Select a delivery or event service above.':chosen.length?`Searches ${searches} buyer types within ${radius} miles on Google Places, then reads the websites of the top prospects. No messages are sent.`:'Choose at least one vertical.'}</small>
 </section></div></>
}

// The prospect card: score and reasons from the original engine, then contacts and a draft.
function Detail({partnerView,row,restaurant,listing,facts,working,problem,checks,verify,busy,look,sample,manual,saveManual}:{partnerView:boolean;row:Scored;restaurant:Restaurant;listing:Listing;facts?:Research;working:boolean;problem?:string;checks:Checks;verify:(email:string,input?:WebContact)=>void;manual?:WebContact;saveManual:(input:WebContact)=>void;busy:string;look:()=>void;sample:boolean}){
 const {lead:l}=row
 const b=BUYERS[l.buyerType]
 const [copied,setCopied]=useState(''),[map,setMap]=useState(false)
 const card=brief(restaurant,{...row.prospect,research:facts??null})
 const {people}=contactOptions(facts)
 const number=facts?.phone||facts?.phones[0]
 const signal=facts?.assessment?.signals?.find(s=>s.quote && s.weight>0 && safeURL(s.source))
 const hold=row.opportunity.held||!!(facts?.assessment?.site_mismatch||facts?.assessment?.located_elsewhere?.length||facts?.assessment?.buys_food==='against')
 const roles=partnerView?["events director","venue coordinator"]:b?.bookers.slice(0,2)??['office manager']
 const web=(name='')=>'https://www.google.com/search?q='+encodeURIComponent([
   facts?.domain?'site:'+facts.domain:'"'+l.name+'"',name?'"'+name+'"':'('+roles.map(x=>'"'+x+'"').join(' OR ')+')',
   name&&facts?.domain?'"@'+facts.domain+'"':l.address.split(',')[1]?.trim(),'email'
 ].filter(Boolean).join(' '))
 const input=manual??{name:'',email:'',source:''}
 const sourced=webMatch(facts,input)
 const policy=facts?.assessment?.policy
 const question=guidance[policy?.kind??'unknown'][1]
 const text=partnerView?['Hi there,','I’m reaching out from '+listing.name+'. We’d love to help with group lunches at '+row.lead.name+'.',question,'I’d be happy to send a menu for your team to review.'].join('\n\n'):draftEmail(listing,row,sample)
 const recipient=safeBuyer(facts)
 const [handoffStatus,setHandoffStatus]=useState('')
 async function sendToCate(copy?:string){
  setHandoffStatus('Working…')
  try{setHandoffStatus(await handoff(listing,row,copy))}catch(e){setHandoffStatus(errorText(e))}
 }
 const address=(e:ContactOption)=>{
   const result=e.kind==='Published'?facts?.verified?.[e.email]:checks[e.email]
   const safe=e.kind==='Published'&&result?.safe===true&&result.status==='safe'
   const pending=['pending','unknown'].includes(result?.status??'')
   return <div className="email" key={e.email}><div>
     <strong>{safe?e.email:e.kind==='Guessed'?'Inferred · unverified':e.kind==='Web source'?'Entered manually · unverified':'Published address · unverified'}</strong>
     <small>{e.kind==='Guessed'?'Inferred from a published staff address · unconfirmed':<a href={safeURL(e.source)} target="_blank" rel="noreferrer">{e.kind} ↗</a>}</small>
   </div>
   {pending&&<small role="status">Reoon · {result?.status} — unconfirmed</small>}
   {result&&!pending?<b className={safe?'pass':'fail'}>{safe?'Reoon · safe':result.status==='safe'&&result.safe?'Unverified identity · do not send':'Unverified · '+(result.status==='safe'?'unsafe flag':result.status)}</b>:
    <button disabled={!!busy||working} className="secondary" aria-label={pending?'Retry Reoon':'Verify with Reoon'} onClick={()=>verify(e.email,e.kind==='Web source'?input:undefined)}>{busy===e.email?'Checking…':pending?'Retry Reoon':'Verify with Reoon'}</button>}
   </div>
 }
 const [edit,setEdit]=useState<string|null>(null)
 const why=[...new Set([...(card?.reasons??[]),...row.reasons.filter(r=>!/^Their website/.test(r))])].slice(0,4)
 return <article className="panel detail">
  <div className="eyebrow">{row.label} · {l.distanceMiles} mi{sample?' · Sample drop candidate':''}</div>
  {row.customer&&<p className="customerNote"><strong>Your customer</strong> · {row.customer.orders} {row.customer.orders===1?'order':'orders'}{row.customer.last?', last '+row.customer.last:''}. Win back with a reorder offer from {listing.name}, not a cold intro or a free sample.</p>}
  <div className="titleline"><h2>{l.name}</h2><span className={'score '+(row.score>=70?'hi':row.score>=55?'mid':'lo')} title="Fit score out of 100">Fit {row.score}/100</span></div>
  <p>{trimAddress(l.address)} {staffLabel(row)&&<b> · {staffLabel(row)} (confirm locally)</b>}</p>
  {row.locations.length>1&&<details><summary>{row.locations.length} locations · one organization</summary>{row.locations.map(loc=><p key={loc.placeId}><a href={mapsLink(loc)} target="_blank" rel="noreferrer">{loc.name}</a> · {loc.address}</p>)}</details>}
  <small>{facts?.pages?.length&&!hold?'Website reviewed · fit estimate':'Preliminary fit · confirm this location and its needs'}</small>
  {partnerView&&<VenuePolicy policy={policy??(facts?{kind:"unknown",hits:[]}:undefined)} held={hold}/>}
  <section className="contactBox">
  <h3>Find contacts &amp; verify with Reoon</h3>
  {hold?<p>{facts?.assessment?.site_mismatch?'Website mismatch. The site and its contacts were discarded.':row.opportunity.evidence} <a href={'https://www.google.com/search?q='+encodeURIComponent(l.name+' '+l.address+' official site')} target="_blank" rel="noreferrer">Check the organization ↗</a></p>:<>
  <div className="links">
    <button className="secondary" disabled={working} onClick={look}>{working?'Searching…':facts?'Rescan official website':'Find names & emails'}</button>
    <a href={web()} target="_blank" rel="noreferrer">Search Google for contacts ↗</a>
  </div>
  {problem&&<p role="alert">{problem}</p>}
  {!facts&&!working&&<small>Scan the official site first. Reoon checks individual addresses once you have a match.</small>}
  {facts&&!people.length&&<p>Suggested role to confirm · {roles.join(' or ')}</p>}
  {facts&&<>
   {!facts.pages?.length&&facts.domain&&<p>Couldn’t read the site. Search Google for a named buyer.</p>}
   <small>{facts.pages?.length??0} pages checked · {people.length} named contacts</small>
   {!hold&&people.map(p=><section key={p.name+p.source} className="person">
     <a href={safeURL(p.source)} target="_blank" rel="noreferrer"><strong>{p.name}</strong> · {p.title} ↗</a>
     {p.options.length?p.options.map(address):<small><a href={web(p.name)} target="_blank" rel="noreferrer">Search Google for {p.name}’s email ↗</a></small>}
   </section>)}
   {number&&!hold&&<p><a href={'tel:'+phone(number)}>{number}</a> · {facts.phone?'Main line':'Website phone · direct line unconfirmed'}</p>}
   {!hold&&!people.length&&<p className="muted">No named organizer or direct email found. {number?'Call to confirm who books meals.':'Check the official listing.'}</p>}
   {facts.domain?<details className="manual" open={!people.some(p=>p.options.length)}>
    <summary>Verify an email found on the web</summary>
    <label>Full name<input autoComplete="off" value={input.name} onChange={e=>saveManual({...input,name:e.target.value})}/></label>
    <label>Work email<input type="email" autoComplete="off" placeholder={'first.last@'+facts.domain} value={input.email} onChange={e=>saveManual({...input,email:e.target.value.trim().toLowerCase()})}/></label>
    <label>Source page on {facts.domain}<input type="url" placeholder="https://" value={input.source} onChange={e=>saveManual({...input,source:e.target.value.trim()})}/></label>
    {sourced?<><small>User-entered · source not independently confirmed</small>{address({...input,kind:'Web source'})}</>:<>
      <small>Use a personal work address matching the name and official domain. Shared inboxes are blocked.</small>
      <button className="secondary" disabled>Verify with Reoon</button></>}
   </details>:<small>No official domain returned. Confirm the organization by phone before verifying a contact.</small>}
   <small>One credit per Reoon check. Deliverability does not confirm identity or buying authority.</small>
  </>}
  </>}
  </section>
  <p><b>Account potential · {row.opportunity.potential}</b> {row.opportunity.referral&&' · Partnership signal'}</p>
  <p>{row.opportunity.evidence}</p>
  {facts&&<p className="next"><strong>Next move · </strong>{row.customer?'Send a reorder note with the menu and ask about their next meeting.':hold?'Check service compatibility, location and policies before outreach.':partnerView?question:sample?'Confirm who orders and the next date before offering lunch.':b?.opener??card?.move}</p>}
  {!partnerView&&<details className="dropCase"><summary>
   <strong>{sample?'Sample priority':row.drop.eligible?'Eligible · outside shortlist':'Hold samples'}{row.drop.eligible?' · '+row.drop.score+'/100':''}</strong>
   </summary><p>{row.drop.reason}</p>
   {row.drop.eligible&&<small>{LANE_LABEL[row.drop.lane]}</small>}
  </details>}
  <div className="links"><button className="link" aria-expanded={map} onClick={()=>setMap(!map)}>{map?'Close map':'Show map'}</button>
    <a href={mapsLink(l)} target="_blank" rel="noreferrer">Google Maps ↗</a>
    {safeURL(facts?.website)&&<a href={safeURL(facts?.website)} target="_blank" rel="noreferrer">Official site ↗</a>}</div>
  {map&&<iframe title={'Map of '+l.name} loading="lazy" src={'https://www.google.com/maps?q='+encodeURIComponent(l.name+' '+l.address)+'&output=embed'} />}
  <details className="reason"><summary>Fit breakdown &amp; sources</summary>
   {facts&&card&&<p className="aim"><strong>{card.offer}</strong> · aim for {card.goal}</p>}
   {row.breakdown&&<p>{row.breakdown}<br/><small>Rounded and capped at 100. These weights estimate fit, not conversion odds.</small></p>}
   {row.drop.math&&<p><small>Sample priority: {row.drop.math}</small></p>}
   <ul>{why.map(x=><li key={x}>{x}</li>)}</ul>
   {card&&<p className="tags">{card.facts.map(f=><span key={f} className="tag">{f}</span>)}{card.warnings.map(w=><span key={w} className="tag warnTag">{w}</span>)}</p>}
   {signal&&<a className="quote" target="_blank" rel="noreferrer" href={safeURL(signal.source)}>“{signal.quote}” ↗</a>}
  </details>
  {!hold&&facts&&<div className="links"><button className="secondary" disabled={!teamMode||handoffStatus==='Working…'} onClick={()=>sendToCate()}>Add to Cate pipeline</button>
   <button className="secondary" disabled={!connected||!recipient||!(edit??text).trim()||handoffStatus==='Working…'} onClick={()=>sendToCate(edit??text)}>Create Gmail draft</button>
   <small role="status">{handoffStatus||(!connected?(teamMode?'Gmail drafts require the Cate mailbox connection.':'Requires the Cate team connection.'):!recipient?'A safe published address is required for Gmail.':'For review only.')}</small></div>}
  {!hold&&facts&&<details className="draft"><summary>{sample?'Complimentary lunch draft':'Suggested email'}</summary><textarea rows={9} aria-label="Suggested email" value={edit??text} onChange={e=>{setEdit(e.target.value);setCopied('')}}/>
  <div className="links"><button className="secondary" disabled={!(edit??text).trim()} onClick={async()=>{try{await navigator.clipboard.writeText(edit??text);setCopied('Copied')}catch{setCopied('Select the text and copy it manually.')}}}>Copy draft</button><span role="status">{copied}</span></div>
  <p>Follow up after three business days if there’s no reply. Stop on a reply or opt-out. For a confirmed tasting, remind the organizer that morning and reconfirm timing, dietary needs and handoff.</p>
  {b&&<p className="muted">Best timing: {b.timing}</p>}</details>}
 </article>
}

export function Cook(){
 const [page,setPage]=useState(0),[query,setQuery]=useState(''),[hits,setHits]=useState<PlaceMatch[]>([])
 const [listing,setListing]=useState<Listing>(),[profile,setProfile]=useState<Profile>(),[radius,setRadius]=useState(10)
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [leads,setLeads]=useState<Lead[]>([]),[facts,setFacts]=useState<Record<string,Research>>({})
 const [waiting,setWaiting]=useState<string[]>([]),[failures,setFailures]=useState<Record<string,string>>({})
 const [manuals,setManuals]=useState<Record<string,WebContact>>({})
 const [excluded,setExcluded]=useState<CateCustomer[]>([])
 const [own,setOwn]=useState<OwnCustomer[]>([]),[ownNote,setOwnNote]=useState('')
 const placeId=listing?.placeId
 useEffect(()=>{setOwn(placeId?loadCustomers(placeId):[]);setOwnNote('')},[placeId])
 async function importCustomers(file?:File){
   if(!file||!listing)return
   try{
     const list=parseCustomers(await file.text(),listing.name)
     if(!list.length){setOwnNote('No organizations found in that file. Include a Company or Customer column.');return}
     setOwn(list);setOwnNote(saveCustomers(listing.placeId,list)?'':'Loaded for this session only. This browser blocked saving.')
   }catch{setOwnNote('Could not read that file. Export it as CSV and try again.')}
 }
 const [depth,setDepth]=useState(25)
 const checking=useRef(new Set<string>())
 const [checks,setChecks]=useState<Checks>({}),[verifying,setVerifying]=useState('')
 const [active,setActive]=useState(''),[filter,setFilter]=useState(''),[search,setSearch]=useState('')
 const [access,setAccess]=useState(false),[chosen,setChosen]=useState<string[]>([])
 const [vertical,setVertical]=useState('')
 const [category,setCategory]=useState(''),[showMap,setShowMap]=useState(false),[running,setRunning]=useState(false)
 const stop=useRef(false)
 const generation=useRef(0),detail=useRef<HTMLDivElement>(null)
 const scored=useMemo(()=>listing&&profile?scoreLeads(listing,profile,leads,facts,radius,excluded,own):null,[listing,profile,radius,leads,facts,excluded,own])
 const [channel,setChannel]=useState('All')
 const [roles,setRoles]=useState<Record<string,Role>>({})
 const [demo,setDemo]=useState(false)
 const allRows=scored?.rows??[]
 const roleOf=(r:Scored)=>roles[r.lead.placeId]||classify(r.lead.buyerType)
 const rows=allRows.filter(r=>channel==='All'||roleOf(r)===channel||roleOf(r)==='Both')

 const samples=new Set([...(scored?.samples??[])].filter(id=>channel!=='Partner'&&rows.some(r=>r.lead.placeId===id&&roleOf(r)!=='Partner')))
 const named=(r:Scored)=>!r.opportunity.held&&contactOptions(facts[r.lead.placeId]).people.length>0
 const direct=(r:Scored)=>!r.opportunity.held&&!!safeBuyer(facts[r.lead.placeId])
 const scoped=rows.filter(r=>inVertical(r,vertical))
 const typesHere=buyerCounts(scoped)
 const group=scoped.filter(r=>!category||category===r.lead.buyerType)
 const inFilter=(r:Scored)=>!filter||stage(r)===filter||(filter==='direct'?direct(r):filter==='named'?named(r):filter==='customers'?!!r.customer:filter==='samples'&&samples.has(r.lead.placeId))
 const stage=(r:Scored)=>r.opportunity.held?'hold':(['open','approval','preferred'].includes(facts[r.lead.placeId]?.assessment?.policy?.kind??'')?'policy':'check')
 const ordered=filter==='samples'?Array.from(samples,id=>rows.find(r=>r.lead.placeId===id)!).filter(Boolean):rows
 const rankedRows=channel==='Partner'?[...ordered].sort((a,b)=>['policy','check','hold'].indexOf(stage(a))-['policy','check','hold'].indexOf(stage(b))):ordered
 const visible=rankedRows.filter(r=>inVertical(r,vertical)&&(!category||category===r.lead.buyerType)&&inFilter(r)&&r.lead.name.toLowerCase().includes(search.toLowerCase().trim()))
 const transferable=visible.filter(r=>!r.opportunity.held)
 const pending=visible.filter(r=>!facts[r.lead.placeId]&&!waiting.includes(r.lead.placeId)).map(r=>r.lead.placeId)
 const current=visible.find(x=>x.lead.placeId===active)||visible[0]
 function openPick(row:Scored){
   setChannel('All');setFilter('');setCategory('');setVertical('');setSearch('');setActive(row.lead.placeId)
   requestAnimationFrame(()=>detail.current?.scrollIntoView({behavior:'smooth',block:'start'}))
 }
 function go(n:number){stop.current=true;setRunning(false);setCategory('');setVertical('');generation.current++;setBusy('');setPage(n);setError('');setNotice('');setWaiting([]);window.scrollTo(0,0)}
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
     const prof=inferProfile(p);setListing(p);setProfile(prof);setChosen(verticalFits(p,prof).filter(f=>f.level==='strong').map(f=>f.vertical.key));setFacts({});setFailures({});setChecks({});setManuals({});setLeads([]);setRadius(p.kitchen?.radius?miles.filter(m=>m<=p.kitchen!.radius!).pop()||3:10);go(1)
   }catch(e){failed(e)}finally{setBusy('')}
 }
 function matchExcluded(r:Research,id:string){
   return history.current.some(c=>c.placeId===id||!!c.domain&&c.domain===r.domain)
 }
 const history=useRef<CateCustomer[]>([])
 async function research(id:string,revision:number,manual=false){
   const task=revision+':'+id
   if(checking.current.has(task))return
   checking.current.add(task)
   setFailures(prev=>({...prev,[id]:''}))
   setWaiting(w=>[...w,id])
   try{
    const r=await researchProspect(id)
    if(!Array.isArray(r?.emails)||!Array.isArray(r?.people)||!Array.isArray(r?.phones))throw new Error('No public contact pages returned.')
    if(generation.current!==revision)return
    setFacts(prev=>({...prev,[id]:r}))
    const preferred=(title:string)=>/office|people|workplace|executive assistant|human resources|events?|hr |practice|administrat/i.test(title)?1:0
    const candidate=contactOptions(r).people.sort((a,b)=>preferred(b.title)-preferred(a.title)).flatMap(p=>p.options).find(o=>o.kind==='Published')
    if(candidate&&(manual||!stop.current)&&!matchExcluded(r,id)){
      try{
       const check=await verifyEmail(candidate.email)
       if(check?.email?.toLowerCase()!==candidate.email||!check.status)throw Error('Verification mismatch')
       if(generation.current===revision){
        setChecks(prev=>({...prev,[candidate.email]:check}))
        setFacts(prev=>({...prev,[id]:{...r,verified:{[candidate.email]:check}}}))
       }
      }catch{if(generation.current===revision)setNotice('Some Reoon checks failed. Those emails remain unverified.')}
    }
   }catch(e){if(generation.current===revision){setFailures(prev=>({...prev,[id]:errorText(e)}));if(/quota|limit|cap reached/i.test(errorText(e))){stop.current=true;setNotice(errorText(e))}}}
   finally{checking.current.delete(task);if(generation.current===revision)setWaiting(w=>w.filter(k=>k!==id))}
 }
 async function readBatch(ids:string[],revision:number){
   stop.current=false;setRunning(true)
   async function worker(){
     while(ids.length&&!stop.current&&revision===generation.current){
       const id=ids.shift()
       if(id)await research(id,revision)
     }
   }
   try{await Promise.all([worker(),worker()])}finally{if(revision===generation.current)setRunning(false)}
 }
 async function run(){
   if(!listing||!profile)return
   const context=++generation.current
   setError('');setNotice('');setBusy('Searching nearby…')
   try{
     const types=searchTypes(chosen)
     const result=await territory(listing.location,radius,types,()=>generation.current===context)
     if(generation.current!==context)return
     const blocked=await exclusions(listing.placeId)
     if(context!==generation.current)return
     history.current=blocked;setExcluded(blocked)
     const {rows:ranked}=scoreLeads(listing,profile,result.organizations,facts,radius,blocked,own)
     if(!ranked.length)throw new Error(result.warnings?.length?'The search was incomplete. Try again.':'No prospects found in this radius. Try a wider area.')
     setChannel("All");setRoles({});setLeads(result.organizations);setSearch('');setFilter('');setActive(ranked[0].lead.placeId);go(2)
     if(result.warnings?.length)setNotice('Some searches were incomplete. The list contains confirmed results only. '+result.warnings[0])
     const next=generation.current
     const ids=ranked.slice(0,depth).map(r=>r.lead.placeId)
     await readBatch(ids.filter(id=>!facts[id]),next)
   }catch(e){if(context===generation.current)failed(e)}
   finally{if(context===generation.current)setBusy('')}
 }
 async function verify(email:string,input?:WebContact) {
   if(!current||current.opportunity.held||waiting.includes(current.lead.placeId))return
   const record=facts[current.lead.placeId]
   if(!canCheck(record,email)&&!(input&&input.email===email&&webMatch(record,input)))return
   const revision=generation.current
   setVerifying(email);setError('')
   try{
     const check=await verifyEmail(email)
     if(check?.email?.toLowerCase()!==email||!check.status)throw new Error('Reoon returned a different address. Check again.')
     if(generation.current===revision){
       setChecks(prev=>({...prev,[email]:check}))
       const id=current.lead.placeId
       if(!input)setFacts(prev=>({...prev,[id]:{...prev[id],verified:{...prev[id].verified,[email]:check}}}))
     }
   }catch(e){if(generation.current===revision)failed(e)}finally{setVerifying('')}
 }
 return <div className={'cook step'+page}>
 <header><button className="plain" onClick={()=>{setHits([]);setQuery('');go(0)}} disabled={!!busy} aria-label="Start over"><Brand/></button>
 <nav>{['Find','Profile','Plan'].map((label,n)=><button className="plain" key={label} aria-current={page===n?'step':undefined} disabled={page<=n||!!busy} onClick={()=>go(n)}>{label}</button>)}</nav></header>
 <main>{demo?<><button className="link" onClick={()=>setDemo(false)}>← Back to restaurant</button><PolicyPractice/><Channels title="Practice only · fictional accounts" storage="cate.practice.v1" initial={{accounts:[account("hall","Orchard Hall","Partner"),account("firm","Juniper Design","Buyer"),account("inn","Elm House Hotel","Both")],refs:[],sales:[]}}/></>:<>{page!==0&&<button className="link back" onClick={()=>go(page-1)} disabled={!!busy}>← {page===1?'Change restaurant':'Edit profile or radius'}</button>}
 {error&&<div role="alert">{error}</div>}
 {notice&&<div role="status" className="warn">{notice}</div>}
 {page===0&&<div className="hero"><div className="start"><div className="eyebrow">Catering by Cate</div><h1>Find your next<br/><em>catering customer.</em></h1>
 <p>Start with your Google listing. Get a local buyer list, a reason to reach out and a first email for each prospect.</p>
 <button className="link" onClick={()=>setDemo(true)}>Try the buyer and partner demo →</button><form onSubmit={find}>
 <label htmlFor="restaurant">Restaurant name and city, or US phone number</label>
 <div className="searchbox"><Pin/><input id="restaurant" value={query} onChange={e=>{setQuery(e.target.value);setHits([]);setError('')}} maxLength={120} placeholder="Enter a name or phone number" required disabled={!!busy}/>
 <button className="primary" disabled={!!busy}>{busy==='Searching…'?busy:'Find my restaurant'} <span>→</span></button></div>
 {access&&<label>Beta access code<input type="password" onChange={e=>betaCode.set(e.target.value.trim())}/></label>}
 </form>
 {hits.length>0&&<div className="matches"><h3>Choose your location</h3>{hits.map(h=><button disabled={!!busy} key={h.placeId} onClick={()=>choose(h)}><div><b>{h.name}</b><small>{trimAddress(h.address)}</small></div><span>{busy===h.placeId?'Loading…':'→'}</span></button>)}</div>}
 <small>Listing data from Google Maps</small></div><div className="art" aria-hidden="true"><img src="/cook/plate.svg" alt=""/></div></div>}
 {page===1&&<div className="panel setup"><label>Search radius<select disabled={!!busy} value={radius} onChange={e=>setRadius(Number(e.target.value))}>{miles.map(n=><option key={n} value={n}>{n} miles</option>)}</select></label>
 <label>Automatic research<select value={depth} disabled={!!busy} onChange={e=>setDepth(Number(e.target.value))}><option value={25}>Top 25 by fit</option><option value={50}>Top 50 by fit</option></select></label>
 <small>One Google lookup and up to one Reoon check per organization. No emails sent.</small></div>}
 {page===1&&listing&&profile&&<ProfileForm listing={listing} profile={profile} radius={radius} busy={busy} onChange={setProfile} onRun={run} chosen={chosen} onChoose={setChosen}/>}
 {page===2&&listing&&profile&&<><div className="headline"><div><div className="eyebrow">03 / Catering plan</div><h1>{listing.name}</h1>
 <p>{allRows.length} organizations within {radius} miles · {profile.cuisine} {styles[profile.style].toLowerCase()} · Google Maps</p></div></div>
 <div className="filters" aria-label="Acquisition channel" role="group">{['All','Buyer','Partner'].map((key,i)=><button key={key} aria-pressed={channel===key} onClick={()=>{setChannel(key);setCategory('');setSearch('');setFilter('');setVertical('');setActive('')}}>{['All organizations','Direct buyers','Referral partners'][i]} <span>{allRows.filter(r=>key==='All'||roleOf(r)===key||roleOf(r)==='Both').length}</span></button>)}</div>
 {channel==='Partner'&&<p>Check outside catering rules, existing vendors and who recommends caterers. Confirm the approval process before offering a tasting.</p>}
 <div className="links"><button className="secondary" disabled={!transferable.length} onClick={()=>saveFile(transferable.map(r=>({id:r.lead.placeId,name:r.lead.name,role:roleOf(r)})),'Cate-plan')}>Export relationships · {transferable.length}</button><small>Import this JSON into the local workspace. Held accounts are excluded.</small><button className="secondary" disabled={!visible.length} onClick={()=>download(visible)}>Export CSV · {visible.length}</button>
 <small>{connected?'Cate history checked':teamMode?'Known Toast buyers and prior pipeline outreach excluded · Gmail history not connected':'Preview · prior orders and outreach not checked'} {running?' · Research in progress':''}</small></div>
 <div className="ownList"><label className="secondary">{own.length?'Replace customer list':'Add your customer list (CSV)'}<input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={e=>{void importCustomers(e.target.files?.[0]);e.target.value=''}}/></label>
  <small>{own.length?own.length+' customers loaded · '+allRows.filter(r=>r.customer).length+' found in this territory · flagged for win-back, never offered samples':'Optional. A Toast customer export works. Stays in this browser only.'}</small>
  {own.length>0&&<button className="link" onClick={()=>{setOwn([]);if(listing)saveCustomers(listing.placeId,[])}}>Clear</button>}
  {ownNote&&<small role="status">{ownNote}</small>}</div>
 {channel==="All"&&scored&&scored.picks.length>0&&<Picks items={scored.picks} open={openPick}/>}
 <div className="tools">
 <label>Buyer type<select value={category} onChange={e=>{setCategory(e.target.value);setActive('')}}><option value="">All types ({scoped.length})</option>
 {typesHere.map(([k,n])=><option key={k} value={k}>{BUYERS[k].label} ({n})</option>)}</select></label>
 <button className="secondary" aria-pressed={showMap} onClick={()=>setShowMap(!showMap)}>{showMap?'Hide territory map':'Show territory map'}</button>
 <div><small>{visible.filter(r=>facts[r.lead.placeId]).length}/{visible.length} researched · one Google lookup per location</small>
 {running?<button className="link" onClick={()=>{stop.current=true}}>Stop after current checks</button>:pending.length>0&&<button className="link" onClick={()=>readBatch(pending,generation.current)}>Research remaining {pending.length} websites</button>}</div></div>
 <div className="filters" role="group" aria-label="Buyer groups">
 {[{key:'',label:'All groups',n:rows.length},...VERTICALS.map(v=>({key:v.key,label:v.label,n:rows.filter(r=>inVertical(r,v.key)).length}))].filter(a=>a.n>0).map(a=><button key={a.key} aria-pressed={vertical===a.key} onClick={()=>{setVertical(a.key);setCategory('');setActive('');setSearch('')}}>{a.label} <span>{a.n}</span></button>)}</div>
 {vertical&&<div className="filters subtype" role="group" aria-label="Specific buyer types">
 <button aria-pressed={!category} onClick={()=>setCategory('')}>All types <span>{scoped.length}</span></button>
 {typesHere.map(([k,n])=><button key={k} aria-pressed={category===k} onClick={()=>{setCategory(category===k?'':k);setActive('')}}>{BUYERS[k].label} <span>{n}</span></button>)}</div>}
 <div className="filters" role="group" aria-label="Research and sample status">{[{key:'',label:'All prospects',n:group.length},...(channel==='Partner'?['policy','check','hold'].map((key,i)=>({key,label:['Policy found','Needs research','On hold'][i],n:group.filter(r=>stage(r)===key).length})):[{key:'samples',label:'Sample drop candidates',n:group.filter(r=>samples.has(r.lead.placeId)).length}]),{key:'named',label:'Has a named contact',n:group.filter(named).length},{key:'direct',label:'Reoon safe email',n:group.filter(direct).length},...(own.length?[{key:'customers',label:'Your customers',n:group.filter(r=>!!r.customer).length}]:[])].map(a=><button key={a.key} aria-pressed={filter===a.key} onClick={()=>{setFilter(a.key);setActive('')}}>{a.label} <span>{a.n}</span></button>)}</div>
 <small role="status">{visible.length} matching prospects {category&&' · '+BUYERS[category].label}</small>
 {showMap&&<TerritoryView rows={visible} current={current} samples={samples} radius={radius} listing={listing} open={x=>{setActive(x.lead.placeId);requestAnimationFrame(()=>document.getElementById('lead-'+x.lead.placeId)?.scrollIntoView({block:'nearest'}))}}/>}
 <div className="results"><section className="list panel"><input aria-label="Filter prospects" type="search" placeholder="Find a business in this list" value={search} onChange={e=>setSearch(e.target.value)}/>
 <div className="scroll">{visible.map(t=><button id={'lead-'+t.lead.placeId} key={t.lead.placeId} aria-pressed={current===t} onClick={()=>{setActive(t.lead.placeId);if(window.innerWidth<820)detail.current?.scrollIntoView({behavior:'smooth'})}}>
 <div><b>{t.lead.name}</b>{channel==='Partner'&&<small>{t.opportunity.held?'On hold':facts[t.lead.placeId]?guidance[facts[t.lead.placeId].assessment?.policy?.kind??'unknown'][0]:'Research pending'}</small>}<small><span className="buyerTag">{t.label}</span> · {t.lead.distanceMiles} mi {t.locations.length>1&&" · "+t.locations.length+" locations"} {staffLabel(t)&&" · "+staffLabel(t)}</small>
 {t.customer&&<i className="customer">Your customer · {t.customer.orders} {t.customer.orders===1?'order':'orders'} </i>}{channel!=="Partner"&&roleOf(t)!=="Partner"&&samples.has(t.lead.placeId)&&<i>Sample priority {t.drop.score}/100 </i>}{waiting.includes(t.lead.placeId)?<small>Reading website…</small>:direct(t)?<i className="ok">Reoon safe email</i>:named(t)?<i className="ok">Named contact</i>:null}</div><span className={'score '+(t.score>=70?'hi':t.score>=55?'mid':'lo')} title="Kitchen fit">Fit {t.score}</span></button>)}
 {!visible.length&&<p>{filter==='direct'?'No safe published address yet. Open All to research more locations.':filter==='named'?'No named contacts found yet. Open All and read another prospect’s website.':'No matches here. Try another group or edit the radius.'}</p>}</div></section>
 <div ref={detail}>{current&&<label>Relationship for this plan<select value={roleOf(current)} onChange={e=>setRoles({...roles,[current.lead.placeId]:e.target.value as Role})}><option value="Buyer">Direct buyer</option><option value="Partner">Referral partner</option><option>Both</option></select></label>}{current&&scored&&<Detail partnerView={channel==="Partner"||roleOf(current)==="Partner"} key={current.lead.placeId+channel+roleOf(current)} row={current} restaurant={scored.restaurant} listing={listing} facts={facts[current.lead.placeId]} working={waiting.includes(current.lead.placeId)} problem={failures[current.lead.placeId]} checks={checks} manual={manuals[current.lead.placeId]} saveManual={value=>setManuals(prev=>({...prev,[current.lead.placeId]:value}))} verify={verify} busy={verifying} look={()=>{setActive(current.lead.placeId);void research(current.lead.placeId,generation.current,true)}} sample={channel!=="Partner"&&roleOf(current)!=="Partner"&&samples.has(current.lead.placeId)}/>}</div></div>
 <Handoff listing={listing} radius={radius} items={scored?.picks||[]}/></>}
 </>}</main>
 <footer><span>Let Cate Cook</span><span>Restaurant preview · No outreach is sent</span></footer>
 </div>
}
createRoot(document.getElementById('root')!).render(<Cook/>)
