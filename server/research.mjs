import {sharedMailbox,personalForms} from './mailbox.mjs'
import {lookup as dnsLookup} from 'node:dns/promises'
import {isIP} from 'node:net'
import {PLACES_ORIGIN,PlacesError} from './google-places.mjs'
import {assessOrganization,OTHERS_PAGE} from './assessment.mjs'

// Contact research for one prospect: website from Google, then a few pages of that
// website, looking for who books food (office manager, events, practice manager...).
// Only public pages on the prospect's own site are read. Nothing is sent to the prospect.

export const CONTACT_FIELDS=['id','displayName','formattedAddress','websiteUri','nationalPhoneNumber'].join(',')
// Pages that list people (for contacts) and pages that show gatherings (for the assessment).
const POLICY_HINT=/cater|vendor|food-and-beverage|rental-policies|venue-faq/i
const EVIDENCE_HINT=/events?|calendar|seminars?|trainings?|classes|careers|jobs|join|weddings|private-events|rentals?|venue|facilities|meeting|conference|community|ministries/i
const PAGE_HINT=/contact|about|team|staff|people|leadership|our-firm|attorneys|lawyers|providers|doctors|directory|management|administration|events|meetings|catering|private-dining|group-sales|faculty|office/i
const MAX_BYTES=400_000

// Titles that usually book catering, best first.
export const BOOKER_TITLES=[
 'director of people and culture','human resources director','hr director','hr coordinator','hr business partner','people operations manager','events director','special events manager','event planner','administrative coordinator','department administrator','director of catering','director of special events','chief people officer','human resources coordinator','hr generalist','human resources generalist','people operations coordinator','workplace experience manager','administrative services manager','office supervisor','coordinator of events','event services manager','community relations manager','employee engagement manager','director of marketing','operations coordinator','administrative manager','business office manager','executive director','office coordinator','director of operations','workplace manager','workplace coordinator','executive administrator','director of administration','director of human resources','closing coordinator','escrow officer','dental office manager','office manager','practice manager','practice administrator','firm administrator','office administrator','executive assistant',
 'administrative assistant','events coordinator','event coordinator','event manager','events manager','director of events',
 'catering manager','director of sales','group sales manager','sales manager','hospitality coordinator','church administrator',
 'operations manager','workplace experience','facilities manager','hr manager','human resources manager','marketing coordinator',
 'marketing manager','athletic director','school secretary','bookkeeper','principal','general manager','managing partner','owner',
]


function privateAddress(ip){
 if(isIP(ip)===4){
  const [a,b]=ip.split('.').map(Number)
  return a===10||a===127||a===0||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127)||a>=224
 }
 const v=ip.toLowerCase()
 return v==='::1'||v==='::'||v.startsWith('fc')||v.startsWith('fd')||v.startsWith('fe80')||v.startsWith('::ffff:')
}

export async function assertPublicUrl(raw,{lookup=dnsLookup}={}){
 let url
 try{url=new URL(raw)}catch{throw new PlacesError('invalid','Not a web address.')}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||(url.port&&!['80','443'].includes(url.port)))throw new PlacesError('invalid','Only normal public websites can be read.')
 const host=url.hostname.replace(/^\[|\]$/g,'')
 if(isIP(host)||/\.(local|internal|localhost)$/i.test(host)||host==='localhost')throw new PlacesError('invalid','Only normal public websites can be read.')
 const addresses=await lookup(host,{all:true}).catch(()=>[])
 if(!addresses.length||addresses.some(a=>privateAddress(a.address)))throw new PlacesError('invalid','That website could not be reached.')
 return url
}

async function fetchPage(raw,{fetch,lookup,timeoutMs=4000}){
 let url=await assertPublicUrl(raw,{lookup})
 for(let hop=0;hop<3;hop++){
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(timeoutMs),headers:{'User-Agent':'Mozilla/5.0 (compatible; CateResearch/0.1)','Accept':'text/html'}})
  if(response.status>=300&&response.status<400&&response.headers.get('location')){url=await assertPublicUrl(new URL(response.headers.get('location'),url).href,{lookup});continue}
  if(!response.ok||!/text\/html/i.test(response.headers.get('content-type')||''))return null
  const reader=response.body?.getReader();if(!reader)return null
  const chunks=[];let size=0
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;chunks.push(value);if(size>MAX_BYTES){await reader.cancel().catch(()=>{});break}}
  return {url:url.href,html:Buffer.concat(chunks).toString('utf8')}
 }
 return null
}

