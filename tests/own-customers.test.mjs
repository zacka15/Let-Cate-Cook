// The operator's private customer list: CSV parsing and listing-name cleanup. Fictional data only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'own-'))
await build({ entryPoints: ['src/cook/customers.ts','src/cook/organizations.ts'], bundle: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'silent' })
const { parseCustomers } = await import(pathToFileURL(join(dir, 'customers.js')).href)
const { tidyName } = await import(pathToFileURL(join(dir, 'organizations.js')).href)

test('parses a Toast-style export with quoted names, emails, order counts and dates',()=>{
 const csv='\uFEFFCustomer Name,Email,Orders,Last Order\n"Riverbend Title, LLC",ana@riverbendtitle.example,9,2025-04-01T10:00\nJane Roe,jane@gmail.com,3,2025-01-02\nOrchard Partners,,2,\n'
 const list=parseCustomers(csv,'Fictional Kitchen')
 assert.deepEqual(list.map(x=>x.name),['Riverbend Title, LLC','Orchard Partners'])
 assert.equal(list[0].domain,'riverbendtitle')
 assert.equal(list[0].orders,9)
 assert.equal(list[0].last,'2025-04-01')
 assert.equal(list[1].orders,2)
})
test('a file without a header uses the first column and skips duplicates',()=>{
 const list=parseCustomers('Juniper Design Group\nJuniper Design Group\nElm Street Clinic\n','K')
 assert.equal(list.length,2)
 assert.equal(list[0].orders,1)
})
test('entrance labels are removed from listing names',()=>{
 assert.equal(tidyName('Wayspring - Corporate Office (Employees Only)'),'Wayspring - Corporate Office')
 assert.equal(tidyName('Acme HQ - Staff Entrance'),'Acme HQ')
 assert.equal(tidyName('Employees Credit Union'),'Employees Credit Union')
})
