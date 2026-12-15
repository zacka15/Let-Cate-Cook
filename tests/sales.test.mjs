import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'

const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const {outcomes,cents,plus,tasks,byPriority,draftFor,eligibleRecipients,validateEntry}=await vite.ssrLoadModule('/src/sales.ts')
const {sampleProspects,SAMPLE_RESTAURANT}=await vite.ssrLoadModule('/src/fixtures.ts')
const kitchen={...SAMPLE_RESTAURANT,id:'r',price_tier:'under_20',service_types:['boxed','drop_off']}
const buyer={...sampleProspects('r')[0],id:'a',status:'new'}
const day='2026-12-15'
const event=(kind,n,fields={})=>({kind,seq:n,id:'activity-'+n,happened_on:plus(day,-10+n),prospect_id:'a',...fields})
const run=(history,route='new',p=buyer)=>tasks(kitchen,[p],history,route?new Map([[p.id,{route,rank:0}]]):null,false,day)[0]
const recipient='host@example.org'
const safe={status:'safe',safe:true}
const researched={...buyer,research:{people:[{name:'Robin Example',email:recipient,guesses:['r@example.org']}],emails:[{email:recipient,onDomain:true}],verified:{[recipient]:safe,'r@example.org':safe}}}
test('two referrals from ten completed tastings, no counted schedules, repeats credit once and costs can be unknown',()=>{
 const drops=Array.from({length:10},(_,n)=>event('drop',n,{amount_cents:n?1000:null}))
 const orders=[event('order',11,{sample_id:drops[0].id,order_ref:'paid-a',amount_cents:250000,contact_name:'Different payer'}),
  event('order',12,{sample_id:drops[1].id,order_ref:'paid-b',amount_cents:14900})]
 const log=[...drops,...orders,event('scheduled',4)]
 assert.deepEqual(outcomes(log),{converted:2,drops:10,rate:0.2,paid:2,sales:264900,credited:264900,cost:9000,missing:1})
 const repeated=outcomes([...log,...orders,{...orders[0],order_ref:'paid-c'},{...orders[1],order_ref:'paid-d',prospect_id:'x'}])
 assert.equal(repeated.rate,.2)
 assert.equal(repeated.paid,4)
 assert.equal(repeated.credited,514900)
 assert.equal(outcomes([]).rate,null)
})
test('eligibility is fail-closed on stale or missing customer matches, suppression or a competing team',()=>{
 for(const route of [null,'review','reserved','network','blocked','reorder']){
  const t=run([event('drop',1)],route)
  assert.equal(t.draft,null)
  assert.equal(t.lane,route==='blocked'?'paused':route==='reorder'?'retain':'review')
 }
 assert.equal(run([event('drop',1),event('opt_out',2)]).lane,'paused')
 assert.equal(run([event('drop',1),event('hold',2),event('reply',3)]).lane,'paused')
 assert.equal(run([event('drop',1),event('hold',2,{next_on:day})]).label,'Revisit conversation')
 assert.equal(run([event('drop',1),event('hold',2),event('resume',3)]).draft,null)
})
test('today, future, earlier paid orders and replies use actual event dates and calendar-day arithmetic',()=>{
 assert.equal(plus('2024-02-28',1),'2024-02-29')
 assert.equal(plus('2026-12-31',1),'2027-01-01')
 const done=run([event('drop',9)])
 assert.equal(done.draft,'thanks')
 assert.equal(done.due,day)
 const future=run([event('scheduled',8,{next_on:plus(day,2)})])
 assert.equal(future.lane,'later')
 assert.equal(future.draft,null)
 assert.equal([future,done].sort(byPriority)[0],done)
 assert.equal(run([event('reply',9),event('order',10,{happened_on:'2025-01-01'})],'new',{...buyer,status:'won'}).label,'Read buyer reply')
 assert.equal(run([event('drop',1),event('order',2)]).lane,'retain')
 assert.equal(run([event('outbound',2)]).draft,'follow')
 assert.equal(run([event('outbound',1),event('outbound',2)]).draft,null)
 assert.equal(run([event('outbound',1),event('reply',2)]).label,'Read buyer reply')
})
test('only published safe addresses can be selected and approval never counts as sending',()=>{
 assert.deepEqual(eligibleRecipients(researched),[recipient])
 const t=run([event('drop',1)],'new',researched)
 assert.match(draftFor(t,recipient),/Hi Robin/)
 assert.equal(draftFor(t,'r@example.org'),'')
 assert.equal(draftFor(run([], 'blocked',researched),recipient),'')
 assert.match(run([event('approved',1,{recipient})],'new',researched).label,/manual send/)
 const bad={...researched,research:{...researched.research,verified:{[recipient]:{status:'safe',safe:false}}}}
 assert.equal(run([event('approved',1,{recipient})],'new',bad).lane,'review')
 assert.equal(run([event('approved',1,{recipient})],'new',buyer).lane,'review')
 assert.throws(()=>validateEntry(bad,[],{kind:'approved',recipient,happened_on:day,note:'Draft'},day))
})
test('log validation rejects malformed dollars, invalid order IDs, future events and incorrect links',()=>{
 assert.equal(cents('1.01'),101)
 assert.equal(cents(''),null)
 for(const x of ['-1','1.005','Infinity','1e3'])assert.throws(()=>cents(x))
 const drop=event('drop',8)
 const paid=event('order',9,{order_ref:'one',sample_id:drop.id,amount_cents:1,contact_name:'Event organizer'})
 for(const contact_name of [undefined,null,'  '])assert.throws(()=>validateEntry(buyer,[drop],{...paid,contact_name},day),/paying organizer/)
 for(const fields of [{order_ref:' '},{happened_on:'2026-12-16'},{happened_on:'2026-02-30'},{amount_cents:0},{sample_id:'bad'},{happened_on:'2025-01-01'}]){
  assert.throws(()=>validateEntry(buyer,[drop],{...paid,...fields},day))
 }
 validateEntry(buyer,[drop],paid,day)
})
test('preview persists the ledger, rejects stale tabs, real leads and duplicate orders',async()=>{
 const data=new Map()
 const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
 try{
  const {previewStore}=await vite.ssrLoadModule('/src/store.ts')
  const s=previewStore()
  const id=await s.addRestaurant(SAMPLE_RESTAURANT)
  await s.addProspects([...sampleProspects(id),{...buyer,restaurant_id:id,google_place_id:'real'}])
  const [p,real]=await s.prospects(id)
  const drop={kind:'drop',happened_on:'2025-01-01'}
  await assert.rejects(s.recordActivity(real,[],drop),/Only sample/)
  await s.recordActivity(p,[],drop)
  await assert.rejects(s.recordActivity(p,[],drop),/changed/)
  const history=await previewStore().activities()
  const paid={kind:'order',happened_on:'2025-01-02',order_ref:'one',sample_id:history[0].id,amount_cents:12345,contact_name:'Other organizer'}
  await s.recordActivity((await s.prospects(id))[0],history,paid)
  const won=(await s.prospects(id))[0]
  assert.equal(won.status,'won')
  await assert.rejects(s.recordActivity(won,await s.activities(),{...paid,order_ref:' ONE '}),/already/)
  assert.equal(outcomes(await s.activities()).rate,1)
 }finally{if(saved)Object.defineProperty(globalThis,'localStorage',saved);else delete globalThis.localStorage}
})
