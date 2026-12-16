import test from 'node:test'
import assert from 'node:assert/strict'
import {kitchenSignals} from '../server/research.mjs'
test('a menu item alone does not set the catering price',()=>{
 const url='https://restaurant.test/catering'
 assert.deepEqual(kitchenSignals([{url,html:'<p>Salad $12</p>'}]),{sources:[]})
 assert.deepEqual(kitchenSignals([{url,html:'<p>Boxed lunches $18 per person. Minimum order $240. Delivery within 8 miles.</p>'}]),{sources:[url],portable:true,perPerson:18,minimum:240,radius:8})
})