const decode=s=>s.replace(/&#(\d{2,6});/g,(_,n)=>{const c=Number(n);return c>0&&c<0x110000?String.fromCodePoint(c):' '}).replace(/&#x([0-9a-f]{2,5});/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&rsquo;|&#8217;/g,'’').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#64;|&commat;/g,'@').replace(/&#46;/g,'.')
export function pageText(html){
 return decode(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi,' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|td|th|section|article|span|a|label|button|option|dt|dd|figcaption|blockquote|header|footer|nav|form)>/gi,'\n').replace(/<[^>]+>/g,' '))
  .split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean)
}

const NAME=/\b([A-Z][a-z’'-]+(?: [A-Z]\.)?(?: [A-Z][a-z’'-]+){1,2})\b/
const ORG_WORDS=/\b(Business|Administration|Admissions?|Science|Accounting|Studies|Education|Criminal|Technology|Engineering|Student|Programs?|Degree|Resources|Support|Information|Campus|Careers?|Department|Management|Policy|Privacy|Terms|Development|Leadership|Team|Marketing|Online|Operations|Community|Public|Ownership|Property|Law|Firm|LLC|LLP|PLLC|Inc|Group|Company|Co|Center|Centre|Clinic|Office|Offices|Associates|Partners|Hotel|Church|School|University|Hospital|Medical|Dental|Health|Bank|Insurance|Realty|Venue|Studio|Services|Solutions|Chicago|Nashville|Street|Suite|Floor)\b/
const US_STATES=/\b(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|Ohio|Oklahoma|Oregon|Pennsylvania|Tennessee|Texas|Utah|Vermont|Virginia|Washington|Wisconsin|Wyoming)\b/
const NOT_NAMES=/^(In|At|Of|For|With|From|And|To|By|On|Serving|Located|Visit|Call|Your|Office|Practice|Executive|Events?|Director|Manager|Sales|General|Managing|Human|Contact|About|Our|The|Meet|Read|Learn|Main|Front|Group|Private|Client|Patient|New|Get|View|Click|Call|Email|Phone|Fax|Suite|Street|Avenue|Chicago|Nashville)\b/

