// Restaurant preview scoring: the /cook/ page uses the original engine (fit score, reasons,
// sample drops). Bundled with esbuild so the TypeScript sources run under node --test.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'cook-'))
await build({ entryPoints: ['src/cook/actions.ts','src/cook/engine.ts', 'src/cook/plan.ts'], bundle: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'silent' })
const { searchTypes, buyerCounts, inVertical, verticalFits, scoreLeads, VERTICALS } = await import(pathToFileURL(join(dir, 'engine.js')).href)
const { safeBuyer, webMatch, inferProfile, contactOptions, canCheck } = await import(pathToFileURL(join(dir, 'plan.js')).href)

const listing = { placeId: 'r1', name: 'Fictional Trattoria', address: '1 Main St, Nashville, TN 37214, USA', location: { latitude: 36.17, longitude: -86.68 },
  primaryType: 'italian_restaurant', types: ['italian_restaurant', 'restaurant'], businessStatus: 'OPERATIONAL', phone: '', website: '', mapsUrl: '', hours: [], priceLevel: 'PRICE_LEVEL_MODERATE', priceRange: null }
const lead = (id, buyerType, distanceMiles, segment = 'office') => ({ placeId: id, name: 'Org ' + id, address: 'Nashville, TN', location: { latitude: 36.17, longitude: -86.68 }, segment, buyerType, distanceMiles, primaryType: '', types: [], mapsUrl: '' })

test('screen 2 lists every vertical with a reason, not just three', () => {
  const p = { ...inferProfile(listing), portable: true, balanced: true, events: true }
  const fits = verticalFits(listing, p)
  assert.equal(fits.length, VERTICALS.length)
  assert.ok(fits.every(f => f.why.length > 20))
  const events = fits.find(f => f.vertical.key === 'events')
  assert.match(events.why, /full-service events/)
  assert.notEqual(events.level, 'weak')
})

test('event venues are weak when the kitchen does not cater formal events', () => {
  const p = { ...inferProfile(listing), portable: true, balanced: false, events: false }
  assert.equal(verticalFits(listing, p).find(f => f.vertical.key === 'events').level, 'weak')
})

test('screen 3 scores each prospect with reasons and names its buyer type', () => {
  const p = { ...inferProfile(listing), portable: true, balanced: true, events: true }
  const leads = [lead('a', 'law_firm', 2), lead('b', 'hospital', 4, 'medical'), lead('c', 'university', 6, 'school'), lead('d', 'church', 25, 'school'), lead('r1', 'law_firm', 1)]
  const { rows, samples } = scoreLeads(listing, p, leads, {}, 20)
  assert.equal(rows.length, 3, 'drops out-of-radius leads and the restaurant itself')
  assert.ok(rows.every(r => r.score >= 0 && r.score <= 100 && r.reasons.length > 0))
  assert.deepEqual(rows.map(r => r.label).sort(), ['Hospital', 'Law firm', 'University'])
  assert.ok(rows[0].score >= rows[1].score && rows[1].score >= rows[2].score)
  assert.ok(samples.has('b') && samples.has('c'), 'hospitals and universities are sample drop candidates')
})

