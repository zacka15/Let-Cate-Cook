// Restaurant preview scoring: the /cook/ page uses the original engine (fit score, reasons,
// sample drops). Bundled with esbuild so the TypeScript sources run under node --test.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'cook-'))
await build({ entryPoints: ['src/cook/engine.ts', 'src/cook/plan.ts'], bundle: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'silent' })
const { verticalFits, scoreLeads, VERTICALS } = await import(join(dir, 'engine.js'))
const { inferProfile } = await import(join(dir, 'plan.js'))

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
