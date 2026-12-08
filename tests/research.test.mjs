import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assertPublicUrl,extractContacts,emailPattern,candidateEmails,researchProspect,verifyEmail} from '../server/research.mjs'

const publicDns=async()=>[{address:'93.184.215.14',family:4}]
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
 assert.deepEqual(candidateEmails('José Álvarez','x.com','first.last'),['jose.alvarez@x.com','jose_alvarez@x.com','jalvarez@x.com'])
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