const source='https://firm.test/team'
const staff=(name,guesses=[])=>({name,title:'Office Manager',source,guesses,email:null})
const research={domain:'firm.test',website:source,pages:[source],phones:[],people:[],emails:[{email:'info@firm.test',source,onDomain:true,role:true}]}
test('only unique, on-site named guesses can be checked when another published staff address supports the pattern',()=>{
 const a={...research,emails:[...research.emails,{email:'jane.doe@firm.test',source,onDomain:true,role:false}],people:[staff('Ana Park',['ana@firm.test','ana.park@firm.test','ana@unrelated.test']),staff('Ana Smith',['ana@firm.test']),{...staff('Jane Doe'),email:'jane.doe@firm.test'}]}
 assert.deepEqual(contactOptions(a).people[0].options.map(x=>x.kind),['Guessed'])
 assert.ok(canCheck(a,'ana.park@firm.test'))
 for(const email of ['ana@firm.test','info@firm.test','ana@unrelated.test'])assert.ok(!canCheck(a,email))
 assert.ok(!canCheck(research,'info@firm.test'))
 assert.ok(!canCheck({...a,people:a.people.slice(0,2)},'ana.park@firm.test'))
 for(const assessment of [{site_mismatch:true},{located_elsewhere:['elsewhere']},{buys_food:'against'}])assert.ok(!canCheck({...a,assessment},'ana.park@firm.test'))
})
test('published individual address keeps its own source and untrusted staff pages are excluded',()=>{
 const contact={...staff('Ana Park'),email:'ana.park@firm.test'}
 const r={...research,people:[contact,{...staff('Alex Park'),source:'https://other.test'}],emails:[{email:contact.email,onDomain:true,role:false,source:source+'/directory'}]}
 const result=contactOptions(r)
 assert.equal(result.people.length,1)
 assert.deepEqual(result.people[0].options,[{email:contact.email,kind:'Published',source:source+'/directory'}])
})
test('tasting reasons and shortlist use identical eligibility, including service and location holds',()=>{
 const p={...inferProfile(listing),portable:true,events:false,balanced:false}
 const check=(type,assessment={},d=3,kitchen=p)=>scoreLeads(listing,kitchen,[lead('test',type,d)],{test:{...research,assessment:{buys_food:'unknown',signals:[],score_adjust:0,...assessment}}},30)
 for(const result of [check('wedding_venue',{buys_food:'strong'}),check('hospital',{site_mismatch:true}),check('hospital',{buys_food:'against'}),check('hospital',{},11),check('insurance_agency',{headcount:{value:200,what:'beds'}}),check('hospital',{},1,{...p,portable:false})]){
   assert.equal(result.samples.size,0)
   assert.equal(result.rows[0].drop.eligible,false)
 }
 const selected=check('law_firm',{headcount:{value:30,what:'employees'}})
 assert.ok(selected.samples.has('test'))
 assert.match(selected.rows[0].drop.reason,/30 employees/)
 assert.equal(selected.rows[0].drop.points,selected.rows[0].score+15+4)
 assert.equal(selected.rows[0].drop.lane,'office')
 assert.match(selected.rows[0].drop.math,/of 139 points/)
 assert.ok(selected.rows[0].drop.score<=100)
})
test('same-priority sample candidates prefer the person with a named organizer',()=>{
 const p={...inferProfile(listing),portable:true}
 const a={...research,assessment:{buys_food:'unknown',signals:[],booker:staff('Ana Park')}}
 const res=scoreLeads(listing,p,[lead('a','hospital',2),lead('b','hospital',2)],{b:a},10)
 assert.deepEqual([...res.samples],['b','a'])
})

test('no shared, unattached, stale or academic fallback on either screen',()=>{
 for(const local of ['hello','info','business','business.administration','badministration','team','sales','front.desk','private.events','a.person']){
  const email=local+'@firm.test'
  const r={...research,emails:[{email,source,onDomain:true,role:false}]}
  assert.ok(!canCheck(r,email))
  assert.ok(!canCheck({...r,people:[{...staff('Ana Park',[email]),email}]},email))
  assert.equal(contactOptions({...r,people:[staff('Business Administration',[email])]}).people.length,0)
 }
})

