import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleGooglePlaces } from './server/google-places-http.mjs'
import { handlePreviewPlaces } from './server/preview-places.mjs'

// Local stand-in for Netlify Blobs (preview mode usage counter).
const counters = new Map<string, { body: string; etag: string }>()
const devStore = {
  async getWithMetadata(key: string) { const v = counters.get(key); return v ? { data: JSON.parse(v.body), etag: v.etag } : null },
  async get(key: string) { const v = counters.get(key); return v ? JSON.parse(v.body) : null },
  async setJSON(key: string, value: unknown, o: { onlyIfMatch?: string; onlyIfNew?: boolean } = {}) {
    const cur = counters.get(key)
    if ((o.onlyIfNew && cur) || (o.onlyIfMatch && cur?.etag !== o.onlyIfMatch)) return { modified: false }
    const etag = String(Math.random()); counters.set(key, { body: JSON.stringify(value), etag }); return { modified: true, etag }
  },
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'SUPABASE_', 'GOOGLE_', 'CATE_', 'BETA_', 'REOON_'])
  return {
    build: { rollupOptions: { input: { index: 'index.html', cook: 'cook/index.html' }, output: { manualChunks: id => id.includes('@supabase') ? 'supabase' : id.includes('node_modules/react') ? 'react' : undefined } } },
    plugins: [react(), {
      name: 'local-api',
      configureServer(server) {
        // Local stand-in for the Netlify function at /api/places.
        server.middlewares.use('/api/places', async (req, res) => {
          try {
            const chunks: Buffer[] = []; let size = 0
            for await (const chunk of req) { size += chunk.length; if (size > 2048) { res.statusCode = 413; res.end(); return } chunks.push(Buffer.from(chunk)) }
            const request = new Request('http://localhost/api/places', { method: req.method || 'POST', headers: { authorization: req.headers.authorization || '', 'content-type': req.headers['content-type'] || '', 'x-beta-code': String(req.headers['x-beta-code'] || '') }, ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}) })
            const caps = { CATE_PLACES_NEARBY_MONTHLY_CAP: env.CATE_PLACES_NEARBY_MONTHLY_CAP, CATE_PLACES_DETAILS_MONTHLY_CAP: env.CATE_PLACES_DETAILS_MONTHLY_CAP, CATE_PLACES_TEXT_MONTHLY_CAP: env.CATE_PLACES_TEXT_MONTHLY_CAP, REOON_MONTHLY_CAP: env.REOON_MONTHLY_CAP }
            const response = env.SUPABASE_SERVICE_ROLE_KEY
              ? await handleGooglePlaces(request, { url: env.VITE_SUPABASE_URL || '', anonKey: env.VITE_SUPABASE_ANON_KEY || '', serviceKey: env.SUPABASE_SERVICE_ROLE_KEY, apiKey: env.GOOGLE_PLACES_API_KEY || '', reoonKey: env.REOON_API_KEY, reoonStore: devStore, env: caps })
              : await handlePreviewPlaces(request, { apiKey: env.GOOGLE_PLACES_API_KEY || '', reoonKey: env.REOON_API_KEY || '', accessCode: env.BETA_ACCESS_CODE || '', env: caps }, { store: devStore })
            res.statusCode = response.status; response.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await response.text())
          } catch { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: 'Google Places search failed' })) }
        })
      },
    }],
  }
})
