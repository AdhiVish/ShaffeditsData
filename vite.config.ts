import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Pages are paths of one app: /, /login, /owner, /forgot.
// BASE: set when hosting in a sub-folder (e.g. /Shaff-tracker/).
// DEMO=1 (npm run demo): sample data instead of Supabase, for trying the app without the database.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env
export default defineConfig({
  base: env.BASE || '/',
  plugins: [react()],
  server: { port: 5173 },
  resolve: env.DEMO
    ? { alias: { '@supabase/supabase-js': fileURLToPath(new URL('./demo/fake-supabase.ts', import.meta.url)) } }
    : {},
})