test('distinct opportunities, repeat evidence, safety holds and sample costs',()=>{
 const p={...inferProfile(listing),budget:'value',portable:true,events:false,balanced:false,style:'quick'}
 const facts={other:research,office:research,blocked:{...research,assessment:{buys_food:'against',signals:[],score_adjust:-20}},
  project:{...research,assessment:{buys_food:'strong',signals:[{kind:'training',weight:1,label:'Training meals'}],score_adjust:8}}}
 const result=scoreLeads(listing,p,[lead('closing','title_closing',2),lead('project','construction',2),lead('office','corporate_office',4),lead('other','hospital',2,'medical'),lead('blocked','university',1,'school')],facts,10)
 assert.equal(result.picks.length,3)
 assert.equal(result.picks[0].row.lead.placeId,'project')
 assert.equal(new Set(result.picks.map(x=>x.row.lead.placeId)).size,3)
 assert.ok(result.picks.every(x=>x.why&&x.move&&!x.row.opportunity.held))
 assert.ok(!result.samples.has('blocked'))
 assert.ok(result.samples.has('project'))
 // Title offices reorder for closings: eligible without a reported headcount when the kitchen does drop-off.
 assert.ok(result.samples.has('closing'))
 assert.match(result.rows.find(x=>x.lead.placeId==='closing').drop.reason,/recurring office lunch/i)
})
test('menu tiers overlap without double-counting a price match',()=>{
 const p={...inferProfile(listing),budget:'value',portable:true}
 const score=additional=>scoreLeads(listing,{...p,additional},[lead('a','law_firm',5)],{},10).rows[0].score
 assert.equal(score(['value']),score([]))
 assert.ok(score(['mid'])>=score([]))
})

test('balanced plates improve team fit without inventing a buffet service',()=>{
 const score=balanced=>scoreLeads(listing,{...inferProfile(listing),portable:true,events:false,balanced},[lead('team','athletics',3)],{},10)
 assert.equal(score(true).rows[0].score-score(false).rows[0].score,8)
 assert.match(score(true).rows[0].breakdown,/team menu/)
 assert.ok(!score(true).restaurant.service_types.includes('buffet'))
})

test('professional offices support separate tags including dentists with no duplicate lookup',()=>{
 const types=searchTypes(['offices','healthcare'])
 assert.equal(types.filter(x=>x==='dental_office').length,1)
 const keys=['law_firm','dental_office','title_closing','insurance_agency','corporate_office']
 assert.ok(keys.every(k=>searchTypes(['offices']).includes(k)))
 const rows=scoreLeads(listing,inferProfile(listing),[...keys,'hospital'].map(k=>lead(k,k,1)),{},5).rows
 const offices=rows.filter(x=>inVertical(x,'offices'))
 assert.deepEqual(buyerCounts(offices).map(([k])=>k).sort(),keys.sort())
 assert.ok(inVertical(offices.find(x=>x.lead.buyerType==='dental_office'),'healthcare'))
})
test('manual Reoon requires named personal work address and an official source',()=>{
 const input={name:'Ana Park',email:'ana.park@firm.test',source}
 assert.ok(webMatch(research,input))
 for(const change of [{name:'Business Administration'},{source:'https://firm.test.bad.test'},{email:'info@firm.test'},{email:'tom@firm.test'},{email:'ana.park@wrong.test'}])
   assert.ok(!webMatch(research,{...input,...change}))
 assert.ok(!webMatch({...research,assessment:{site_mismatch:true}},input))
})

