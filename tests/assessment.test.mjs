import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assessOrganization} from '../server/assessment.mjs'

const page=(url,body)=>({url,html:`<html><body>${body}</body></html>`})

test('a law firm with seminars, client meetings and 45 attorneys is a strong food buyer',()=>{
 const a=assessOrganization({website:'https://doelaw.example/',pages:[
  page('https://doelaw.example/',`<nav><a href="/events">Events</a></nav><p>Our 45 attorneys serve clients across Middle Tennessee.</p>`),
  page('https://doelaw.example/events',`<h2>Upcoming events</h2><p>Join us for our quarterly CLE seminar on employment law. Lunch will be provided.</p><p>Our conference rooms host client meetings every week.</p>`),
 ],people:[{name:'Jane Doe',title:'Office Manager',email:'jdoe@doelaw.example',source:'https://doelaw.example/team'}]})
 assert.equal(a.method,'rules')
 assert.equal(a.buys_food,'strong')
 assert.deepEqual(a.headcount&&[a.headcount.value,a.headcount.what],[45,'attorneys'])
 assert.ok(a.occasions.includes('training')&&a.occasions.includes('meetings'))
 assert.ok(a.signals.some(s=>s.kind==='catering'&&/Lunch will be provided/.test(s.quote)))
 assert.equal(a.booker.name,'Jane Doe')
 assert.equal(a.score_adjust,12) // strong +10, 25+ people +2
 assert.match(a.summary,/Mentions catering or group meals\..*About 45 attorneys\..*Likely booker: Jane Doe, Office Manager\./)
})

test('a medical practice that hosts rep lunches says so',()=>{
 const a=assessOrganization({pages:[page('https://clinic.example/',`<p>We welcome pharmaceutical reps for lunch on Tuesdays and Thursdays. Please call ahead to schedule.</p><p>We have 3 locations in Nashville.</p>`)]})
 assert.equal(a.buys_food,'strong')
 assert.deepEqual(a.occasions,['rep_lunch'])
 assert.equal(a.locations.value,3)
 assert.match(a.summary,/^Hosts rep lunches\./)
})

test('a venue with an exclusive caterer counts against',()=>{
 const a=assessOrganization({pages:[page('https://hall.example/',`<p>Our executive chef and in-house catering team create every menu.</p><p>No outside food or beverage is permitted, with the exception of wedding cakes.</p>`)]})
 assert.equal(a.buys_food,'against')
 assert.ok(a.score_adjust<0)
 assert.ok(a.signals.every(s=>s.weight<0))
})

test('a venue with a preferred-caterer list is an opening',()=>{
 const a=assessOrganization({pages:[page('https://barn.example/',`<p>Choose from our list of preferred caterers, or bring your own caterer with approval.</p>`)]})
 assert.equal(a.buys_food,'strong')
 assert.ok(a.occasions.includes('preferred_vendor'))
 assert.match(a.summary,/^Works with outside caterers\./)
})

test('navigation words alone are not evidence',()=>{
 const a=assessOrganization({pages:[
  page('https://x.example/',`<a href="/events">Events</a><a href="/training">Training</a><a href="/meetings">Meetings</a><p>Welcome.</p>`),
  page('https://x.example/about',`<p>Family owned since 1998.</p>`),
  page('https://x.example/contact',`<p>Call us.</p>`),
 ]})
 assert.equal(a.buys_food,'none_found')
 assert.equal(a.headcount,null) // "since 1998" is a year, not a headcount
 assert.equal(a.score_adjust,-3)
})

test('gatherings without food are some evidence',()=>{
 const a=assessOrganization({pages:[page('https://church.example/',`<p>Our annual fundraiser gala is October 12 at the parish hall.</p><p>Over 1,200 families call us home.</p>`)]})
 assert.equal(a.buys_food,'some')
 assert.equal(a.headcount.value,1200)
 assert.equal(a.score_adjust,4) // families don't add size points: they aren't staff who eat lunch
})

