import {policyHit,policyResult} from './venue-policy.mjs'
// Base assessment of one organization from its own website, without AI.
// Reads the pages research already fetched and records evidence: does this organization
// buy food for groups, how big is it, what occasions does it run, and is anything against it.
// The output shape is the one an AI assessment will fill later (method: 'rules' → 'ai').
// It describes the organization only; restaurant fit is applied in src/buyers.ts, so one
// assessment can be reused for every restaurant in the city.

import {pageText} from './research.mjs'

export const ASSESSMENT_VERSION=2

// Each signal: what it means for catering, and the phrases that show it.
// `weight` is the evidence strength for "this organization buys food for groups".
export const SIGNALS=[
 {kind:'catering',label:'Mentions catering or meals for groups',weight:3,occasion:null,
  re:/\b(catered|catering(?! (menu|services?|department|team|manager))|boxed lunch(es)?|lunch (is|will be) (provided|served)|breakfast (is|will be) (provided|served)|meals? (is|are|will be) provided|light refreshments|refreshments (will be|are) (served|provided)|food (will be|is) provided)\b/i},
 {kind:'rep_lunch',label:'Hosts drug or vendor rep lunches',weight:3,occasion:'rep_lunch',
  re:/\b(pharmaceutical|drug|vendor|industry|device) reps?\b[^.!?]{0,60}\b(lunch(es)?|breakfast|meal)\b|\brep lunch(es)?\b|\blunch[- ]and[- ]learns?\b/i},
 {kind:'staff_meals',label:'Mentions a team meal',weight:3,occasion:'staff_appreciation',
  re:/\b(staff|employee|teacher|nurse|team|client|holiday)( appreciation)? (lunch(es)?|breakfasts?|dinners?|luncheons?)\b/i},
 {kind:'training',label:'Runs trainings, seminars or classes',weight:2,occasion:'training',
  re:/\b(seminars?|workshops?|(staff|employee|team|new[- ]hire|annual) trainings?|CLE|continuing education|CE credits?|webinars?|orientation|in-service|onboarding sessions?|lunch and learn|info(rmation(al)?)? sessions?)\b/},
 {kind:'meetings',label:'Holds meetings on site',weight:2,occasion:'meetings',
  re:/\b(board meetings?|staff meetings?|client meetings?|team meetings?|general meetings?|monthly meetings?|conference rooms?|boardroom|meeting (rooms?|space))\b/i},
 {kind:'events',label:'Runs events',weight:2,occasion:'events',
  re:/\b((staff|employee|teacher|nurse|volunteer|customer|client) appreciation|holiday part(y|ies)|luncheons?|galas?|fundraisers?|open houses?|banquets?|receptions?|conferences?(?! call)|retreats?|graduations?|ceremon(y|ies)|celebrations?|grand opening|awards? (night|dinner|ceremony)|tournaments?|homecoming|commencement|upcoming events|events calendar|annual (dinner|meeting|event|party))\b/i},
 {kind:'vendor_list',label:'Mentions catering rules or outside vendors',weight:3,occasion:'preferred_vendor',
  re:/\b(preferred|approved|recommended) (food vendors?|caterers?|catering partners?)\b|\boutside (caterers?|catering) (is |are )?(welcome|allowed|permitted)\b|\bbring (in )?your own caterer\b/i},
 {kind:'growth',label:'Growing or hiring',weight:1,occasion:null,
  re:/\b(we('| a)re hiring|now hiring|join our team|open positions|careers at|new (office|location|clinic|campus)|now open|expanding)\b/i},
 // Against: food already handled, or not a live business.
 {kind:'onsite_food',label:'Has its own kitchen or exclusive caterer',weight:-3,occasion:null,
  re:/\b(in-house (catering|chef|kitchen)|executive chef|exclusive caterer|on-?site (cafeteria|caf[eé]|kitchen|dining)|our (chef|culinary team|catering team)|dining hall|food service (department|team)|full-service kitchen)\b/i},
 {kind:'no_outside_food',label:'Does not allow outside food',weight:-4,occasion:null,
  re:/\bexclusive caterer\b|\bno outside (food|catering|caterers)\b|\boutside (food|catering|caterers) (is |are )?not (permitted|allowed)\b/i},
 {kind:'closed',label:'May be closed or moved',weight:-6,occasion:null,
  re:/\b(permanently closed|we have closed|has closed|closing our doors|this office has moved|we('| ha)ve moved to)\b/i},
]

// Headcount: "45 employees", "team of 30", "over 1,200 students", "250-bed hospital".
const PEOPLE_WORDS='employees|staff( members)?|team members|attorneys|lawyers|physicians|providers|doctors|dentists|clinicians|nurses|professionals|associates|agents|advisors|accountants|CPAs|engineers|students|faculty|members|families|congregants|volunteers|people'
const HEADCOUNT=[
 new RegExp(`\\b(?:over|more than|nearly|almost|about|approximately|some)?\\s*(\\d{1,3}(?:,\\d{3})+|\\d{2,6})\\s*\\+?\\s*(?:full[- ]time\\s+)?(${PEOPLE_WORDS})\\b`,'i'),
 new RegExp(`\\b(?:team|staff|family|group) of (?:over |more than )?(\\d{2,5})\\s*\\+?(?:\\s+(${PEOPLE_WORDS}))?`,'i'),
 ]
const LOCATIONS=/\b(\d{1,3}) (locations|offices|clinics|campuses|branches|practices|schools|centers|dealerships)\b/i

const clip=s=>s.length>150?s.slice(0,147).trimEnd()+'…':s
const numberOf=s=>Number(String(s).replace(/,/g,''))

// One line counts once per signal; menus and navigation (very short lines) are skipped
// for the weaker signals so a nav link called "Events" doesn't count as running events.
// Pages about other people's businesses: news, blogs, case studies, client industries, reviews.
export const OTHERS_PAGE=/\/(news|newsroom|media|investors?|ir|ir-[a-z-]+|feed|press-releases?|blog|blogs|articles?|press|stories|case-stud(y|ies)|industries|clients|portfolio|testimonials?|reviews?|directory|tenants|listings?)(\/|$)/i
// A customer review or testimonial ("I had my exam here and they were great!").
// A headline, menu item or form label: mostly Capitalized Words and no sentence ("Reason for Scheduling Meeting Room").
function headline(line){
 if(/[.!?]\s*$/.test(line)||/[.!?]\s/.test(line))return false
 const ws=line.split(/\s+/).filter(w=>w.length>3)
 return ws.length>=2&&ws.filter(w=>/^[A-Z“"']/.test(w)).length/ws.length>=0.7
}
const REVIEW_LINE=/\b(I|I'm|I've|my|me)\b.*\b(here|they|staff|recommend|experience|visit|thank)\b|★|⭐|\b\d(\.\d)? stars?\b/i

function scan(pages){
 const policies=[],found=[],seen=new Set()
 let headcount=null,locations=null
 for(const {url,html} of pages){
  let path='/';try{path=new URL(url).pathname}catch{/* keep '/' */}
  if(OTHERS_PAGE.test(path))continue
  for(const raw of pageText(html)){
   const line=raw.trim();if(line.length<6||line.length>600)continue
   if(REVIEW_LINE.test(line))continue
   const kind=policyHit(line)
   if(kind&&!policies.some(h=>h.kind===kind))policies.push({kind,source:url,quote:line})
   const isHeadline=headline(line)
   const words=line.split(' ').length
   const contributed=/\b(pot[ -]?lucks?|bring (a|your own) (dish|lunch|food|meal)|provided by volunteers|donated (meals?|food|lunch)|volunteer[- ]prepared)\b/i.test(line)
   for(const s of SIGNALS){
    if(contributed&&['catering','staff_meals','rep_lunch'].includes(s.kind))continue
    if(words<4&&s.weight<3&&s.weight>0)continue
    if(isHeadline&&s.weight>0&&s.kind!=='vendor_list')continue
    const m=line.match(s.re);if(!m)continue
    const key=`${s.kind}|${line.toLowerCase().slice(0,80)}`;if(seen.has(key))continue
    seen.add(key)
    found.push({kind:s.kind,label:s.label,weight:s.weight,occasion:s.occasion,match:m[0],quote:clip(line),source:url})
   }
   for(const re of HEADCOUNT){
    const m=line.match(re);if(!m)continue
    const value=numberOf(m[1]),what=(m[2]||'people').toLowerCase()
    if(!Number.isFinite(value)||value<5||value>200000)continue
    // A year ("since 1998, families...") is not a headcount.
    if(/^(19|20)\d\d$/.test(m[1]))continue
    if(!headcount||value>headcount.value)headcount={value,what,quote:clip(line),source:url}
    break
   }
   const loc=line.match(LOCATIONS)
   if(loc){const n=Number(loc[1]);if(n>=2&&n<=500&&(!locations||n>locations.value))locations={value:n,what:loc[2].toLowerCase(),quote:clip(line),source:url}}
  }
 }
 return {found,headcount,locations,policies}
}

const OCCASION_LABEL={rep_lunch:'Rep lunches',staff_appreciation:'Staff and team meals',training:'Trainings and seminars',meetings:'Meetings',events:'Events',preferred_vendor:'Preferred-caterer list'}

// Evidence that this organization buys food for groups:
//  strong      catering, rep lunches, staff meals or a caterer list found
//  some        gatherings (events, meetings, trainings) found, but no food mentioned
//  none_found  pages read, nothing either way
//  against     own kitchen, no outside food, or possibly closed
//  unknown     the website could not be read
// Generic words that don't identify an organization.
const GENERIC=new Set('the a an of and at in on for to by inc llc llp pllc pc co company group center centre clinic office offices practice family medical health care dental law firm associates partners services solutions nashville tennessee tn east west north south downtown location campus church school university hospital hotel cpas cpa accounting insurance realty bank motors auto'.split(' '))
const words=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(Boolean)

// Is this website the organization's own? Google listings sometimes link to a building,
// a parent company or a directory. The brand is the part of the name before " - ", "|" or ",".
export function siteBelongsTo(name,website,homeHtml=''){
 if(!name||!website)return true
 const brand=words(String(name).split(/\s[-–|]\s|,/)[0]).filter(w=>w.length>=3&&!GENERIC.has(w))
 if(!brand.length)return true
 let host='';try{host=new URL(website).hostname.replace(/^www\./,'').toLowerCase()}catch{return true}
 const title=(homeHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')+' '+(homeHtml.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1]||'')
 // Parent-company references in a subsidiary's title are insufficient.
 const signature=words(name).filter(w=>w.length>1).map(w=>w[0]).join('')
 if(brand.length>=2&&signature.length>=3&&!brand.some(w=>host.replace(/[^a-z0-9]/g,'').includes(w))&&!host.includes(signature)&&!host.includes(brand.map(w=>w[0]).join('')))return false
 const haystack=host.replace(/[^a-z0-9]/g,'')+' '+words(title).join(' ')
 // Initialisms count: "Tennessee State University" -> tsu.
 const initials=words(name).filter(w=>!['the','of','and','at'].includes(w)).map(w=>w[0]).join('')
 return brand.some(w=>haystack.includes(w))||(initials.length>=3&&host.includes(initials))
}

// Where the site says the organization is. Street addresses on the site ("…, FL 33602")
// that are all in another state mean a namesake or a head office somewhere else.
const ADDRESS_STATE=/,\s*([A-Z]{2})\s+\d{5}\b/g
const STATE_NAMES={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'}
// States the site places itself in: street addresses ("…, FL 33602"), or a state named
// at least twice ("Florida probate attorneys"). Our own state named once counts as ours.
export function siteStates(pages,ours=''){
 const states=new Set(),named=new Map()
 for(const {html} of pages)for(const line of pageText(html)){
  for(const m of line.matchAll(ADDRESS_STATE))if(STATE_NAMES[m[1]])states.add(m[1])
  for(const [code,full] of Object.entries(STATE_NAMES))if(new RegExp(`\\b${full}\\b`).test(line))named.set(code,(named.get(code)||0)+1)
 }
 for(const [code,n] of named)if(n>=2||code===ours)states.add(code)
 return states
}
const stateOf=address=>String(address||'').match(/,\s*([A-Z]{2})\s+\d{5}/)?.[1]||''

export function assessOrganization({pages=[],people=[],website='',name='',address=''}={}){
 const base={version:ASSESSMENT_VERSION,method:'rules',assessed_at:new Date().toISOString()}
 if(!pages.length){
  return {...base,buys_food:'unknown',confidence:'low',score_adjust:0,signals:[],headcount:null,locations:null,occasions:[],booker:null,
   summary:website?'Their website could not be read, so there is no evidence either way.':'No website on Google, so there is no evidence either way.'}
 }
 if(name&&!siteBelongsTo(name,website,pages[0]?.html||'')){
  let host=website;try{host=new URL(website).hostname.replace(/^www\./,'')}catch{/* keep */}
  return {...base,buys_food:'unknown',confidence:'low',score_adjust:0,signals:[],headcount:null,locations:null,occasions:[],booker:null,site_mismatch:true,
   summary:`Google links ${name} to ${host}, which doesn't look like their own site, so it wasn't used as evidence. Find their real website or call.`}
 }
 const {found,headcount,locations,policies}=scan(pages)
 const ours=stateOf(address),theirs=siteStates(pages,ours)
 const elsewhere=ours&&theirs.size>0&&!theirs.has(ours)?[...theirs].sort():null
 // Keep at most two quotes per kind, strongest kinds first.
 const perKind=new Map()
 for(const f of found){const list=perKind.get(f.kind)||[];if(list.length<2)list.push(f);perKind.set(f.kind,list)}
 const signals=[...perKind.values()].flat().sort((a,b)=>Math.abs(b.weight)-Math.abs(a.weight))
 const kinds=new Set(signals.map(s=>s.kind))
 if(policies.some(h=>h.kind==='restricted'))kinds.add('no_outside_food')
 const positive=signals.filter(s=>s.weight>0),negative=signals.filter(s=>s.weight<0)
 const food=['catering','rep_lunch','staff_meals','vendor_list'].some(k=>kinds.has(k))
 const gatherings=['training','meetings','events'].filter(k=>kinds.has(k)).length
 const against=kinds.has('closed')||kinds.has('no_outside_food')||(kinds.has('onsite_food')&&!food)
 const buys_food=against?'against':food?'strong':gatherings>=1?'some':'none_found'
 // Points added to the restaurant fit score (−20 to +16).
 let score_adjust={strong:10,some:4,none_found:pages.length>=3?-3:0,against:-12}[buys_food]
 if(kinds.has('closed'))score_adjust=-20
 if(headcount&&!['beds','rooms','guest rooms','families','members','congregants'].includes(headcount.what))score_adjust+=headcount.value>=100?4:headcount.value>=25?2:0
 if(locations&&locations.value>=3)score_adjust+=2
 // A different branch's headcount and number of locations do not apply locally.
 if(elsewhere)score_adjust=0
 const occasions=[...new Set(positive.map(s=>s.occasion).filter(Boolean))]
 // Booker: the best-ranked named person research found (research sorts by booking title).
 const top=people[0]
 const booker=top?{name:top.name,title:top.title,email:top.email||null,source:top.source}:null
 const evidence=positive.length+negative.length
 const confidence=elsewhere?'low':evidence>=4&&pages.length>=2?'high':evidence>=2?'medium':'low'
 return {...base,...(!elsewhere?{policy:policyResult(policies)}:{}),buys_food,confidence,score_adjust,...(elsewhere?{located_elsewhere:elsewhere}:{}),
  signals:signals.map(({kind,label,weight,quote,source,match})=>({kind,label,weight,match,quote,source})),
  headcount,locations,occasions,booker,
  summary:(elsewhere?`Their site lists addresses in ${elsewhere.join(', ')}, not ${ours}: it may be a namesake or a head office, so it isn't scored. Check before reaching out. `:'')+summarize({buys_food,kinds,occasions,headcount,locations,booker,pages:pages.length})}
}

function summarize({buys_food,kinds,occasions,headcount,locations,booker,pages}){
 const parts=[]
 const lead={
  strong:kinds.has('vendor_list')?'Works with outside caterers.':kinds.has('rep_lunch')?'Hosts rep lunches.':kinds.has('catering')||kinds.has('staff_meals')?'Mentions catering or group meals.':'Runs regular trainings, meetings and events.',
  some:'Mentions gatherings. Confirm who handles food.',
  none_found:`Nothing on ${pages} page${pages===1?'':'s'} of their site about meetings, events or food.`,
  against:kinds.has('closed')?'The site suggests they may be closed or have moved.':kinds.has('no_outside_food')?'Their site says outside food isn’t allowed.':'They appear to handle food in-house.',
 }[buys_food]
 parts.push(lead)
 const occ=occasions.filter(o=>o!=='preferred_vendor').map(o=>OCCASION_LABEL[o].toLowerCase())
 if(occ.length&&buys_food!=='against')parts.push(`Occasions seen: ${occ.join(', ')}.`)
 if(headcount)parts.push(`About ${headcount.value.toLocaleString('en-US')} ${headcount.what}.`)
 if(locations)parts.push(`${locations.value} ${locations.what}.`)
 if(booker)parts.push(`Likely booker: ${booker.name}, ${booker.title}.`)
 return parts.join(' ')
}