const {csv,draftEmail}=await import(pathToFileURL(join(dir,'actions.js')).href)
test('rolls up abbreviations, campuses and bank branches while excluding food vendors',()=>{
 const items=[['FoTL','corporate_office'],['Friends of the Library','corporate_office'],['Regional Bank - West','bank'],['Regional Bank Downtown Branch','bank'],['North State University','university'],['NSU Science Hall','university'],['South Cafe','corporate_office'],['West','restaurant']]
 const leads=items.map(([name,t],i)=>({...lead('x'+i,t,2),name,types:[t]}))
 const {rows}=scoreLeads(listing,inferProfile(listing),leads,{},10)
 assert.equal(rows.length,3)
 assert.ok(rows.every(x=>x.locations.length===2))
 assert.equal(scoreLeads(listing,inferProfile(listing),leads,{},10,[{placeId:'x1',key:'',domain:''}]).rows.length,2)
})
test('safe export requires confirmed published identity, suppressing catch-all, guessed and unsafe results',()=>{
 const email='ana.park@firm.test'
 const fact={...research,people:[{...staff('Ana Park'),email}],emails:[{email,source,onDomain:true,role:false}]}
 for(const [status,safe,show] of [['safe',true,true],['catch_all',true,false],['safe',false,false],['invalid',false,false]]){
   const r={...fact,verified:{[email]:{status,safe}}}
   const {rows}=scoreLeads(listing,inferProfile(listing),[{...lead('a','law_firm',2),name:'=unsafe'}],{a:r},10)
   assert.equal(!!safeBuyer(r),show)
   assert.equal(csv(rows).includes(email),show)
   assert.ok(csv(rows).includes("'=unsafe"))
   assert.equal(safeBuyer({...r,people:[staff('Ana Park',[email])]}),undefined)
 }
})
test('size and contactability beat proximity, no role before research',()=>{
 const p=inferProfile(listing)
 const items=[lead('local','corporate_office',0.1),lead('staff','corporate_office',8)]
 const {rows,picks}=scoreLeads(listing,p,items,{local:{...research,website:'',domain:''},staff:{...research,phone:'555',assessment:{buys_food:'unknown',headcount:{value:200,what:'employees'}}}},10)
 assert.equal(rows[0].lead.placeId,'staff')
 assert.ok(!picks.some(x=>x.row.lead.placeId==='local'))
 assert.equal(scoreLeads(listing,p,items,{},10).rows[0].opportunity.contact,'Research pending')
})
test('branded street opener and buyer-specific copy avoid repeating city',()=>{
 const kitchen={...listing,name:'Fictional Italia - River City',address:'123 Lovers Ln, River City, KY, USA'}
 for(const [type,word] of [['university','campus'],['hospital','staff appreciation'],['event_venue','list of catering partners']]){
   const row=scoreLeads(kitchen,inferProfile(kitchen),[lead('x',type,1)],{},10).rows[0]
   const copy=draftEmail(kitchen,row,true)
   if(type!=='event_venue')assert.ok(copy.startsWith('Subject: Fictional catering: Complimentary lunch'))
   assert.ok(copy.includes('Fictional Italia on Lovers Lane'))
   assert.equal(copy.split('River City').length,2)
   assert.ok(copy.includes(word))
 }
})

test('unreachable institution never qualifies for a tasting or a priority pick',()=>{
 const facts={a:{...research,website:'',domain:'',pages:[]}}
 const r=scoreLeads(listing,inferProfile(listing),[lead('a','hospital',1)],facts,5)
 assert.equal(r.picks.length,0)
 assert.equal(r.rows[0].drop.eligible,false)
 assert.equal(r.samples.size,0)
})
test('unrelated domain is not validated by a corporate reference in the title',async()=>{
 const {assessOrganization}=await import('../server/assessment.mjs')
 const url='https://apparel.test'
 const a=assessOrganization({name:'Fiction of the Library',website:url,pages:[{url,html:'<title>Apparel - Fiction of the Library</title>'}]})
 assert.ok(a.site_mismatch)
})

test('campus initials, co-branded hospitals and system departments share one local record',()=>{
 const names=['North Coast University','NCU Alumni Association','NCU Science Annex','Field Center @ NCU ARB','Parent Ridgepoint Regional Hospital','Ridgepoint Hospital','Med Center CCU','Med Center Health Lung Program','South tower Med center- Labor','The Medical Center - NCU Sciences']
 const rows=scoreLeads(listing,inferProfile(listing),names.map((name,i)=>({...lead('t'+i,i<4||i===9?'university':'hospital',1),name,address:i===7?'22 Test, Ste 1, River City, KY 12345, USA':'11 Test, River City, KY 12345, USA'})),{},10).rows
 assert.deepEqual(rows.map(r=>r.locations.length).sort(),[2,4,4])
})

test('structured staff records still require a named person and role',async()=>{
 const {extractContacts}=await import('../server/research.mjs')
 const html='<script type="application/ld+json">'+JSON.stringify([{'@type':'Person',name:'Ana Park',jobTitle:'HR Manager',email:'ana.park@firm.test'},{'@type':'Organization',name:'Test Firm',jobTitle:'Office Manager'}])+'</script>'
 const r=extractContacts([{url:source,html}],'firm.test')
 assert.deepEqual(r.people.map(p=>p.name),['Ana Park'])
 assert.equal(r.emails[0].email,'ana.park@firm.test')
})

