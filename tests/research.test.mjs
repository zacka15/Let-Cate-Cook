import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assertPublicUrl,extractContacts,emailPattern,candidateEmails,researchProspect,verifyEmail} from '../server/research.mjs'

const publicDns=async()=>[{address:'93.184.215.14',family:4}]

test('a shared first name or ambiguous initial cannot assign the wrong published email',async()=>{
 const html='<p>Jenna Park, Office Manager</p><p>Jenna Reed, Events Coordinator</p><p>Jacob Park, Managing Partner</p><p>jenna.reed@firm.test jpark@firm.test</p>'
 const fetch=async url=>String(url).startsWith('https://places.googleapis.com')
  ?Response.json({websiteUri:'https://firm.test/'})
  :new Response(html,{headers:{'content-type':'text/html'}})
 const {people}=await researchProspect({placeId:'ChIJfictional0023'},{apiKey:'k',fetch,lookup:publicDns,reserve:async()=>true})
 assert.equal(people.length,3)
 assert.equal(people.find(p=>p.name==='Jenna Reed').email,'jenna.reed@firm.test')
 for(const p of people.filter(p=>p.name.endsWith('Park'))){
  assert.equal(p.email,null)
  assert.ok(!p.guesses.includes('jpark@firm.test'))
 }
})
test('only public websites can be read',async()=>{
 await assertPublicUrl('https://firm.example.com/',{lookup:publicDns})
 for(const bad of ['file:///etc/passwd','http://localhost/','http://127.0.0.1/','https://user:pw@firm.example.com/','https://firm.example.com:8443/'])await assert.rejects(assertPublicUrl(bad,{lookup:publicDns}))
 await assert.rejects(assertPublicUrl('https://internal.example.com/',{lookup:async()=>[{address:'10.0.0.5',family:4}]}))
 await assert.rejects(assertPublicUrl('https://v6.example.com/',{lookup:async()=>[{address:'::1',family:6}]}))
})

const TEAM=`<html><body><nav><a href="/our-team">Our Team</a><a href="https://other.com/contact">x</a></nav>
<h2>Our Team</h2><div><h3>Jane Doe</h3><p>Office Manager</p></div><div>Robert Smith, Managing Partner</div>
<p>Email <a href="mailto:jdoe@doelaw.example">jdoe@doelaw.example</a> or info@doelaw.example</p><p>Call (312) 555-0100</p><script>var x="a@b.co"</script></body></html>`

test('finds the booker, emails and phones on the page',()=>{
 const found=extractContacts([{url:'https://doelaw.example/our-team',html:TEAM}],'doelaw.example')
 assert.deepEqual(found.people.map(p=>[p.name,p.title]),[['Jane Doe','Office Manager'],['Robert Smith','Managing Partner']])
 assert.deepEqual(found.emails.map(e=>[e.email,e.role]),[['jdoe@doelaw.example',false],['info@doelaw.example',true]])
 assert.deepEqual(found.phones,['(312) 555-0100'])
})

test('guesses the email format from addresses on the site',()=>{
 assert.equal(emailPattern([{email:'jane.doe@x.com',onDomain:true,role:false}],'x.com'),'first.last')
 assert.equal(emailPattern([{email:'info@x.com',onDomain:true,role:true}],'x.com'),null)
 assert.deepEqual(candidateEmails('José Álvarez','x.com','first.last'),['jose.alvarez@x.com'])
 assert.deepEqual(candidateEmails('Cher','x.com',null),[])
})

test('research: Google website, then same-site team page; one Google lookup',async()=>{
 const reserved=[],urls=[]
 const fetch=async(url,init)=>{
  const u=String(url);urls.push(u)
  if(u.startsWith('https://places.googleapis.com/')){assert.match(init.headers['X-Goog-FieldMask'],/websiteUri/);return Response.json({id:'p1',websiteUri:'https://doelaw.example/',nationalPhoneNumber:'(312) 555-0199'})}
  if(u==='https://doelaw.example/')return new Response(TEAM,{headers:{'content-type':'text/html'}})
  if(u==='https://doelaw.example/our-team')return new Response('<p>Jane Doe</p><p>Office Manager</p>',{headers:{'content-type':'text/html'}})
  throw new Error('unexpected '+u)
 }
 const r=await researchProspect({placeId:'ChIJfictional0001'},{apiKey:'k',fetch,lookup:publicDns,reserve:async s=>{reserved.push(s);return true}})
 assert.deepEqual(reserved,['details_enterprise'])
 assert.ok(!urls.some(u=>u.includes('other.com')))
 assert.equal(r.domain,'doelaw.example')
 assert.equal(r.people[0].name,'Jane Doe')
 assert.equal(r.people[0].email,'jdoe@doelaw.example')
 assert.ok(r.phones.includes('(312) 555-0199'))
})

test('verify: Reoon power mode, capped, key never optional',async()=>{
 let called=''
 const fetch=async url=>{called=String(url);return Response.json({status:'safe',is_safe_to_send:true,overall_score:97})}
 const ok=await verifyEmail('jane@doelaw.example',{reoonKey:'rk',fetch,reserve:async()=>true})
 assert.deepEqual(ok,{email:'jane@doelaw.example',status:'safe',safe:true,score:97})
 assert.match(called,/mode=power/)
 await assert.rejects(verifyEmail('jane@doelaw.example',{reoonKey:'',fetch,reserve:async()=>true}),/not set up/)
 await assert.rejects(verifyEmail('jane@doelaw.example',{reoonKey:'rk',fetch,reserve:async()=>false}),/limit/)
 await assert.rejects(verifyEmail('not an email',{reoonKey:'rk',fetch,reserve:async()=>true}),/Not an email/)
})

