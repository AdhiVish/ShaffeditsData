// npm run demo: the app with sample data (no database). Sign in as e.g. juhainah@shaffedits.com, any password.
import { spawn } from 'node:child_process'
spawn('npx', ['vite', '--port', '5174'], { stdio: 'inherit', shell: true, env: { ...process.env, DEMO: '1' } })