test('an abbreviated state on an outlying farm does not break a campus acronym',()=>{
 const names=['Western Example University','Western Ee University Farm','WEU Alumni','ABC Center @ WEU AREC','WEU Agriculture Center']
 const results=scoreLeads(listing,inferProfile(listing),names.map((name,i)=>({...lead('u'+i,'university',2),name})),{},10)
 assert.equal(results.rows.length,1)
 assert.equal(results.rows[0].locations.length,5)
})
test('unrelated universities with the same initials stay separate',()=>{
 const names=['Western Example University','West Elm University','WEU Office']
 const results=scoreLeads(listing,inferProfile(listing),names.map((name,i)=>({...lead('u'+i,'university',2),name})),{},10)
 assert.equal(results.rows.length,3)
})

test('local school suffix is dropped only if the base organization is also listed',()=>{
 const names=['New Heights Academy of Nashville','New Heights Academy','New Heights Academy of West City']
 const rows=scoreLeads(listing,inferProfile(listing),names.map((name,i)=>({...lead('s'+i,'school',1),name})),{},10).rows
 assert.deepEqual(rows.map(r=>r.locations.length).sort(),[1,2])
})

test('sample list keeps spots for office lunches and institutions in a versatile kitchen',()=>{
 const p={...inferProfile(listing),portable:true,events:true,balanced:false}
 const leads=[...Array.from({length:8},(_,i)=>lead('h'+i,i%2?'hospital':'university',2+i/10)),...['title_closing','law_firm','accounting_firm','finance','health_admin'].map((t,i)=>({...lead('o'+i,t,3),name:'Firm '+'abcde'[i]}))]
 leads.forEach((l,i)=>{l.name=l.name+' '+i})
 const res=scoreLeads(listing,p,leads,{},10)
 const lanes=[...res.samples].map(id=>res.rows.find(r=>r.lead.placeId===id).drop.lane)
 assert.ok(lanes.filter(x=>x==='office').length>=5)
 const types=[...res.samples].map(id=>res.rows.find(r=>r.lead.placeId===id).lead.buyerType).filter(t=>t!=='hospital'&&t!=='university')
 assert.equal(new Set(types).size,types.length)
 assert.ok(lanes.filter(x=>x==='institution').length>=4)
})
test('preschools, elementary schools and long-term care hospitals are held from samples',()=>{
 const p={...inferProfile(listing),portable:true,events:true}
 const res=scoreLeads(listing,p,[{...lead('a','school',1),name:'The Gardner School of Midtown'},{...lead('b','school',1),name:'Churchwell Elementary School'},{...lead('c','hospital',1),name:'Select Specialty Hospital - Nashville'},{...lead('d','health_admin',1),name:'Nashville Healthcare Center MetroCenter'}],{},10)
 assert.equal(res.samples.size,0)
 assert.ok(res.rows.every(r=>!r.drop.eligible))
})
test('own customer list flags matches as win-back and keeps them out of samples and picks',()=>{
 const p={...inferProfile(listing),portable:true,events:true}
 const own=[{name:'Riverbend Title',key:'riverbendtitle',domain:'',restaurant:'Fictional Trattoria',orders:9,last:'2025-04-01'}]
 const res=scoreLeads(listing,p,[{...lead('a','title_closing',1),name:'Riverbend Title'},{...lead('b','hospital',2),name:'Northfield Hospital'}],{a:research,b:research},10,[],own)
 const row=res.rows.find(r=>r.lead.placeId==='a')
 assert.equal(row.customer.orders,9)
 assert.equal(row.drop.eligible,false)
 assert.match(row.drop.reason,/Win them back/)
 assert.ok(!res.samples.has('a'))
 assert.ok(res.picks.every(x=>x.row.lead.placeId!=='a'))
 assert.equal(res.rows.length,2)
})
