import {test, after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {checkInbox} from '../server/buyer-inbox.mjs'
const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const {researchBatch,candidateAddress,loadDesk,seedDesk,saveActivity,checkBeforeApproval}=await vite.ssrLoadModule('/src/deskData.ts')
const {SAMPLE_RESTAURANT,sampleProspects}=await vite.ssrLoadModule('/src/fixtures.ts')
const {loadSampleKitchens}=await vite.ssrLoadModule('/src/demo.ts')
const {today,draftFor,outcomes}=await vite.ssrLoadModule('/src/sales.ts')
const {store}=await vite.ssrLoadModule('/src/store.ts')
const email='host@example.org'
const found={website:'https://example.org',people:[],emails:[{email,onDomain:true}],phones:[],domain:'example.org',phone:'',pages:[],note:'',pattern:null}
const row={restaurant:{id:'kitchen'},prospect:{id:'buyer',google_place_id:'location',status:'new'},lane:'acquire',decision:{route:'new'}}
function mockServices({routes=['new','new'],result={email,status:'safe',safe:true}}={}){
 const calls=[],saved=[]
 const api={
  check:async(r,[p])=>{assert.equal(r,'kitchen');calls.push('check');return new Map([[p.id,{route:routes.shift()}]])},
  lookup:async p=>{calls.push('lookup');assert.equal(p,'location');return found},
  verify:async e=>{calls.push('verify');assert.equal(e,email);if(result instanceof Error)throw result;return result},
  save:async (id,fields,status)=>{calls.push('save');saved.push({id,fields,status})},
 }
 return {api,calls,saved}
}
const signal=new AbortController().signal
test('two synthetic kitchens share real decision rules and preserve changes across reopening the demo',async()=>{
 const data=new Map(), prop=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
 try {
  await assert.rejects(loadSampleKitchens({mode:'team'},true),/Preview/)
  const juniper=await loadSampleKitchens(store,true)
  await seedDesk(juniper)
  await store.updateRestaurant(juniper,{price_tier:'20_to_45'})
  await loadSampleKitchens(store,true)
  await seedDesk(juniper)
  const restaurants=await store.restaurants()
  assert.equal(restaurants.length,2)
  assert.equal(restaurants.find(r=>r.id===juniper).price_tier,'20_to_45')
  const {rows,warnings}=await loadDesk(restaurants,today(),signal,store,()=>{throw new Error('Unexpected lookup')})
  assert.deepEqual(warnings,[])
  assert.equal(rows.length,18)
  const at=(name,first)=>rows.find(t=>t.prospect.name===name&&(t.restaurant.id===juniper)===first)
  assert.equal(at('Harbor Logistics',false).label,'Repeat buyer review')
  assert.equal(at('Harbor Logistics',true).decision.route,'network')
  assert.equal(at('Harbor Logistics',true).draft,null)
  assert.equal(at('Millbrook Family Dental',false).label,'Second order review')
  assert.equal(at('Millbrook High School',false).label,'Reactivation review')
  assert.equal(at('Northgate Pediatrics',false).decision.route,'reserved')
  assert.equal(at('Northgate Pediatrics',true).draft,'thanks')
  for(const first of [true,false])assert.equal(at('Valley Regional Hospital',first).label,'Do not contact')
  assert.equal(outcomes(rows.flatMap(t=>t.history)).credited,54000)
  assert.equal(outcomes(rows.flatMap(t=>t.history)).rate,0.5)
  const reserved=at('Northgate Pediatrics',false)
  await assert.rejects(store.recordActivity(reserved.prospect,[],{kind:'drop',happened_on:today()}),/Another kitchen/)
  const host=at('Northgate Pediatrics',true)
  await store.recordActivity(host.prospect,host.history,{kind:'opt_out',happened_on:today()})
  await assert.rejects(store.updateProspect(reserved.prospect.id,{status:'new'},'not_a_fit'),/opted out/)
  await store.addProspects(sampleProspects('later-kitchen').slice(2,3))
  assert.equal((await store.prospects('later-kitchen'))[0].status,'not_a_fit')
 } finally { if(prop)Object.defineProperty(globalThis,'localStorage',prop);else delete globalThis.localStorage }
})

for(const count of [25,50,100])test('portfolio queue checks all '+count+' kitchens in one lookup and isolates holds',async()=>{
 const restaurants=Array.from({length:count},(_,i)=>({...SAMPLE_RESTAURANT,id:'k'+i,service_types:['drop_off'],price_tier:'under_20'}))
 const prospects=restaurants.flatMap(({id})=>Array.from({length:25},(_,i)=>({
  ...sampleProspects(id)[i%12],id:id+'-'+i,google_place_id:'place'+id+'-'+i,status:'new',
 })))
 const source={mode:'team',prospects:async()=>prospects,activities:async()=>[]}
 let calls=0
 const {rows,warnings}=await loadDesk(restaurants,today(),signal,source,async(k,ps)=>{
  assert.equal(k,null);assert.equal(ps.length,25*count);calls++
  return new Map(ps.map((p,i)=>[p.id,{rank:i,route:['blocked','network','reserved','reorder'][i%25]||'new'}]))
 })
 assert.equal(calls,1)
 assert.deepEqual(warnings,[])
 assert.equal(new Set(rows.map(t=>t.prospect.id)).size,count*25)
 assert.equal(rows.filter(r=>r.label==='Do not contact').length,count)
 assert.equal(rows.filter(r=>r.lane==='retain').length,count)
 assert.ok(rows.every(r=>r.decision.route==='new'||!r.draft))
 assert.ok(rows.some(r=>r.draft))
})
test('a failed portfolio lookup removes drafts across all kitchens',async()=>{
 const restaurants=[{...SAMPLE_RESTAURANT,id:'k',service_types:[]}]
 const source={mode:'team',prospects:async()=>[{...sampleProspects('k')[0],id:'x',status:'new'}],activities:async()=>[]}
 const {rows,warnings}=await loadDesk(restaurants,today(),signal,source,async()=>{throw new Error('offline')})
 assert.deepEqual(warnings,['the portfolio'])
 assert.equal(rows[0].draft,null)
 assert.equal(rows[0].lane,'review')
})
test('approval rechecks incoming mail and stops for new replies, partial coverage or unavailable mail',async()=>{
 const research={...found,verified:{[email]:{status:'safe',safe:true}}}
 const task={...row,prospect:{...row.prospect,research},history:[]}
 const clear={matches:[],checked:1,partial:false}
 const reply={...clear,matches:[{key:'incoming-1'}]}
 await checkBeforeApproval(task,async(k,p)=>{assert.equal(k,'kitchen');assert.equal(p,'buyer');return clear})
 for(const bad of [null,{...clear,partial:true},{...clear,checked:0},{...clear,matches:null}]) {
  await assert.rejects(checkBeforeApproval(task,async()=>bad),/incomplete/)
 }
 await assert.rejects(checkBeforeApproval(task,async()=>reply),/reply needs review/)
 await assert.rejects(checkBeforeApproval(task,async()=>{throw new Error('offline')}),/offline/)
 await checkBeforeApproval({...task,history:[{kind:'reply',source_key:'incoming-1'}]},async()=>reply)
})
test('research deduplicates a location, persists first, and checks buyer status again before Reoon',async()=>{
 const s=mockServices()
 const rows=[{...row,lane:'paused'},{...row,lane:'review'},{...row,decision:{route:'reserved'}},row,row]
 assert.deepEqual(await researchBatch(rows,signal,()=>{},s.api),{checked:1,verified:1})
 assert.deepEqual(s.calls,['check','lookup','save','check','verify','save'])
 assert.equal(s.saved[0].fields.status,'researching')
 assert.equal(s.saved[1].status,'researching')
 assert.equal(s.saved[1].fields.status,'contact_found')
 assert.equal(s.saved[1].fields.research.verified[email].safe,true)
})
test('a 25-location run shares checks in groups of ten, saves completed work and omits a newly matched buyer',async()=>{
 const buyers=Array.from({length:25},(_,i)=>({...row,prospect:{...row.prospect,id:'p'+i,google_place_id:'g'+i}}))
 const sizes=[],written=[]
 const services={
  check:async(_,ps)=>{
   sizes.push(ps.length)
   return new Map(ps.map(p=>[p.id,{route:sizes.length===2&&p.id==='p3'?'reorder':'new'}]))
  },
  lookup:async()=>found,verify:async e=>({email:e,status:'safe',safe:true}),
  save:async(id,fields)=>{if(fields.status==='contact_found')written.push(id)}
 }
 const result=await researchBatch(buyers,signal,()=>{},services)
 assert.deepEqual(result,{checked:25,verified:24})
 assert.deepEqual(sizes,[10,10,10,10,5,5])
 assert.ok(!written.includes('p3'))
})
test('research pauses when a new domain resolves to a customer or suppression',async()=>{
 for(const routes of [['blocked'],['new','reserved'],['new','reorder'],['new','network'],['new','blocked']]){
  const s=mockServices({routes})
  await researchBatch([row],signal,()=>{},s.api)
  assert.ok(!s.calls.includes('verify'))
 }
 const stop=new AbortController()
 stop.abort()
 const s=mockServices()
 await researchBatch([row],stop.signal,()=>{},s.api)
 assert.deepEqual(s.calls,[])
})
test('site mismatches, guesses, unsafe and off-domain mailboxes do not get auto-selected',async()=>{
 for(const r of [{...found,assessment:{site_mismatch:true}},{...found,emails:[],people:[{guesses:[email]}]},
  {...found,emails:[{email,onDomain:false}]},{...found,verified:{[email]:{status:'safe',safe:false}}}]){
  assert.equal(candidateAddress(r),undefined)
 }
 const s=mockServices({result:{email,status:'safe',safe:false}})
 assert.equal((await researchBatch([row],signal,()=>{},s.api)).verified,0)
 assert.equal(s.saved[1].fields.status,'researching')
})
test('Reoon failure stops the batch with prior results saved, retry reuses saved website data',async()=>{
 const s=mockServices({result:new Error('Cap reached')})
 await assert.rejects(researchBatch([row],signal,()=>{},s.api),/Cap/)
 assert.equal(s.saved.length,1)
 const retry=mockServices()
 await researchBatch([{...row,prospect:{...row.prospect,...s.saved[0].fields}}],signal,()=>{},retry.api)
 assert.deepEqual(retry.calls,['check','check','verify','save'])
})
test('Cate mailbox uses caller-scoped research and inbound email only, no cross-branch data or message bodies',async()=>{
 const received_at='2026-12-01T13:00:00.000Z'
 const hit={email:email.toUpperCase(),location_id:'k1',item_key:'email:abc',received_at,subject:'PRIVATE',all_sources:['email'],preview:'PRIVATE'}
 const rows=[hit,hit,...[{bounced:true},{relevance:'hidden'},{location_id:'k2'},{email:'unverified@example.org'},{all_sources:['form']},{received_at:null}].map((x,i)=>({...hit,item_key:'email:'+i,...x}))]
 const scope=[]
 const q={select:()=>q,eq:(field,v)=>{scope.push([field,v]);return q},maybeSingle:async()=>({data:{research:{...found,verified:{[email]:{status:'safe',safe:true}}}}})}
 const caller={schema:s=>s==='lcc'?{from:()=>q}:{rpc:async(name,args)=>{
  assert.equal(s,'public')
  assert.equal(name,'catering_mail_feed')
  assert.equal(args.loc,'k1')
  assert.equal(args.visibility,'incoming')
  assert.equal(args.query,email)
  return {data:{rows}}
 }}}
 const result=await checkInbox(caller,'r1','k1','p1')
 assert.deepEqual(scope,[['restaurant_id','r1'],['id','p1']])
 assert.deepEqual(result,{matches:[{key:'k1/email:abc/'+received_at,receivedAt:received_at}],checked:1,partial:false})
 const truncated={schema:s=>s==='lcc'?caller.schema(s):{rpc:async()=>({data:{rows:[],has_more:true}})}}
 assert.equal((await checkInbox(truncated,'r1','k1','p1')).partial,true)
})
test('sample desk loads once, holds a buyer, approves a draft, records outreach and persists conversion across reloads',async()=>{
 const data=new Map(), prop=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
 try {
  const id=await store.addRestaurant(SAMPLE_RESTAURANT)
  await store.addProspects(sampleProspects(id))
  await seedDesk(id); await seedDesk(id)
  const read=async()=> (await loadDesk(await store.restaurants(),today(),signal)).rows
  const rows=await read()
  assert.equal(rows.length,12)
  assert.equal(rows.filter(x=>x.lane==='paused').length,1)
  assert.equal(rows.filter(x=>x.lane==='due').length,2)
  assert.equal(outcomes(await store.activities()).rate,0.5)
  const host=rows.find(t=>t.draft==='thanks')
  const recipient='robin@example.org'
  await saveActivity(host,{kind:'approved',recipient,note:draftFor(host,recipient),happened_on:today()})
  const reload=async()=> (await read()).find(t=>t.prospect.id===host.prospect.id)
  const approved=await reload()
  assert.equal(approved.label,'Approved for manual send')
  assert.equal(approved.prospect.status,'contacted')
  await saveActivity(approved,{kind:'outbound',happened_on:today()})
  assert.equal((await reload()).lane,'later')
  await saveActivity(await reload(),{kind:'order',amount_cents:11122,order_ref:'p1',sample_id:host.history[0].id,contact_name:'Other company',happened_on:today()})
  assert.equal((await reload()).lane,'retain')
  assert.equal(outcomes(await store.activities()).rate,1)
 } finally { if(prop)Object.defineProperty(globalThis,'localStorage',prop);else delete globalThis.localStorage }
})