// Official directories sometimes publish a Person record instead of visible
// staff cards. Only read explicit Person fields and apply the same role and name checks.
function staffRecords(html){
 const records=[]
 function visit(value,depth){
  if(!value||typeof value!=='object'||depth>6||records.length>=50)return
  if([value['@type']].flat().includes('Person')&&typeof value.name==='string'&&typeof value.jobTitle==='string'){
    const name=value.name.trim(),title=value.jobTitle.trim()
    if(name.length<=80&&title.length<=90&&BOOKER_TITLES.includes(title.toLowerCase())){
      records.push(name+' | '+title)
      if(typeof value.email==='string'&&/^(mailto:)?[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(value.email))records.push(value.email.replace(/^mailto:/i,''))
    }
  }
  for(const item of Object.values(value))visit(item,depth+1)
 }
 for(const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
   try{visit(JSON.parse(match[1]),0)}catch{continue}
 }
 return records
}
export function extractContacts(pages,domain){
 const emails=new Map(),phones=new Set(),people=[]
 for(const {url,html} of pages){
  for(const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)){
   try{emails.set(decodeURIComponent(m[1]).toLowerCase(),url)}catch{continue}
  }
  const rawLines=[...pageText(html),...staffRecords(html)]
  const lines=rawLines.map(line=>line.replace(/\s*[|·–—,:-]?\s*[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i,'').trim()).filter(Boolean)
  for(const line of rawLines){
   for(const m of line.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g))emails.set(m[0].toLowerCase(),url)
   for(const m of line.matchAll(/(?:\+1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g))phones.add(m[0].trim())
  }
  lines.forEach((line,i)=>{
   const lower=line.toLowerCase()
   if(line.length>160)return
   const title=BOOKER_TITLES.find(t=>new RegExp('\\b'+t+'\\b').test(lower));if(!title)return
   // Only use adjacent lines for a standalone title. Degree names, navigation
   // and prose mentioning a business owner must not generate personal emails.
   const trim=s=>s.replace(/^[,:\s|–—-]+|[,:\s|–—-]+$/g,'')
   const pos=lower.indexOf(title)
   const before=trim(line.slice(0,pos)),after=trim(line.slice(pos+title.length))
   const adjacent=!before&&!after
   const candidates=adjacent?[lines[i-1]||'',lines[i+1]||'']:[before||after]
   for(const candidate of candidates){
    const value=trim(candidate).replace(/^(Dr|Ms|Mr|Mrs)\. /,'')
    const m=value.match(NAME)
    if(!m||m[1]!==value)continue
    if(Object.keys(personalForms(m[1])).length&&!NOT_NAMES.test(m[1])&&!ORG_WORDS.test(m[1])&&!US_STATES.test(m[1])&&!BOOKER_TITLES.some(t=>m[1].toLowerCase().includes(t))&&m[1].split(' ').length<=3){
     if(!people.some(p=>p.name===m[1]))people.push({name:m[1],title:title.replace(/\b\w/g,c=>c.toUpperCase()),source:url,line:line.slice(0,140)})
     break
    }
   }
  })
 }
 const all=[...emails.entries()].filter(([e])=>!/\.(png|jpe?g|gif|webp|svg)$/i.test(e)&&!/example\.|sentry|wixpress|godaddy/.test(e)).map(([email,source])=>({email,source,role:sharedMailbox(email),onDomain:!!domain&&email.endsWith('@'+domain)}))
 people.sort((a,b)=>BOOKER_TITLES.indexOf(a.title.toLowerCase())-BOOKER_TITLES.indexOf(b.title.toLowerCase()))
 return {emails:all.slice(0,20),phones:[...phones].slice(0,6),people:people.slice(0,8)}
}

// Guess the company's email format from personal addresses found on the site.
export function emailPattern(emails,domain){
 const locals=emails.filter(e=>e.onDomain&&!e.role&&!sharedMailbox(e.email)&&e.email.endsWith('@'+domain)).map(e=>e.email.split('@')[0])
 if(locals.some(l=>/^[a-z]+\.[a-z]+$/.test(l)))return 'first.last'
 if(locals.some(l=>/^[a-z]+_[a-z]+$/.test(l)))return 'first_last'
 return null
}
export function candidateEmails(name,domain,pattern){
 // Never manufacture a list of conventions from a name alone.
 const local=personalForms(name)[pattern]
 if(!domain||typeof local!=='string'||sharedMailbox(local))return []
 return [local+'@'+domain]
}

export async function researchProspect({placeId},{apiKey,fetch=globalThis.fetch,lookup=dnsLookup,reserve}){
 if(typeof placeId!=='string'||!/^[A-Za-z0-9_-]{10,300}$/.test(placeId))throw new PlacesError('invalid','Unknown prospect.')
 if(!(await reserve('details_enterprise')))throw new PlacesError('cap_reached','This month’s free-tier limit for Google lookups is used up.')
 let details
 try{
  const r=await fetch(`${PLACES_ORIGIN}/v1/places/${encodeURIComponent(placeId)}`,{headers:{'X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':CONTACT_FIELDS},signal:AbortSignal.timeout(5000)})
  if(!r.ok)throw new Error(String(r.status))
  details=await r.json()
 }catch{throw new PlacesError('unavailable','Google did not return this organization’s website.')}
 const website=typeof details.websiteUri==='string'?details.websiteUri:''
 const phone=typeof details.nationalPhoneNumber==='string'?details.nationalPhoneNumber:''
 if(!website)return {website:'',phone,domain:'',pages:[],emails:[],phones:phone?[phone]:[],people:[],pattern:null,assessment:assessOrganization({}),note:'Google has no website for this organization. Call the main number and ask who books food for meetings and events.'}
 let home
 try{home=await fetchPage(website,{fetch,lookup})}catch{home=null}
 const domain=(()=>{try{return new URL(home?.url||website).hostname.replace(/^www\./,'')}catch{return ''}})()
 const pages=home?[home]:[]
 if(home){
  const base=new URL(home.url)
  const links=[...home.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
   .map(m=>{try{return {href:new URL(decode(m[1]),base),text:m[2].replace(/<[^>]+>/g,' ')}}catch{return null}})
   .filter(l=>l&&l.href.hostname.replace(/^www\./,'')===domain&&l.href.pathname.replace(/\/$/,'')!==base.pathname.replace(/\/$/,''))
  const peopleLinks=links.filter(l=>PAGE_HINT.test(l.href.pathname)||PAGE_HINT.test(l.text))
  const evidence=links.filter(l=>!peopleLinks.includes(l)&&!OTHERS_PAGE.test(l.href.pathname)&&(EVIDENCE_HINT.test(l.href.pathname)||EVIDENCE_HINT.test(l.text)))
  // Up to 4 people pages and 2 evidence pages (6 pages after the homepage).
  const dedupe=list=>[...new Map(list.map(l=>[l.href.origin+l.href.pathname.replace(/\/+$/,''),l.href.origin+l.href.pathname])).values()]
  const staffLink=l=>Number(/\b(team|staff|leadership|directory|people|management|administration)\b/i.test(l.href.pathname+' '+l.text))
  const peoplePages=dedupe(peopleLinks.sort((a,b)=>staffLink(b)-staffLink(a))).slice(0,4)
  const policyLinks=links.filter(l=>!OTHERS_PAGE.test(l.href.pathname)&&!/[.]pdf$/i.test(l.href.pathname)&&POLICY_HINT.test(l.href.pathname+' '+l.text))
  const unique=[...peoplePages,...dedupe([...policyLinks,...evidence]).filter(u=>!peoplePages.includes(u)).slice(0,2)]
  const more=await Promise.all(unique.map(u=>fetchPage(u,{fetch,lookup}).catch(()=>null)))
  pages.push(...more.filter(Boolean))
 }
 // Look one level deeper for named staff bios linked by official directories.
 // Avoid repeating an already fetched page or following off-domain profiles.
 const bios=new Set()
 // Institutions often put a staff directory one level below About or Contact.
 for(const page of pages.slice(1)){
  for(const m of page.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   if(bios.size>=2)break
   try{
    const link=new URL(decode(m[1]),page.url)
    if(link.origin!==new URL(home.url).origin||link.search||pages.some(p=>p.url===link.href))continue
    if(/staff.directory|human.resources|leadership.team|meet.our.team|our.people|event.staff|administrative.staff|office.staff/i.test(link.pathname+' '+m[2]))bios.add(link.href)
   }catch{continue}
  }
 }
 const directory=extractContacts(pages,domain)
 const missing=directory.people.filter(p=>!directory.emails.some(e=>Object.values(personalForms(p.name)).some(local=>e.email===local+'@'+domain)))
 for(const page of pages){
  for(const match of page.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   if(bios.size>=3)break
   try{
    const link=new URL(decode(match[1]),page.url)
    if(link.origin!==new URL(home.url).origin||link.search||pages.some(p=>p.url===link.href))continue
    const words=(link.pathname+' '+match[2].replace(/<[^>]*>/g,' ')).toLowerCase().replace(/[^a-z]+/g,' ')
    if(missing.some(p=>p.name.toLowerCase().split(/\s+/).every(w=>words.split(' ').includes(w))))bios.add(link.href)
   }catch{continue}
  }
 }
 if(bios.size){
   const profiles=await Promise.all([...bios].map(url=>fetchPage(url,{fetch,lookup,timeoutMs:1500}).catch(()=>null)))
   pages.push(...profiles.filter(p=>p&&new URL(p.url).hostname.replace(/^www\./,'')===domain))
 }
 const found=bios.size?extractContacts(pages,domain):directory
 if(phone&&!found.phones.includes(phone))found.phones.unshift(phone)
 // Never assign one person's published address to somebody sharing a
 // first name or initial. Mailbox verification cannot establish ownership.
 const published=new Set(found.emails.map(e=>e.email))
 const matches=found.people.map(person=>{
  const locals=new Set(Object.values(personalForms(person.name)))
  return found.emails.filter(e=>e.onDomain&&!e.role&&locals.has(e.email.split('@')[0]))
 })
 // Infer a format only from another named person with an unambiguous published match.
 const formats=new Set()
 matches.forEach((items,i)=>{
  for(const item of items){
   if(matches.filter(group=>group.includes(item)).length!==1)continue
   for(const [form,local] of Object.entries(personalForms(found.people[i].name))){
    if(item.email===local+'@'+domain)formats.add(form)
   }
  }
 })
 const pattern=formats.size===1?[...formats][0]:null
 const candidates=found.people.map(p=>candidateEmails(p.name,domain,pattern))
 const people=found.people.map((p,i)=>{
  const listed=matches[i].find(e=>matches.filter(row=>row.includes(e)).length===1)
  const guesses=listed?[]:candidates[i].filter(email=>!published.has(email)&&!sharedMailbox(email)&&candidates.filter(list=>list.includes(email)).length===1)
  return {...p,email:listed?.email||null,guesses}
 })
 const assessment=assessOrganization({pages,people,website:home?.url||website,name:details.displayName?.text||'',address:typeof details.formattedAddress==='string'?details.formattedAddress:''})
 if(assessment.site_mismatch||assessment.located_elsewhere?.length)return {website:'',phone,domain:'',pages:[],emails:[],phones:phone?[phone]:[],people:[],pattern:null,assessment,note:assessment.summary}
 return {website:home?.url||website,phone,domain,pages:pages.map(p=>p.url),emails:found.emails.filter(e=>people.some(p=>p.email===e.email)),phones:found.phones,people,pattern,
  assessment,
  note:home?(people.length?'':'No named office manager or events contact on the site. Call and ask who books food for meetings.'):'The website could not be read automatically.'}
}

// Reoon power-mode check for one address. Waits up to 9 seconds (function limit is 10).
export async function verifyEmail(email,{reoonKey,fetch=globalThis.fetch,reserve}){
 if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email))throw new PlacesError('invalid','Not an email address.')
 if(sharedMailbox(email))throw new PlacesError('invalid','A named individual’s email is required. Shared mailboxes cannot be verified.')
 if(!reoonKey)throw new PlacesError('unavailable','Email verification is not set up yet (REOON_API_KEY).')
 if(!(await reserve('reoon')))throw new PlacesError('cap_reached','This month’s email verification limit is used up.')
 let r
 try{r=await fetch(`https://emailverifier.reoon.com/api/v1/verify?email=${encodeURIComponent(email)}&key=${encodeURIComponent(reoonKey)}&mode=power`,{signal:AbortSignal.timeout(9000)})}
 catch{return {email,status:'pending',safe:false,note:'Reoon is still checking. Try again in a minute.'}}
 if(!r.ok)throw new PlacesError('unavailable','Reoon did not accept the request. Check the key and credits.')
 const j=await r.json().catch(()=>({}))
 if(j?.email!=null&&(typeof j.email!=='string'||j.email.trim().toLowerCase()!==email.toLowerCase()))
  throw new PlacesError('unavailable','The verifier returned a different address. Check again.')
 const status=['safe','invalid','disabled','disposable','inbox_full','catch_all','role_account','spamtrap','unknown'].includes(j.status)?j.status:'unknown'
 return {email,status,safe:status==='safe'&&j.is_safe_to_send===true,score:Number.isFinite(j.overall_score)?j.overall_score:null}
}

