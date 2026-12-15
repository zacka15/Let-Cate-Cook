import { routeBuyers } from '../server/customer-keys.mjs'
import { SAMPLE_RESTAURANT, sampleProspects } from './fixtures'
import type { Portfolio } from './places'
import type { Prospect, Restaurant, Store } from './store'

// Synthetic-only inputs to the same routing function as Team. Never request a
// real customer list or create fictional data under a signed-in restaurant.
const grill = {
  ...SAMPLE_RESTAURANT, google_place_id: 'SAMPLE_millbrook_olive', name: 'Olive Street Grill (sample)',
  address: '81 River St, Millbrook', google_types: ['mediterranean_restaurant'],
  google_price_level: 'PRICE_LEVEL_INEXPENSIVE',
}
const kitchen = { ...SAMPLE_RESTAURANT, google_types: ['italian_restaurant'] }
const sampleKitchens = new Set([grill.google_place_id, kitchen.google_place_id])

export async function loadSampleKitchens(db: Store, both: boolean) {
  if (db.mode !== 'preview') throw new Error('Sample kitchens require Preview mode.')
  const previous = await db.restaurants()
  async function add(input: typeof kitchen, fields: Partial<Restaurant>) {
    const saved = previous.find(r => r.google_place_id === input.google_place_id)
    if (saved) return saved.id
    const id = await db.addRestaurant(input)
    await db.updateRestaurant(id, { ...fields, cate_offer: 'catering_partnership' })
    return id
  }
  const id = await add(kitchen, {price_tier:'over_45', service_types:['full_service','buffet','drop_off'], volume_band:'none_yet'})
  await db.addProspects(sampleProspects(id))
  if (both) {
    const other = await add(grill, {price_tier:'under_20', service_types:['boxed','drop_off'], volume_band:'5k_15k'})
    // Shared Place IDs deliberately exercise cross-kitchen claims and opt-outs.
    await db.addProspects(sampleProspects(other).filter(p => ['SAMPLE_p0','SAMPLE_p1','SAMPLE_p2','SAMPLE_p4','SAMPLE_p7','SAMPLE_p10'].includes(p.google_place_id)))
  }
  return id
}

export function sampleRouting(restaurants: Restaurant[], prospects: Prospect[]): Portfolio {
  const onlySamples = restaurants.filter(r => sampleKitchens.has(r.google_place_id))
  const kitchenIds = new Set(onlySamples.map(r => r.id))
  const saved = prospects.filter(p => kitchenIds.has(p.restaurant_id) && p.google_place_id.startsWith('SAMPLE_'))
  const locationMap = Object.fromEntries(onlySamples.map(r => [r.id, r.google_place_id]))
  const claims = saved.filter(p => ['queued','contacted','won'].includes(p.status))
  const accounts = onlySamples.some(r => r.google_place_id === grill.google_place_id) ? [
    {name:'Harbor Logistics', status:'active', toast_order_count:7, website:'https://harbor.example'},
    {name:'Millbrook Family Dental', status:'active', toast_order_count:1, website:'https://dental.example'},
    {name:'Millbrook High School', status:'churned', toast_order_count:3, website:'https://school.example'},
    {name:'Valley Regional Hospital', status:'do_not_contact', toast_order_count:0},
  ].map(a => ({...a, primary_location_id:grill.google_place_id})) : []
  const result: Portfolio = new Map()
  for (const r of onlySamples) {
    const rows = routeBuyers({restaurantId:r.id, locationMap, accounts, claims, prospects:saved.filter(p => p.restaurant_id === r.id)})
    for (const {id,...decision} of rows) result.set(id, {...decision,rank:result.size})
  }
  return result
}
