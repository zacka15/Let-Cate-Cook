import test from 'node:test'
import assert from 'node:assert/strict'
import {checkText} from '../server/venue-policy.mjs'
import {assessOrganization} from '../server/assessment.mjs'
for(const [sentence,expected] of [
 ['Outside catering and alcohol permitted.','open'],
 ['Bring your own caterer','open'],
 ['No outside food is permitted.','restricted'],
 ['Outside catering is not allowed','restricted'],
 ['All caterers must be on our approved list.','approval'],
 ['Expansive list of approved caterers','approval'],
 ['Recommended catering partners','preferred'],
 ['Do you allow outside catering?','unknown'],
 ['Outside catering allowed only on Sundays','unknown'],
 ['Full service kitchen','unknown'],
 ['We have no preferred caterers','unknown'],
 ['Outside catering allowed. No outside catering on weekends.','conflict']
])test(sentence,()=>assert.equal(checkText(sentence).kind,expected))
test('venue rules retain source and restrictions take precedence',()=>{
 const url='https://venue.example/vendor-policy'
 const a=assessOrganization({pages:[{url,html:'<p>Outside catering is welcome.</p><p>We do not allow outside catering in the ballroom.</p>'}],website:url})
 assert.equal(a.policy.kind,'conflict')
 assert.equal(a.policy.hits[0].source,url)
 assert.equal(a.buys_food,'against')
})