test('a possibly closed organization is marked down hard',()=>{
 const a=assessOrganization({pages:[page('https://gone.example/',`<p>After 20 years we have closed our doors. Thank you, Nashville. Our staff meetings and events were the best.</p>`)]})
 assert.equal(a.buys_food,'against')
 assert.equal(a.score_adjust,-20)
})

test('no website or an unreadable one is unknown, not negative',()=>{
 assert.equal(assessOrganization({}).buys_food,'unknown')
 assert.equal(assessOrganization({}).score_adjust,0)
 assert.match(assessOrganization({website:'https://x.example'}).summary,/could not be read/)
})

test('one sentence counts once per kind; at most two quotes per kind',()=>{
 const body=Array.from({length:5},(_,i)=>`<p>Our team lunch number ${i} was catered by a local favorite.</p>`).join('')
 const a=assessOrganization({pages:[page('https://y.example/',body+body)]})
 assert.ok(a.signals.filter(s=>s.kind==='catering').length<=2)
 assert.ok(a.signals.filter(s=>s.kind==='staff_meals').length<=2)
})

// Regressions from the first live run (GReKo, Dec 9 2026).
import {siteBelongsTo} from '../server/assessment.mjs'

test('a Google listing that links to someone else\'s site is not used as evidence',()=>{
 const html='<html><head><title>Capitol View Nashville | Live, Work, Play</title></head><body><p>Keke’s Breakfast Cafe celebrated its grand opening in Capitol View.</p></body></html>'
 assert.equal(siteBelongsTo('HCA - Capitol View','https://capitolviewnashville.com/',html),false)
 const a=assessOrganization({name:'HCA - Capitol View',website:'https://capitolviewnashville.com/',pages:[{url:'https://capitolviewnashville.com/',html}]})
 assert.equal(a.buys_food,'unknown');assert.equal(a.site_mismatch,true);assert.equal(a.signals.length,0);assert.equal(a.score_adjust,0)
 assert.match(a.summary,/doesn't look like their own site/)
})

test('own sites still match: name in the domain, the title, or as initials',()=>{
 assert.ok(siteBelongsTo('Dark Horse CPAs','https://darkhorse.cpa/locations/nashville'))
 assert.ok(siteBelongsTo('Exodus Family Practice','https://exodusfamilypracticeime.com/'))
 assert.ok(siteBelongsTo('Tennessee State University Avon','https://www.tnstate.edu/','<title>Tennessee State University</title>'))
 assert.ok(siteBelongsTo('Vanderbilt University Medical Center','https://www.vumc.org/'))
 assert.ok(siteBelongsTo('Family Medical Center','https://anything.example/')) // only generic words: can't tell, so trust it
})

test('services they sell and client case studies are not their own gatherings',()=>{
 const a=assessOrganization({name:'Dark Horse CPAs',website:'https://darkhorse.cpa/',pages:[
  {url:'https://darkhorse.cpa/',html:'<p>Financial training and education for growing businesses.</p>'},
  {url:'https://darkhorse.cpa/industries/hospitality',html:'<p>The owner-operator of a 48-room boutique hotel came to us for a year-end conference with lenders.</p>'},
 ]})
 assert.equal(a.signals.length,0)
 assert.equal(a.headcount,null)
 assert.equal(a.buys_food,'none_found')
})

test('customer reviews are not evidence',()=>{
 const a=assessOrganization({name:'Exodus Family Practice',website:'https://exodusfamilypracticeime.com/',pages:[
  {url:'https://exodusfamilypracticeime.com/',html:'<p>Did my immigration exam here and cant speak highly enough! The staff made the ceremony of paperwork painless.</p>'}]})
 assert.equal(a.signals.length,0)
})

// Regressions from the second live run (Salento Italia, Donelson).
test('a potluck or a busy meeting calendar does not prove a buyer pays for catering',()=>{
 const pages=[page('https://firm.test/','<p>Come to our annual potluck, served by volunteers.</p><p>Staff meetings, seminars and conferences run all year at our office.</p>')]
 const result=assessOrganization({pages})
 assert.equal(result.buys_food,'some')
 assert.ok(!result.signals.some(s=>s.kind==='staff_meals'))
})

test('volunteer food, non-food vendors and appreciation events do not imply an outside catering purchase',()=>{
 for(const line of [
  'Our volunteer appreciation luncheon is a potluck. Please bring a dish to share.',
  'Staff appreciation week takes place here in May.',
  'Our approved vendors provide office equipment and printing services.',
  'Lunch will be provided by volunteers for our training.',
  'Pharmaceutical reps must check in at reception.',
 ]){
  const a=assessOrganization({pages:[page('https://team.example/',`<p>${line}</p>`)]})
  assert.notEqual(a.buys_food,'strong',line)
 }
 const closed=assessOrganization({pages:[page('https://venue.example/','<p>We have an exclusive caterer. Lunch will be provided.</p>')]})
 assert.equal(closed.buys_food,'against')
})

test('headcount and locations cannot add points to a wrong-state result',()=>{
 const a=assessOrganization({address:'10 Test Lane, Nashville, TN 37203',pages:[
  page('https://law.test/','<p>Our 150 attorneys work across 7 locations. We offer catered lunches.</p><p>200 Test Street, Miami, FL 33101</p>')]})
 assert.equal(a.headcount.value,150)
 assert.deepEqual(a.located_elsewhere,['FL'])
 assert.equal(a.score_adjust,0)
})

test('a namesake firm in another state is shown but not scored',()=>{
 const a=assessOrganization({name:'Hogan & Hogan',address:'2100 West End Ave, Nashville, TN 37203, USA',website:'https://www.hoganlegal.com/',pages:[
  {url:'https://www.hoganlegal.com/',html:'<p>Our probate attorneys host free estate planning seminars every month for families.</p><p>Hogan &amp; Hogan, 101 Main St, Tampa, FL 33602</p>'}]})
 assert.deepEqual(a.located_elsewhere,['FL'])
 assert.equal(a.score_adjust,0);assert.equal(a.confidence,'low')
 assert.match(a.summary,/addresses in FL, not TN/)
})

test('press-release headlines and form labels are not events or meetings',()=>{
 const a=assessOrganization({name:'Kroger',website:'https://www.thekrogerco.com/',pages:[
  {url:'https://www.thekrogerco.com/',html:'<h3>Between Holiday Celebrations, Kroger Helps Answer &#8220;What’s for Dinner?&#8221;</h3><label>Reason for Scheduling Meeting Room</label><p>Kroger announces its third quarter conference call with investors next week.</p>'},
  {url:'https://www.thekrogerco.com/ir-feed-item/q3-call/',html:'<p>Join our annual meeting and holiday party for investors.</p>'}]})
 assert.equal(a.signals.length,0)
})

test('a namesake that names another state (no street address) is flagged too',()=>{
 const page=html=>({url:'https://www.hoganlegal.com/',html})
 const a=assessOrganization({name:'Hogan & Hogan',address:'2100 West End Ave, Nashville, TN 37203, USA',website:'https://www.hoganlegal.com/',
  pages:[page('<h1>Florida Probate Attorneys</h1><p>We help families across Florida with wills and trusts.</p>')]})
 assert.deepEqual(a.located_elsewhere,['FL']);assert.equal(a.score_adjust,0)
 const b=assessOrganization({name:'Acme',address:'1 Main St, Nashville, TN 37203, USA',website:'https://acme.example/',
  pages:[page('<p>We serve clients in Tennessee and Florida. Florida office opening soon in Florida.</p>')]})
 assert.equal(b.located_elsewhere,undefined) // names our state too
})