test('organization names are not mistaken for people',()=>{
 const html='<p>Herzberg Law Firm, Owner</p><p>Maria Lopez</p><p>Office Administrator</p>'
 assert.deepEqual(extractContacts([{url:'https://x.example/',html}],'x.example').people.map(p=>p.name),['Maria Lopez'])
})

test('research also reads an events page and returns the website assessment',async()=>{
 const home=`<nav><a href="/team">Team</a><a href="/events">Events</a><a href="/blog/post-1">Blog</a></nav><p>Our 30 employees serve Nashville.</p>`
 const pages={'https://acme.example/':home,
  'https://acme.example/team':'<p>Sam Reed</p><p>Office Manager</p>',
  'https://acme.example/events':'<p>Our monthly lunch and learn for clients is catered by local restaurants.</p>'}
 const urls=[]
 const fetch=async url=>{
  const u=String(url);urls.push(u)
  if(u.startsWith('https://places.googleapis.com/'))return Response.json({id:'p2',websiteUri:'https://acme.example/'})
  if(pages[u])return new Response(pages[u],{headers:{'content-type':'text/html'}})
  throw new Error('unexpected '+u)
 }
 const r=await researchProspect({placeId:'ChIJfictional0002'},{apiKey:'k',fetch,lookup:publicDns,reserve:async()=>true})
 assert.ok(urls.includes('https://acme.example/events'))
 assert.ok(!urls.includes('https://acme.example/blog/post-1'))
 assert.equal(r.assessment.buys_food,'strong')
 assert.equal(r.assessment.booker.name,'Sam Reed')
 assert.equal(r.assessment.headcount.value,30)
})

test('no website: assessment is unknown, not negative',async()=>{
 const fetch=async()=>Response.json({id:'p3'})
 const r=await researchProspect({placeId:'ChIJfictional0003'},{apiKey:'k',fetch,lookup:publicDns,reserve:async()=>true})
 assert.equal(r.assessment.buys_food,'unknown')
 assert.equal(r.assessment.score_adjust,0)
})

test('a state name next to a title is not a person',()=>{
 const html='<p>In Florida, Owner</p><p>Paula Perez</p><p>Office Manager</p>'
 assert.deepEqual(extractContacts([{url:'https://x.example/',html}],'x.example').people.map(p=>p.name),['Paula Perez'])
})

test('ambiguous first names and initials never generate a shared guess',async()=>{
 const html='<p>Ana Park, Office Manager</p><p>Ana Reed, Events Coordinator</p><p>Alex Park, Managing Partner</p>'
 const fetch=async url=>String(url).startsWith('https://places.googleapis.com')?Response.json({websiteUri:'https://firm.test/'}):new Response(html,{headers:{'content-type':'text/html'}})
 const {people}=await researchProspect({placeId:'ChIJfictional0088'},{apiKey:'k',fetch,lookup:publicDns,reserve:async()=>true})
 assert.equal(people.length,3)
 const guesses=people.flatMap(p=>p.guesses)
 assert.deepEqual(guesses,[], 'without evidence no speculative addresses are suggested')
 assert.ok(!guesses.includes('ana@firm.test')&&!guesses.includes('apark@firm.test'))
})

test('degrees and ownership prose cannot generate a named lead or borrow the next staff member',()=>{
 const html='<p>Business Administration</p><p>Owner</p><p>Information Technology</p><p>Ownership</p><p>West Hall</p><p>Every owner should apply</p><p>Business Administration, Owner</p><p>Jane Doe</p><p>Office Manager</p><p>Director of Events: Linda Park</p>'
 const found=extractContacts([{url:'https://campus.test/',html}],'campus.test')
 assert.deepEqual(found.people.map(p=>[p.name,p.title]),[['Jane Doe','Office Manager'],['Linda Park','Director Of Events']])
})

test('shared mailboxes cannot spend Reoon credits, even through direct requests',async()=>{
 for(const local of ['INFO','hello','business','Business.Administration','office','sales+east','front.desk','team','events','noreply']){
  let used=false
  await assert.rejects(verifyEmail(local+'@firm.test',{reoonKey:'test',reserve:async()=>{used=true;return true},fetch:async()=>{used=true}}),/Shared mailboxes/)
  assert.equal(used,false)
 }
})
test('only a matched published address can support one inferred format',async()=>{
 const html='<p>Ana Park, Office Manager</p><p>Jane Doe, Managing Partner</p><p>hello@firm.test jane.doe@firm.test nobody.else@firm.test</p>'
 const fetch=async url=>String(url).startsWith('https://places.googleapis.com')?Response.json({websiteUri:'https://firm.test/'}):new Response(html,{headers:{'content-type':'text/html'}})
 const r=await researchProspect({placeId:'ChIJfictional0088'},{apiKey:'k',fetch,lookup:publicDns,reserve:async()=>true})
 assert.deepEqual(r.emails.map(e=>e.email),['jane.doe@firm.test'])
 assert.deepEqual(r.people.find(x=>x.name==='Ana Park').guesses,['ana.park@firm.test'])
})
