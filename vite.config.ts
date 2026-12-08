import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleGooglePlaces } from './server/google-places-http.mjs'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'SUPABASE_', 'GOOGLE_', 'CATE_'])
  return {
    plugins: [react(), {
      name: 'local-api',
      configureServer(server) {
        // Local stand-in for the Netlify function at /api/places.
        server.middlewares.use('/api/places', async (req, res) => {
          try {
            const chunks: Buffer[] = []; let size = 0
            for await (const chunk of req) { size += chunk.length; if (size > 2048) { res.statusCode = 413; res.end(); return } chunks.push(Buffer.from(chunk)) }
            const request = new Request('http://localhost/api/places', { method: req.method || 'POST', headers: { authorization: req.headers.authorization || '', 'content-type': req.headers['content-type'] || '' }, ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}) })
            const response = await handleGooglePlaces(request, {
              url: env.VITE_SUPABASE_URL || '', anonKey: env.VITE_SUPABASE_ANON_KEY || '', serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '', apiKey: env.GOOGLE_PLACES_API_KEY || '',
              env: { CATE_PLACES_NEARBY_MONTHLY_CAP: env.CATE_PLACES_NEARBY_MONTHLY_CAP, CATE_PLACES_DETAILS_MONTHLY_CAP: env.CATE_PLACES_DETAILS_MONTHLY_CAP },
            })
            res.statusCode = response.status; response.headers.forEach((v, k) => res.setHeader(k, v)); res.end(await response.text())
          } catch { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: 'Google Places search failed' })) }
        })
      },
    }],
  }
})