// Extract only explicit catering terms. A dining menu price isn't a group quote.
export function kitchenSignals(pages){
 const result={sources:[]}
 for(const page of pages){
  const content=pageText(page.html).join(' ')
  if(!/cater|group (?:orders?|meals?)|private events?/i.test(content+' '+page.url))continue
  const price=content.match(/\$(\d{1,3}(?:\.\d{1,2})?)\s*(?:\/|per)\s*(?:guest|person|head)\b/i)
  const minimum=content.match(/(?:minimum (?:catering )?order(?: of| is)?\s*:?\s*\$(\d+(?:\.\d+)?)|\$(\d+(?:\.\d+)?)\s+(?:catering |order )?minimum)/i)
  const radius=content.match(/deliver(?:y|ies)?(?: available)?(?: within| up to| radius of| radius:)?\s+(\d+)[ -]miles?/i)
  const portable=/boxed (?:meal|lunch)|drop[- ]off catering/i.test(content)
  const events=/wedding catering|full[- ]service catering|cater weddings/i.test(content)
  if(!(price||minimum||radius||portable||events))continue
  if(price)result.perPerson??=Number(price[1])
  if(minimum)result.minimum??=Number(minimum[1]||minimum[2])
  if(radius)result.radius??=Number(radius[1])
  if(portable)result.portable=true
  if(events)result.events=true
  result.sources.push(page.url)
 }
 return result
}
export async function readKitchen(restaurant,{fetch=globalThis.fetch}={}){
 if(!restaurant.website)return restaurant
 const scan=async()=>{
   const home=await fetchPage(restaurant.website,{fetch,timeoutMs:1800})
   if(!home)return restaurant
   const links=[]
   for(const m of home.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
     if(!/catering|private.events|menu/i.test(m[1]+m[2]))continue
     try{
       const u=new URL(m[1],home.url)
       if(u.origin===new URL(home.url).origin&&u.href!==home.url&&!/\.pdf/i.test(u.pathname))links.push(u.href)
     }catch{continue}
   }
   const targets=[...new Set(links)].sort((a,b)=>Number(/cater/i.test(b))-Number(/cater/i.test(a))).slice(0,2)
   const pages=await Promise.all(targets.map(url=>fetchPage(url,{fetch,timeoutMs:1800}).catch(()=>null)))
   return {...restaurant,kitchen:kitchenSignals([...pages.filter(Boolean),home])}
 }
 let timer
 try{return await Promise.race([scan(),new Promise(resolve=>{timer=setTimeout(()=>resolve(restaurant),3900)})])}
 catch{return restaurant}finally{clearTimeout(timer)}
}
