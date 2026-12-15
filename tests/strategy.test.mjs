import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'

// Load the real TypeScript used by the browser without a network listener.
const vite=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,watch:null,hmr:false,ws:false},optimizeDeps:{noDiscovery:true}})
after(()=>vite.close())
const {planTerritory,canRecordStatus}=await vite.ssrLoadModule('/src/strategy.ts')
const {prospectBrief,prospectPlan,fitScore}=await vite.ssrLoadModule('/src/buyers.ts')
const {mergeResearch,verificationState}=await vite.ssrLoadModule('/src/contactPolicy.ts')
const kitchen={name:'Test Kitchen',price_tier:'under_20',service_types:['boxed','drop_off']}
const buyer=(type,overrides={})=>({id:type,name:'Fictional '+type,google_place_id:'ChIJ'+type,buyer_type:type,distance_miles:2,status:'new',...overrides})
const clear=()=>null
const ids=(result,key)=>result.plays.find(p=>p.key===key)?.prospects.map(p=>p.id)??[]
const allIds=result=>result.plays.flatMap(p=>p.prospects.map(b=>b.id))
const evidence=fields=>({research:{assessment:{buys_food:'strong',score_adjust:10,summary:'Regular team meals.',signals:[],occasions:[],...fields}}})

test('pending or failed checks yield no outreach, even if prospects exist',()=>{
 const p=buyer('hospital'),result=planTerritory(kitchen,[p],null)
 assert.deepEqual(result.plays,[])
 assert.equal(result.next.size,0)
 for(const status of ['queued','contacted'])assert.equal(canRecordStatus(p,status,result.next.get(p.id),false),false)
})

test('opt-outs disappear, existing accounts rank by orders, and neither gets a cold pitch',()=>{
 const people=[buyer('hospital'),buyer('law_firm'),buyer('school')]
 const result=planTerritory(kitchen,people,p=>p.id==='school'?{route:'blocked'}:{route:'reorder',rank:p.id==='law_firm'?0:1})
 assert.deepEqual(ids(result,'customers'),['law_firm','hospital'])
 assert.deepEqual(allIds(result),['law_firm','hospital'])
 assert.match(result.next.get('school').move,/Do not contact/)
 for(const p of people){
  const action=result.next.get(p.id)
  assert.equal(prospectPlan(kitchen,p,action),null)
  assert.equal(canRecordStatus(p,'queued',action,false),false)
 }
})

test('the strategy, detail and opener agree on menu versus sample, even with a higher fit score',()=>{
 const people=[buyer('corporate_office'),buyer('medical_practice'),buyer('dental_office'),buyer('hospital')]
 const result=planTerritory(kitchen,people,clear)
 assert.deepEqual(ids(result,'samples'),['hospital','corporate_office'])
 assert.deepEqual(ids(result,'repeat'),['medical_practice','dental_office'])
 assert.equal(result.next.get('hospital').samplePoints,111)
 assert.equal(result.next.get('hospital').sampleReason,'88 restaurant fit + 15 school, university or hospital + 8 typically large buyer type')
 assert.equal(result.next.get('corporate_office').samplePoints,79)
 assert.equal(fitScore(kitchen,people[1]).score,80)
 for(const p of people){
  const action=result.next.get(p.id)
  const plan=prospectPlan(kitchen,p,action),brief=prospectBrief(kitchen,p,action)
  if(action.kind==='menu'){
   assert.match(brief.move,/menu/i)
   assert.doesNotMatch([plan.opener,plan.sample,...plan.followUp].join(' '),/sample|tasting/i)
  }else assert.match(brief.move,/sample/i)
 }
})

test('saved assessments from the old rules cannot boost a prospect into the sample list',()=>{
 const current=buyer('dental_office',evidence({method:'rules',version:2}))
 const old=buyer('dental_office',evidence({method:'rules',version:1}))
 const noResearch=buyer('dental_office')
 assert.equal(fitScore(kitchen,old).score,fitScore(kitchen,noResearch).score)
 assert.deepEqual(ids(planTerritory(kitchen,[old],clear),'samples'),[])
 assert.deepEqual(ids(planTerritory(kitchen,[current],clear),'samples'),['dental_office'])
})

test('a full shortlist does not trigger an extra drop in the detail view',()=>{
 const people=['Alpha','Bravo','Charlie','Delta'].map(id=>buyer('corporate_office',{id,name:id+' Office'}))
 const result=planTerritory(kitchen,people,clear)
 assert.equal(ids(result,'samples').length,3)
 assert.equal(result.next.get('Delta').kind,'partner')
 assert.equal(prospectPlan(kitchen,people[3],result.next.get('Delta')).sample,'')
})

test('a wrong branch, negative evidence, incompatible services, and group dining hold recommendations',()=>{
 const p=buyer('corporate_office')
 for(const [r,c] of [
  [kitchen,buyer('event_venue',evidence({buys_food:'against'}))],
  [kitchen,buyer('corporate_office',evidence({site_mismatch:true}))],
  [kitchen,buyer('corporate_office',evidence({located_elsewhere:['FL'],score_adjust:6}))],
  [{...kitchen,service_types:['group_dining']},p],
  [{...kitchen,cate_offer:'group_dining'},p],
 ]){
  const out=planTerritory(r,[c],clear),rec=out.next.get(c.id)
  assert.equal(rec.kind,'hold')
  assert.deepEqual(allIds(out),[])
  assert.equal(prospectPlan(r,c,rec),null)
  assert.equal(canRecordStatus(c,'contacted',rec,false),false)
 }
 assert.equal(fitScore(kitchen,buyer('corporate_office',evidence({located_elsewhere:['FL'],score_adjust:6}))).score,71)
})

test('no repeated cold pitches to queued or contacted prospects, and preview cannot queue live prospects',()=>{
 const p=buyer('hospital')
 const ready=planTerritory(kitchen,[p],clear).next.get(p.id)
 assert.equal(canRecordStatus(p,'queued',ready,true),false)
 assert.equal(canRecordStatus(p,'queued',ready,false),true)
 for(const status of ['queued','contacted','won','not_a_fit']){
  const row={...p,status}
  const result=planTerritory(kitchen,[row],clear)
  assert.deepEqual(allIds(result),[])
  assert.equal(canRecordStatus(row,'contacted',result.next.get(row.id),false),status==='queued')
 }
})

test('another kitchen working the same Google location removes it from cold offers without suppressing another branch',()=>{
 const a=buyer('hospital'),b=buyer('corporate_office')
 const result=planTerritory(kitchen,[a,b],p=>p.id===a.id?{route:'reserved'}:null)
 assert.deepEqual(allIds(result),[b.id])
 const rec=result.next.get(a.id)
 assert.match(rec.move,/another restaurant/i)
 assert.equal(canRecordStatus(a,'queued',rec,false),false)
 assert.equal(prospectPlan(kitchen,a,rec),null)
 assert.equal(result.next.get(b.id).kind,'sample')
})

test('a new search preserves checks for the same mailbox only and allows pending retries',()=>{
 const old={verified:{'x@test.example':{status:'pending',safe:false},'old@test.example':{status:'safe',safe:true}}}
 const fresh=mergeResearch({emails:[{email:'x@test.example'}],people:[]},old)
 assert.deepEqual(Object.keys(fresh.verified),['x@test.example'])
 assert.equal(verificationState(fresh.verified['x@test.example']),'retry')
 assert.equal(verificationState({status:'safe',safe:false}),'unsafe')
 assert.equal(verificationState({status:'invalid',safe:true}),'unsafe')
 assert.equal(verificationState({status:'safe',safe:true}),'safe')
})

test('a network opportunity is visible to internal reviewers only and cannot become a sample or queued outreach',()=>{
 const rows=[buyer('hospital'),buyer('school'),buyer('corporate_office')]
 const plan=planTerritory(kitchen,rows,p=>({route:p.id==='school'?'review':p.id==='hospital'?'network':'reorder',rank:1}))
 assert.deepEqual(ids(plan,'network'),['hospital'])
 assert.deepEqual(ids(plan,'customers'),['corporate_office'])
 assert.deepEqual(ids(plan,'samples'),[])
 assert.match(plan.next.get('hospital').move,/permission/)
 for(const p of rows){
  const next=plan.next.get(p.id)
  assert.equal(canRecordStatus(p,'queued',next,false),false)
  assert.equal(prospectPlan(kitchen,p,next),null)
 }
})
